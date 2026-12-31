/**
 * SMART CART — Supabase Data & RPC Service Layer
 *
 * Participants (anon):
 *  - register_player()       : validates name, roll_no, @mepcoeng.ac.in email, blocks duplicates
 *  - submit_first_score()    : scores server-side inside PostgreSQL & saves FIRST score ONLY
 *  - get_public_leaderboard(): returns Top 5 (name, score, completion_time_sec) — zero PII
 *
 * Admins (authenticated via Supabase Auth Email + Password, checked by public.is_admin() RLS):
 *  - Full read/update/delete access to public.players
 */

import { isSupabaseConfigured, supabase } from './supabase';

function ensureSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your .env file and restart Vite.'
    );
  }
}

/* ---------- Participant Registration & First-Score Submission (No OTP) ---------- */

export async function apiRegisterPlayer({ name, rollNo, email }) {
  ensureSupabase();
  const { data, error } = await supabase.rpc('register_player', {
    p_name: name,
    p_roll_no: rollNo,
    p_email: email,
  });
  if (error) {
    throw new Error(error.message || 'Could not register player in Supabase.');
  }
  if (!data?.ok) {
    const err = new Error(data?.message || 'Registration failed.');
    err.code = data?.code || 'registration_error';
    throw err;
  }
  return data;
}

export async function apiLoginPlayer({ email, rollNo }) {
  ensureSupabase();
  const { data, error } = await supabase.rpc('login_player', {
    p_email: email,
    p_roll_no: rollNo,
  });
  if (error) {
    throw new Error(error.message || 'Could not sign in.');
  }
  if (!data?.ok) {
    const err = new Error(data?.message || 'Invalid email or roll number.');
    err.code = data?.code || 'login_error';
    throw err;
  }
  return data;
}

export async function apiSubmitFirstScore({
  name,
  rollNo,
  email,
  items,
  completionTimeSec,
}) {
  ensureSupabase();
  const payloadItems = items.map((line) => ({
    sku: line.product.sku,
    bundleQty: line.bundleQty,
  }));

  const { data, error } = await supabase.rpc('submit_first_score', {
    p_name: name,
    p_roll_no: rollNo,
    p_email: email,
    p_items: payloadItems,
    p_completion_time_sec: Math.max(1, Math.round(Number(completionTimeSec || 1))),
  });

  if (error) {
    throw new Error(error.message || 'Could not save score to Supabase.');
  }
  if (!data?.ok) {
    const err = new Error(data?.message || 'Submission rejected.');
    err.code = data?.code || 'submit_error';
    throw err;
  }
  return data;
}

/* ---------- Public Top-5 Leaderboard (Zero PII) ---------- */

export async function fetchPublicLeaderboard() {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase.rpc('get_public_leaderboard');
  if (error) throw new Error(error.message || 'Unable to load leaderboard.');
  return (data || []).map((row) => ({
    id: `${row.rank}-${row.name}`,
    rank: Number(row.rank),
    displayName: row.name || 'Participant',
    totalPoints: Number(row.score || 0),
    completionTimeSec: Number(row.completion_time_sec || 0),
  }));
}

export function subscribePublicTopFive(onData, onError) {
  if (!isSupabaseConfigured || !supabase) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = () => {
    fetchPublicLeaderboard()
      .then((rows) => {
        if (active) onData(rows);
      })
      .catch((err) => {
        if (active && onError) onError(err);
      });
  };

  load();
  const intervalId = window.setInterval(load, 15000);
  return () => {
    active = false;
    window.clearInterval(intervalId);
  };
}

/* ---------- Admin Authentication & Management (Supabase Auth + RLS) ---------- */

export async function adminSignIn(email, password) {
  ensureSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || '').trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(error.message || 'Admin sign-in failed.');

  const { data: isAdmin, error: checkErr } = await supabase.rpc('is_admin');
  if (checkErr) {
    await supabase.auth.signOut();
    throw new Error(
      `Admin verification RPC failed: ${checkErr.message}. Run the SQL grants in supabase/schema.sql.`
    );
  }
  if (!isAdmin) {
    await supabase.auth.signOut();
    throw new Error(
      `The email "${data.user?.email}" is not listed in public.admin_users. Add it in Supabase SQL Editor and try again.`
    );
  }
  return data.user;
}

export async function adminSignOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function checkCurrentAdminSession() {
  if (!isSupabaseConfigured || !supabase) return { user: null, isAdmin: false };
  const { data } = await supabase.auth.getUser();
  if (!data?.user) return { user: null, isAdmin: false };
  const { data: isAdmin } = await supabase.rpc('is_admin');
  return { user: data.user, isAdmin: Boolean(isAdmin) };
}

function rankByScoreThenTime(rows) {
  return [...rows]
    .sort((a, b) => {
      if (Boolean(a.is_valid) !== Boolean(b.is_valid)) return a.is_valid ? -1 : 1;
      const diff = Number(b.score || 0) - Number(a.score || 0);
      if (diff !== 0) return diff;
      const tDiff = Number(a.completion_time_sec || 0) - Number(b.completion_time_sec || 0);
      if (tDiff !== 0) return tDiff;
      return String(a.submitted_at || '').localeCompare(String(b.submitted_at || ''));
    })
    .map((row, idx) => ({ ...row, rank: row.is_valid ? idx + 1 : null }));
}

export async function fetchAdminDashboardData() {
  ensureSupabase();
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .order('registered_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Could not load player records from Supabase.');
  }

  const players = (data || []).map((row) => ({
    ...row,
    fullName: row.name,
    rollNumber: row.roll_no,
    hasSubmitted: Boolean(row.has_submitted),
    isValid: Boolean(row.is_valid),
    totalPoints: row.score ?? 0,
    completionTimeSec: row.completion_time_sec ?? 0,
    finalBill: Number(row.final_bill ?? 0),
    remainingBudget: Number(row.remaining_budget ?? 0),
    budget: Number(row.budget ?? 1500),
    ratingCounts: row.rating_counts || {},
    scoreBreakdown: row.score_breakdown || {},
    invalidReasons: Array.isArray(row.invalid_reasons) ? row.invalid_reasons : [],
    items: Array.isArray(row.items) ? row.items : [],
    registeredAt: row.registered_at,
    submittedAt: row.submitted_at,
  }));

  const submitted = players.filter((p) => p.hasSubmitted);
  const valid = submitted.filter((p) => p.isValid);
  const leaderboard = rankByScoreThenTime(submitted);
  const topFive = leaderboard
    .filter((r) => r.isValid)
    .slice(0, 5)
    .map((r) => ({
      rank: r.rank,
      displayName: r.fullName,
      totalPoints: r.totalPoints,
      completionTimeSec: r.completionTimeSec,
    }));

  const highestScore =
    valid.length > 0 ? Math.max(...valid.map((s) => Number(s.totalPoints || 0))) : 0;
  const avgCompletionTimeSec =
    submitted.length > 0
      ? Math.round(
          submitted.reduce((acc, s) => acc + Number(s.completionTimeSec || 0), 0) /
            submitted.length
        )
      : 0;

  return {
    stats: {
      totalParticipants: players.length,
      totalSubmissions: submitted.length,
      pendingParticipants: players.length - submitted.length,
      validSubmissions: valid.length,
      invalidSubmissions: submitted.length - valid.length,
      avgCompletionTimeSec,
      highestScore,
    },
    topFive,
    leaderboard,
    participants: players,
    submissions: submitted,
  };
}

export async function adminResetPlayerScore(playerId) {
  ensureSupabase();
  const { error } = await supabase
    .from('players')
    .update({
      score: null,
      completion_time_sec: null,
      final_bill: null,
      remaining_budget: null,
      total_packs: null,
      is_valid: false,
      has_submitted: false,
      status: 'Registered',
      rating_counts: null,
      items: null,
      score_breakdown: null,
      invalid_reasons: null,
      submitted_at: null,
    })
    .eq('id', playerId);

  if (error) throw new Error(error.message || 'Could not reset player score.');
}

export async function adminDeletePlayer(playerId) {
  ensureSupabase();
  const { error } = await supabase.from('players').delete().eq('id', playerId);
  if (error) throw new Error(error.message || 'Could not delete player record.');
}

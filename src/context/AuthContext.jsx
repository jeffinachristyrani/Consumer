import { useCallback, useEffect, useState } from 'react';
import { ALLOWED_EMAIL_DOMAIN, isSupabaseConfigured, supabase } from '../services/supabase';
import {
  adminSignIn,
  adminSignOut,
  apiLoginPlayer,
  apiRegisterPlayer,
  checkCurrentAdminSession,
} from '../services/submissionService';
import { AuthContext } from './authStore';

const PLAYER_STORAGE_KEY = 'smart_cart_player_v2';

function loadSavedPlayer() {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [player, setPlayer] = useState(loadSavedPlayer);
  const [adminUser, setAdminUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [loginModalState, setLoginModalState] = useState({
    open: false,
    reason: '',
    onSuccess: null,
  });

  // Persist current participant details locally (DB remains authoritative)
  useEffect(() => {
    try {
      if (player) localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(player));
      else localStorage.removeItem(PLAYER_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [player]);

  // Listen for Supabase Auth session (used exclusively for /admin)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return undefined;
    let active = true;

    checkCurrentAdminSession()
      .then(({ user, isAdmin: ok }) => {
        if (!active) return;
        setAdminUser(ok ? user : null);
        setIsAdmin(ok);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!session?.user) {
        if (active) {
          setAdminUser(null);
          setIsAdmin(false);
        }
        return;
      }
      const { user, isAdmin: ok } = await checkCurrentAdminSession();
      if (active) {
        setAdminUser(ok ? user : null);
        setIsAdmin(ok);
      }
    });

    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  const registerPlayer = useCallback(
    async ({ name, rollNo, email }) => {
      const res = await apiRegisterPlayer({ name, rollNo, email });
      const p = res.player;
      setPlayer(p);
      const cb = loginModalState.onSuccess;
      setLoginModalState({ open: false, reason: '', onSuccess: null });
      if (typeof cb === 'function') cb(p);
      return res;
    },
    [loginModalState.onSuccess]
  );

  const signInPlayer = useCallback(
    async ({ email, rollNo }) => {
      const res = await apiLoginPlayer({ email, rollNo });
      const p = res.player;
      setPlayer(p);
      const cb = loginModalState.onSuccess;
      setLoginModalState({ open: false, reason: '', onSuccess: null });
      if (typeof cb === 'function') cb(p);
      return res;
    },
    [loginModalState.onSuccess]
  );

  const updatePlayerRecord = useCallback((savedRecord) => {
    if (!savedRecord) return;
    setPlayer((prev) => ({
      ...(prev || {}),
      ...savedRecord,
      has_submitted: true,
    }));
  }, []);

  const clearPlayer = useCallback(() => {
    setPlayer(null);
  }, []);

  const signInAdmin = useCallback(async (email, password) => {
    const user = await adminSignIn(email, password);
    setAdminUser(user);
    setIsAdmin(true);
    return user;
  }, []);

  const signOutAdmin = useCallback(async () => {
    await adminSignOut();
    setAdminUser(null);
    setIsAdmin(false);
  }, []);

  const openLoginModal = useCallback(({ reason = '', onSuccess = null } = {}) => {
    setLoginModalState({ open: true, reason, onSuccess });
  }, []);

  const closeLoginModal = useCallback(() => {
    setLoginModalState({ open: false, reason: '', onSuccess: null });
  }, []);

  const existingSubmission = player?.has_submitted
    ? {
        id: player.id,
        name: player.name,
        roll_no: player.roll_no,
        email: player.email,
        score: player.score,
        completion_time_sec: player.completion_time_sec,
        final_bill: player.final_bill,
        remaining_budget: player.remaining_budget,
        status: player.status,
        is_valid: player.is_valid,
        submitted_at: player.submitted_at,
      }
    : null;

  const value = {
    player,
    user: adminUser,
    isAdmin,
    loading,
    existingSubmission,
    isSupabaseConfigured,
    allowedDomain: ALLOWED_EMAIL_DOMAIN,
    registerPlayer,
    signInPlayer,
    updatePlayerRecord,
    clearPlayer,
    signInAdmin,
    signOutAdmin,
    openLoginModal,
    closeLoginModal,
    loginModalState,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

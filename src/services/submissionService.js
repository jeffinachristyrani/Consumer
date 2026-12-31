/**
 * SMART CART — Backend API & Firestore Service Layer
 *
 * All privileged actions (Email OTP, account creation, unique roll/email locks,
 * progress timer ownership, scoring, official submission, admin reports) execute
 * inside Firebase Cloud Functions. The client never sends points, prices, bill
 * totals, or completion times to be trusted.
 */

import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions, isFirebaseConfigured } from './firebase';

function ensureReady() {
  if (!isFirebaseConfigured || !db || !functions) {
    throw new Error(
      'Firebase backend is not configured yet. Copy .env.example to .env.local and add your Firebase project credentials.'
    );
  }
}

/* ---------- Email OTP Registration & Sign-In ---------- */

export async function apiRequestRegistrationOtp({ fullName, rollNumber, email }) {
  ensureReady();
  const res = await httpsCallable(functions, 'requestRegistrationOtp')({
    fullName,
    rollNumber,
    email,
  });
  return res.data;
}

export async function apiVerifyRegistrationOtp({ email, otp }) {
  ensureReady();
  const res = await httpsCallable(functions, 'verifyRegistrationOtp')({
    email,
    otp,
  });
  return res.data;
}

export async function apiRequestLoginOtp({ email }) {
  ensureReady();
  const res = await httpsCallable(functions, 'requestLoginOtp')({ email });
  return res.data;
}

export async function apiVerifyLoginOtp({ email, otp }) {
  ensureReady();
  const res = await httpsCallable(functions, 'verifyLoginOtp')({ email, otp });
  return res.data;
}

/* ---------- Separate Admin Email OTP Sign-In ---------- */

export async function apiRequestAdminOtp({ email }) {
  ensureReady();
  const res = await httpsCallable(functions, 'requestAdminOtp')({ email });
  return res.data;
}

export async function apiVerifyAdminOtp({ email, otp }) {
  ensureReady();
  const res = await httpsCallable(functions, 'verifyAdminOtp')({ email, otp });
  return res.data;
}

/* ---------- Participant Profile, Saved Progress & Submission ---------- */

export async function fetchMyProfile(uid) {
  ensureReady();
  const snap = await getDoc(doc(db, 'participants', uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    uid: snap.id,
    fullName: data.fullName || data.displayName || '',
    rollNumber: data.rollNumber || '',
    email: data.email || '',
    emailVerified: Boolean(data.emailVerified),
    verificationStatus: data.verificationStatus || 'Verified',
    participationStatus: data.participationStatus || 'Registered',
    hasSubmitted: Boolean(data.hasSubmitted),
    officialSubmissionId: data.officialSubmissionId || null,
  };
}

export async function fetchMyProgress(uid) {
  ensureReady();
  const snap = await getDoc(doc(db, 'progress', uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    items: Array.isArray(data.items) ? data.items : [],
    serverStartedAtMs: data.serverStartedAt?.toMillis?.() || null,
  };
}

export async function apiSaveGameProgress(items) {
  ensureReady();
  const payload = {
    items: items.map((line) => ({
      sku: line.product.sku,
      bundleQty: line.bundleQty,
    })),
  };
  const res = await httpsCallable(functions, 'saveGameProgress')(payload);
  return res.data;
}

export async function fetchMySubmission(uid) {
  ensureReady();
  const snap = await getDoc(doc(db, 'submissions', uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    submissionId: snap.id,
    fullName: data.fullName || data.displayName || '',
    rollNumber: data.rollNumber || '',
    email: data.email || '',
    finalBill: data.finalBill,
    budget: data.budget,
    remainingBudget: data.remainingBudget,
    totalPoints: data.totalPoints ?? 0,
    completionTimeSec: data.completionTimeSec ?? 0,
    isValid: Boolean(data.isValid),
    status: data.status || (data.isValid ? 'Valid' : 'Invalid'),
    submittedAt: data.submittedAt?.toDate?.()?.toISOString() || null,
  };
}

/**
 * Sends ONLY { sku, bundleQty } pairs. All prices, discounts, mission
 * completion, points, and completion time are calculated on the server.
 */
export async function submitOfficialCart({ items }) {
  ensureReady();
  const payload = {
    items: items.map((line) => ({
      sku: line.product.sku,
      bundleQty: line.bundleQty,
    })),
  };
  const res = await httpsCallable(functions, 'submitOfficialCart')(payload);
  return res.data;
}

/* ---------- Public Top-5 Leaderboard (real-time, zero PII) ---------- */

export function subscribePublicTopFive(onData, onError) {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'publicLeaderboard'),
    orderBy('totalPoints', 'desc'),
    orderBy('completionTimeSec', 'asc'),
    limit(5)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap, idx) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          rank: idx + 1,
          displayName: d.displayName || 'Participant',
          totalPoints: Number(d.totalPoints || 0),
          completionTimeSec: Number(d.completionTimeSec || 0),
        };
      });
      onData(rows);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/* ---------- Admin Dashboard (server-verified custom claims) ---------- */

export async function verifyAdminClaimOnServer() {
  ensureReady();
  const res = await httpsCallable(functions, 'checkAdminAccess')({});
  return res.data;
}

export async function fetchAdminDashboardData() {
  ensureReady();
  const res = await httpsCallable(functions, 'getAdminDashboardData')({});
  return res.data;
}

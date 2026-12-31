/**
 * SMART CART — Production Firebase Cloud Functions (v2)
 *
 * Authentication: Email OTP verification + Firebase Custom Tokens (NO Google Login).
 * Secrets (set via `firebase functions:secrets:set <NAME>`):
 *   - OTP_SECRET    (random 32+ char HMAC secret for salted OTP hashing)
 *   - SMTP_HOST     (e.g., smtp.gmail.com)
 *   - SMTP_PORT     (e.g., 587)
 *   - SMTP_USER     (SMTP username / sender email)
 *   - SMTP_PASS     (SMTP app password / API key)
 *   - SMTP_FROM     (e.g., "SMART CART <noreply@yourdomain.com>")
 *   - ADMIN_EMAILS  (comma-separated authorised admin emails allowlist)
 */

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import nodemailer from 'nodemailer';
import {
  ALLOWED_DOMAIN,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  buildPublicTopFive,
  emailToLockKey,
  evaluateRateLimit,
  evaluateSubmission,
  generateOtpCode,
  generateSalt,
  hashOtp,
  isEmailInAdminAllowlist,
  isValidCollegeEmail,
  isValidEmailFormat,
  normalizeEmail,
  parseAdminAllowlist,
  rankSubmissionsByPoints,
  sanitizeCartItems,
  toPublicLeaderboardEntry,
  validateRegistrationInput,
  verifyOtpHash,
} from './lib/core.js';

initializeApp();
const db = getFirestore();
const adminAuth = getAuth();

const otpSecret = defineSecret('OTP_SECRET');
const smtpHost = defineSecret('SMTP_HOST');
const smtpPort = defineSecret('SMTP_PORT');
const smtpUser = defineSecret('SMTP_USER');
const smtpPass = defineSecret('SMTP_PASS');
const smtpFrom = defineSecret('SMTP_FROM');
const adminEmailsSecret = defineSecret('ADMIN_EMAILS');

const MAIL_SECRETS = [otpSecret, smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom];
const ADMIN_SECRETS = [...MAIL_SECRETS, adminEmailsSecret];

function getOtpSecretValue() {
  return otpSecret.value() || process.env.OTP_SECRET || '';
}

function getAdminAllowlist() {
  return parseAdminAllowlist(adminEmailsSecret.value() || process.env.ADMIN_EMAILS || '');
}

async function sendOtpEmail({ to, code, purpose }) {
  const host = smtpHost.value() || process.env.SMTP_HOST;
  const port = Number(smtpPort.value() || process.env.SMTP_PORT || 587);
  const user = smtpUser.value() || process.env.SMTP_USER;
  const pass = smtpPass.value() || process.env.SMTP_PASS;
  const from = smtpFrom.value() || process.env.SMTP_FROM || user;

  if (!host || !user || !pass) {
    throw new HttpsError(
      'failed-precondition',
      'Email OTP service is not configured yet. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM secrets.'
    );
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const subjectMap = {
    register: 'SMART CART — Verify your college email (OTP)',
    login: 'SMART CART — Your sign-in verification code (OTP)',
    admin: 'SMART CART Admin — Verification code (OTP)',
  };
  const heading = subjectMap[purpose] || subjectMap.login;

  await transporter.sendMail({
    from,
    to,
    subject: heading,
    text: `Your SMART CART verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #fff9ef; border: 2px solid #3b2b21; border-radius: 16px; padding: 24px; color: #3b2b21;">
        <h2 style="margin: 0 0 8px; color: #4c7c57;">SMART CART</h2>
        <p style="margin: 0 0 16px; font-size: 15px;">${heading}</p>
        <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; text-align: center; background: #fff7d6; border: 2px dashed #8c6212; border-radius: 12px; padding: 14px; color: #3b2b21;">
          ${code}
        </div>
        <p style="margin: 16px 0 0; font-size: 13px; color: #5c4637;">
          This code expires in 10 minutes and can be used once. Do not share it with anyone.
        </p>
      </div>
    `,
  });
}

async function enforceRateLimit(key, opts) {
  const ref = db.doc(`rateLimits/${key}`);
  const nowMs = Date.now();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const result = evaluateRateLimit({
      existing: snap.exists ? snap.data() : null,
      nowMs,
      ...opts,
    });
    if (!result.allowed) {
      throw new HttpsError(
        'resource-exhausted',
        result.reason === 'cooldown'
          ? `Please wait ${result.retryAfterSec}s before requesting another code.`
          : `Too many requests. Please try again in ${Math.ceil(result.retryAfterSec / 60)} minute(s).`
      );
    }
    tx.set(ref, result.nextState);
  });
}

function assertVerifiedParticipant(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please register and verify your email first.');
  }
  const email = normalizeEmail(request.auth.token?.email);
  const verified = request.auth.token?.email_verified === true;
  if (!verified || !isValidCollegeEmail(email)) {
    throw new HttpsError(
      'permission-denied',
      `Only verified college email addresses ending in ${ALLOWED_DOMAIN} are allowed.`
    );
  }
  return { uid: request.auth.uid, email };
}

function assertAdmin(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Administrator authentication is required.');
  }
  const email = normalizeEmail(request.auth.token?.email);
  const verified = request.auth.token?.email_verified === true;
  const hasAdminClaim =
    request.auth.token?.admin === true && request.auth.token?.role === 'admin';

  if (!verified || !hasAdminClaim) {
    throw new HttpsError('permission-denied', 'Administrator access denied.');
  }
  return { uid: request.auth.uid, email };
}

function getClientIpHash(request) {
  const raw =
    request.rawRequest?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
    request.rawRequest?.ip ||
    'unknown';
  return hashOtp(raw, 'ip', getOtpSecretValue()).slice(0, 16);
}

/**
 * 1) Participant Registration — Step 1: Request Email OTP
 */
export const requestRegistrationOtp = onCall(
  { cors: true, secrets: MAIL_SECRETS },
  async (request) => {
    const check = validateRegistrationInput({
      fullName: request.data?.fullName,
      rollNumber: request.data?.rollNumber,
      email: request.data?.email,
    });
    if (!check.valid) {
      const firstErr = Object.values(check.errors)[0];
      throw new HttpsError('invalid-argument', firstErr, { fieldErrors: check.errors });
    }

    const { fullName, rollNumber, email, emailKey, rollKey } = check.normalized;
    const ipHash = getClientIpHash(request);

    // Rate limit per email AND per IP
    await enforceRateLimit(`otp_reg_email_${emailKey}`, {
      cooldownMs: 45_000,
      maxPerWindow: 5,
    });
    await enforceRateLimit(`otp_reg_ip_${ipHash}`, {
      cooldownMs: 5_000,
      maxPerWindow: 25,
    });

    // Reject duplicate email or roll number BEFORE sending OTP
    const [emailLockSnap, rollLockSnap] = await Promise.all([
      db.doc(`emailLocks/${emailKey}`).get(),
      db.doc(`rollLocks/${rollKey}`).get(),
    ]);
    if (emailLockSnap.exists) {
      throw new HttpsError(
        'already-exists',
        'This college email is already registered. Please use Sign In instead.'
      );
    }
    if (rollLockSnap.exists) {
      throw new HttpsError(
        'already-exists',
        'This college roll number is already registered.'
      );
    }

    const code = generateOtpCode();
    const salt = generateSalt();
    const codeHash = hashOtp(code, salt, getOtpSecretValue());
    const nowMs = Date.now();

    await db.doc(`otpChallenges/reg_${emailKey}`).set({
      purpose: 'register',
      fullName,
      rollNumber,
      email,
      emailKey,
      rollKey,
      salt,
      codeHash,
      attempts: 0,
      expiresAtMs: nowMs + OTP_TTL_MS,
      createdAt: FieldValue.serverTimestamp(),
    });

    await sendOtpEmail({ to: email, code, purpose: 'register' });

    return {
      ok: true,
      email,
      expiresInSec: Math.round(OTP_TTL_MS / 1000),
      message: `A 6-digit verification code was sent to ${email}.`,
    };
  }
);

/**
 * 2) Participant Registration — Step 2: Verify OTP & Create Account Atomically
 */
export const verifyRegistrationOtp = onCall(
  { cors: true, secrets: MAIL_SECRETS },
  async (request) => {
    const email = normalizeEmail(request.data?.email);
    const otp = String(request.data?.otp || '').trim();
    if (!isValidCollegeEmail(email) || !/^\d{6}$/.test(otp)) {
      throw new HttpsError('invalid-argument', 'Enter your college email and the 6-digit verification code.');
    }

    const emailKey = emailToLockKey(email);
    const challengeRef = db.doc(`otpChallenges/reg_${emailKey}`);
    const secret = getOtpSecretValue();

    // Validate challenge & increment attempts atomically
    const verifiedPayload = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        throw new HttpsError('not-found', 'No active verification code found. Please request a new code.');
      }
      const data = snap.data();
      if (Date.now() > Number(data.expiresAtMs || 0)) {
        tx.delete(challengeRef);
        throw new HttpsError('deadline-exceeded', 'This verification code has expired. Please request a new one.');
      }
      if (Number(data.attempts || 0) >= OTP_MAX_ATTEMPTS) {
        tx.delete(challengeRef);
        throw new HttpsError('resource-exhausted', 'Too many incorrect attempts. Please request a new code.');
      }
      if (!verifyOtpHash(otp, data.salt, data.codeHash, secret)) {
        tx.update(challengeRef, { attempts: FieldValue.increment(1) });
        throw new HttpsError('invalid-argument', 'Incorrect verification code. Please check and try again.');
      }

      // Check locks inside transaction to prevent concurrent duplicate registration
      const emailLockRef = db.doc(`emailLocks/${data.emailKey}`);
      const rollLockRef = db.doc(`rollLocks/${data.rollKey}`);
      const [eLock, rLock] = await Promise.all([tx.get(emailLockRef), tx.get(rollLockRef)]);
      if (eLock.exists) {
        tx.delete(challengeRef);
        throw new HttpsError('already-exists', 'This college email is already registered.');
      }
      if (rLock.exists) {
        tx.delete(challengeRef);
        throw new HttpsError('already-exists', 'This roll number is already registered.');
      }

      return data;
    });

    // Create/get Firebase Auth user with verified email
    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(verifiedPayload.email);
      await adminAuth.updateUser(userRecord.uid, {
        emailVerified: true,
        displayName: verifiedPayload.fullName,
      });
    } catch {
      userRecord = await adminAuth.createUser({
        email: verifiedPayload.email,
        emailVerified: true,
        displayName: verifiedPayload.fullName,
      });
    }

    await adminAuth.setCustomUserClaims(userRecord.uid, {
      role: 'participant',
      admin: false,
    });

    // Commit unique locks + participant profile atomically
    await db.runTransaction(async (tx) => {
      const emailLockRef = db.doc(`emailLocks/${verifiedPayload.emailKey}`);
      const rollLockRef = db.doc(`rollLocks/${verifiedPayload.rollKey}`);
      const partRef = db.doc(`participants/${userRecord.uid}`);
      const [eLock, rLock] = await Promise.all([tx.get(emailLockRef), tx.get(rollLockRef)]);

      if (eLock.exists || rLock.exists) {
        throw new HttpsError('already-exists', 'This college email or roll number is already registered.');
      }

      tx.set(emailLockRef, {
        uid: userRecord.uid,
        email: verifiedPayload.email,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(rollLockRef, {
        uid: userRecord.uid,
        rollNumber: verifiedPayload.rollNumber,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(partRef, {
        uid: userRecord.uid,
        fullName: verifiedPayload.fullName,
        rollNumber: verifiedPayload.rollNumber,
        email: verifiedPayload.email,
        emailVerified: true,
        verificationStatus: 'Verified',
        participationStatus: 'Registered',
        hasSubmitted: false,
        officialSubmissionId: null,
        registeredAt: FieldValue.serverTimestamp(),
        lastLoginAt: FieldValue.serverTimestamp(),
      });
      tx.delete(challengeRef);
    });

    const customToken = await adminAuth.createCustomToken(userRecord.uid, {
      role: 'participant',
      admin: false,
      email: verifiedPayload.email,
      email_verified: true,
    });

    return {
      ok: true,
      customToken,
      participant: {
        uid: userRecord.uid,
        fullName: verifiedPayload.fullName,
        rollNumber: verifiedPayload.rollNumber,
        email: verifiedPayload.email,
        emailVerified: true,
        hasSubmitted: false,
      },
    };
  }
);

/**
 * 3) Returning Participant Sign-In — Request Email OTP
 */
export const requestLoginOtp = onCall(
  { cors: true, secrets: MAIL_SECRETS },
  async (request) => {
    const email = normalizeEmail(request.data?.email);
    if (!isValidCollegeEmail(email)) {
      throw new HttpsError('invalid-argument', `Enter a registered college email ending in ${ALLOWED_DOMAIN}.`);
    }

    const emailKey = emailToLockKey(email);
    await enforceRateLimit(`otp_login_${emailKey}`, { cooldownMs: 45_000, maxPerWindow: 5 });

    const lockSnap = await db.doc(`emailLocks/${emailKey}`).get();
    if (!lockSnap.exists) {
      throw new HttpsError(
        'not-found',
        'No account found for this college email. Please register first.'
      );
    }

    const code = generateOtpCode();
    const salt = generateSalt();
    const codeHash = hashOtp(code, salt, getOtpSecretValue());

    await db.doc(`otpChallenges/login_${emailKey}`).set({
      purpose: 'login',
      email,
      uid: lockSnap.data().uid,
      salt,
      codeHash,
      attempts: 0,
      expiresAtMs: Date.now() + OTP_TTL_MS,
      createdAt: FieldValue.serverTimestamp(),
    });

    await sendOtpEmail({ to: email, code, purpose: 'login' });

    return {
      ok: true,
      email,
      expiresInSec: Math.round(OTP_TTL_MS / 1000),
      message: `A 6-digit sign-in code was sent to ${email}.`,
    };
  }
);

/**
 * 4) Returning Participant Sign-In — Verify OTP & Return Custom Token
 */
export const verifyLoginOtp = onCall(
  { cors: true, secrets: MAIL_SECRETS },
  async (request) => {
    const email = normalizeEmail(request.data?.email);
    const otp = String(request.data?.otp || '').trim();
    if (!isValidCollegeEmail(email) || !/^\d{6}$/.test(otp)) {
      throw new HttpsError('invalid-argument', 'Enter your college email and the 6-digit code.');
    }

    const emailKey = emailToLockKey(email);
    const challengeRef = db.doc(`otpChallenges/login_${emailKey}`);
    const secret = getOtpSecretValue();

    const verified = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        throw new HttpsError('not-found', 'No active sign-in code found. Please request a new code.');
      }
      const data = snap.data();
      if (Date.now() > Number(data.expiresAtMs || 0)) {
        tx.delete(challengeRef);
        throw new HttpsError('deadline-exceeded', 'This verification code has expired.');
      }
      if (Number(data.attempts || 0) >= OTP_MAX_ATTEMPTS) {
        tx.delete(challengeRef);
        throw new HttpsError('resource-exhausted', 'Too many incorrect attempts. Request a new code.');
      }
      if (!verifyOtpHash(otp, data.salt, data.codeHash, secret)) {
        tx.update(challengeRef, { attempts: FieldValue.increment(1) });
        throw new HttpsError('invalid-argument', 'Incorrect verification code.');
      }
      tx.delete(challengeRef);
      return data;
    });

    await db.doc(`participants/${verified.uid}`).set(
      { lastLoginAt: FieldValue.serverTimestamp() },
      { merge: true }
    );

    const customToken = await adminAuth.createCustomToken(verified.uid, {
      role: 'participant',
      admin: false,
      email: verified.email,
      email_verified: true,
    });

    const partSnap = await db.doc(`participants/${verified.uid}`).get();
    return {
      ok: true,
      customToken,
      participant: partSnap.exists ? partSnap.data() : { uid: verified.uid, email: verified.email },
    };
  }
);

/**
 * 5) Separate Admin Email OTP Login (checked strictly against ADMIN_EMAILS allowlist)
 */
export const requestAdminOtp = onCall(
  { cors: true, secrets: ADMIN_SECRETS },
  async (request) => {
    const email = normalizeEmail(request.data?.email);
    if (!isValidEmailFormat(email)) {
      throw new HttpsError('invalid-argument', 'Please enter a valid administrator email address.');
    }

    const emailKey = emailToLockKey(email);
    await enforceRateLimit(`otp_admin_${emailKey}`, { cooldownMs: 45_000, maxPerWindow: 5 });

    const allowlist = getAdminAllowlist();
    if (!isEmailInAdminAllowlist(email, allowlist)) {
      throw new HttpsError('permission-denied', 'This email address is not authorised for admin access.');
    }

    const code = generateOtpCode();
    const salt = generateSalt();
    const codeHash = hashOtp(code, salt, getOtpSecretValue());

    await db.doc(`otpChallenges/admin_${emailKey}`).set({
      purpose: 'admin',
      email,
      salt,
      codeHash,
      attempts: 0,
      expiresAtMs: Date.now() + OTP_TTL_MS,
      createdAt: FieldValue.serverTimestamp(),
    });

    await sendOtpEmail({ to: email, code, purpose: 'admin' });
    return { ok: true, message: `Administrator verification code sent to ${email}.` };
  }
);

export const verifyAdminOtp = onCall(
  { cors: true, secrets: ADMIN_SECRETS },
  async (request) => {
    const email = normalizeEmail(request.data?.email);
    const otp = String(request.data?.otp || '').trim();
    if (!isValidEmailFormat(email) || !/^\d{6}$/.test(otp)) {
      throw new HttpsError('invalid-argument', 'Enter your admin email and 6-digit code.');
    }

    const allowlist = getAdminAllowlist();
    if (!isEmailInAdminAllowlist(email, allowlist)) {
      throw new HttpsError('permission-denied', 'This email address is not authorised for admin access.');
    }

    const emailKey = emailToLockKey(email);
    const challengeRef = db.doc(`otpChallenges/admin_${emailKey}`);
    const secret = getOtpSecretValue();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        throw new HttpsError('not-found', 'No active admin verification code found.');
      }
      const data = snap.data();
      if (Date.now() > Number(data.expiresAtMs || 0)) {
        tx.delete(challengeRef);
        throw new HttpsError('deadline-exceeded', 'This verification code has expired.');
      }
      if (Number(data.attempts || 0) >= OTP_MAX_ATTEMPTS) {
        tx.delete(challengeRef);
        throw new HttpsError('resource-exhausted', 'Too many incorrect attempts.');
      }
      if (!verifyOtpHash(otp, data.salt, data.codeHash, secret)) {
        tx.update(challengeRef, { attempts: FieldValue.increment(1) });
        throw new HttpsError('invalid-argument', 'Incorrect verification code.');
      }
      tx.delete(challengeRef);
    });

    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
      await adminAuth.updateUser(userRecord.uid, { emailVerified: true });
    } catch {
      userRecord = await adminAuth.createUser({
        email,
        emailVerified: true,
        displayName: 'SMART CART Admin',
      });
    }

    await adminAuth.setCustomUserClaims(userRecord.uid, {
      role: 'admin',
      admin: true,
    });

    const customToken = await adminAuth.createCustomToken(userRecord.uid, {
      role: 'admin',
      admin: true,
      email,
      email_verified: true,
    });

    return { ok: true, customToken, email };
  }
);

/**
 * 6) Game Progress Persistence (server-owned startedAt timer!)
 */
export const saveGameProgress = onCall({ cors: true }, async (request) => {
  const user = assertVerifiedParticipant(request);
  const rawItems = Array.isArray(request.data?.items) ? request.data.items : [];
  const items = rawItems.length > 0 ? sanitizeCartItems(rawItems) : [];

  const progressRef = db.doc(`progress/${user.uid}`);
  const partRef = db.doc(`participants/${user.uid}`);

  const saved = await db.runTransaction(async (tx) => {
    const [progSnap, partSnap] = await Promise.all([tx.get(progressRef), tx.get(partRef)]);
    if (partSnap.exists && partSnap.data().hasSubmitted) {
      return { locked: true, items: progSnap.exists ? progSnap.data().items || [] : [] };
    }

    const existingStartedAt = progSnap.exists ? progSnap.data().serverStartedAt : null;
    tx.set(
      progressRef,
      {
        uid: user.uid,
        items,
        serverStartedAt: existingStartedAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    if (partSnap.exists && partSnap.data().participationStatus !== 'Submitted') {
      tx.update(partRef, {
        participationStatus: items.length > 0 ? 'In Progress' : 'Registered',
        lastLoginAt: FieldValue.serverTimestamp(),
      });
    }
    return { locked: false, items };
  });

  return { ok: true, ...saved };
});

/**
 * 7) Official Server-Validated Submission & Points-Based Scoring
 *    Never trusts points, prices, bill totals, or completion time sent from browser!
 */
export const submitOfficialCart = onCall({ cors: true }, async (request) => {
  const user = assertVerifiedParticipant(request);
  const emailKey = emailToLockKey(user.email);

  await enforceRateLimit(`submit_${user.uid}`, {
    cooldownMs: 3_000,
    maxPerWindow: 10,
  });

  let sanitizedItems;
  try {
    sanitizedItems = sanitizeCartItems(request.data?.items);
  } catch (err) {
    throw new HttpsError('invalid-argument', err.message);
  }

  const [configSnap, answerKeySnap, progressSnap, participantSnap] = await Promise.all([
    db.doc('config/default').get(),
    db.doc('private/answerKey').get(),
    db.doc(`progress/${user.uid}`).get(),
    db.doc(`participants/${user.uid}`).get(),
  ]);

  if (!configSnap.exists || !answerKeySnap.exists) {
    throw new HttpsError('failed-precondition', 'Game configuration is not initialized on the server.');
  }
  if (!participantSnap.exists) {
    throw new HttpsError('failed-precondition', 'Participant profile not found. Please register first.');
  }

  const gameConfig = configSnap.data();
  const { products: answerKey = {}, publicCatalog = {} } = answerKeySnap.data();
  const participant = participantSnap.data();

  const serverStartedAtMs =
    progressSnap.exists && progressSnap.data().serverStartedAt?.toMillis
      ? progressSnap.data().serverStartedAt.toMillis()
      : participant.registeredAt?.toMillis?.() || Date.now();
  const nowMs = Date.now();

  let evaluated;
  try {
    evaluated = evaluateSubmission({
      items: sanitizedItems,
      publicCatalog,
      answerKey,
      config: gameConfig,
      serverStartedAtMs,
      nowMs,
    });
  } catch (err) {
    throw new HttpsError('invalid-argument', err.message);
  }

  // Only allow submitting once the required mission is completed
  if (!evaluated.isMissionComplete) {
    throw new HttpsError(
      'failed-precondition',
      `Please complete all required mission items before submitting (${evaluated.missingCategories.length} remaining).`,
      { missingCategories: evaluated.missingCategories }
    );
  }

  const lockRef = db.doc(`submissionLocks/${emailKey}`);
  const submissionRef = db.doc(`submissions/${user.uid}`);
  const participantRef = db.doc(`participants/${user.uid}`);
  const publicLbRef = db.doc(`publicLeaderboard/${user.uid}`);

  const submissionRecord = {
    uid: user.uid,
    email: user.email,
    fullName: participant.fullName || participant.displayName || 'Participant',
    displayName: participant.fullName || participant.displayName || 'Participant',
    rollNumber: participant.rollNumber || '',
    ...evaluated,
    submittedAt: FieldValue.serverTimestamp(),
  };

  await db.runTransaction(async (tx) => {
    const [lockSnap, subSnap] = await Promise.all([tx.get(lockRef), tx.get(submissionRef)]);
    if (lockSnap.exists || subSnap.exists) {
      throw new HttpsError(
        'already-exists',
        'An official submission has already been recorded for this participant.'
      );
    }

    tx.set(lockRef, {
      uid: user.uid,
      email: user.email,
      rollNumber: participant.rollNumber || '',
      submittedAt: FieldValue.serverTimestamp(),
    });
    tx.set(submissionRef, submissionRecord);
    tx.update(participantRef, {
      hasSubmitted: true,
      participationStatus: 'Submitted',
      officialSubmissionId: user.uid,
      lastLoginAt: FieldValue.serverTimestamp(),
    });

    // Only VALID completed submissions qualify for the public top-5 leaderboard
    if (evaluated.isValid) {
      tx.set(publicLbRef, {
        ...toPublicLeaderboardEntry({
          displayName: submissionRecord.fullName,
          totalPoints: evaluated.totalPoints,
          completionTimeSec: evaluated.completionTimeSec,
          submittedAt: FieldValue.serverTimestamp(),
        }),
      });
    }
  });

  // Safe confirmation receipt (does not expose private answer key reasons/item ratings)
  return {
    submissionId: user.uid,
    fullName: submissionRecord.fullName,
    rollNumber: submissionRecord.rollNumber,
    email: user.email,
    finalBill: evaluated.finalBill,
    budget: evaluated.budget,
    remainingBudget: evaluated.remainingBudget,
    totalPoints: evaluated.totalPoints,
    completionTimeSec: evaluated.completionTimeSec,
    isValid: evaluated.isValid,
    status: evaluated.status,
    submittedAt: new Date(nowMs).toISOString(),
  };
});

/**
 * 8) Admin Check & Full Dashboard Data (Server-Verified Custom Claim!)
 */
export const checkAdminAccess = onCall({ cors: true }, async (request) => {
  const admin = assertAdmin(request);
  return { ok: true, email: admin.email };
});

export const getAdminDashboardData = onCall({ cors: true }, async (request) => {
  assertAdmin(request);

  const [participantsSnap, submissionsSnap, configSnap] = await Promise.all([
    db.collection('participants').get(),
    db.collection('submissions').get(),
    db.doc('config/default').get(),
  ]);

  const participants = participantsSnap.docs.map((d) => {
    const data = d.data();
    return {
      ...data,
      uid: d.id,
      fullName: data.fullName || data.displayName || '',
      registeredAt: data.registeredAt?.toDate?.()?.toISOString() || null,
      lastLoginAt: data.lastLoginAt?.toDate?.()?.toISOString() || null,
    };
  });

  const submissions = submissionsSnap.docs.map((d) => {
    const data = d.data();
    return {
      ...data,
      submissionId: d.id,
      fullName: data.fullName || data.displayName || '',
      submittedAt: data.submittedAt?.toDate?.()?.toISOString() || null,
    };
  });

  const fullLeaderboard = rankSubmissionsByPoints(submissions);
  const topFive = buildPublicTopFive(submissions);
  const validSubmissions = submissions.filter((s) => s.isValid);
  const pendingParticipants = participants.filter((p) => !p.hasSubmitted).length;
  const highestScore =
    validSubmissions.length > 0
      ? Math.max(...validSubmissions.map((s) => Number(s.totalPoints || 0)))
      : 0;
  const avgCompletionTimeSec =
    submissions.length > 0
      ? Math.round(
          submissions.reduce((acc, s) => acc + Number(s.completionTimeSec || 0), 0) /
            submissions.length
        )
      : 0;

  return {
    stats: {
      totalParticipants: participants.length,
      totalSubmissions: submissions.length,
      pendingParticipants,
      validSubmissions: validSubmissions.length,
      invalidSubmissions: submissions.length - validSubmissions.length,
      avgCompletionTimeSec,
      highestScore,
    },
    scoringRules: configSnap.exists ? configSnap.data().scoring || {} : {},
    topFive,
    leaderboard: fullLeaderboard,
    participants,
    submissions,
  };
});

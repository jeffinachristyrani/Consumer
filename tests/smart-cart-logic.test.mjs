/**
 * SMART CART — Automated Backend Logic & Security Test Suite
 *
 * Tests the exact pure functions executed inside functions/index.js:
 *   - Registration input validation & @mepcoeng.ac.in domain enforcement
 *   - Normalization & duplicate detection (email + roll number)
 *   - OTP generation, salted HMAC hashing, constant-time verify & tamper rejection
 *   - Rate limiting cooldown + hourly window caps
 *   - Server-side scoring, breakdown, offers, discounts, expiry & tamper resistance
 *   - Points-based ranking (highest points -> shortest completion time)
 *   - Public leaderboard top-5 sanitization (zero PII leaked)
 *   - Concurrent duplicate submission race prevention (simulated atomic transaction)
 *   - Admin allowlist verification
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildPublicTopFive,
  evaluateRateLimit,
  evaluateSubmission,
  generateOtpCode,
  generateSalt,
  hashOtp,
  isEmailInAdminAllowlist,
  normalizeEmail,
  normalizeRollNumber,
  parseAdminAllowlist,
  rankSubmissionsByPoints,
  toPublicLeaderboardEntry,
  validateRegistrationInput,
  verifyOtpHash,
} from '../functions/lib/core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const configDefault = JSON.parse(fs.readFileSync(path.join(root, 'src/data/config.default.json'), 'utf8'));
const publicProducts = JSON.parse(fs.readFileSync(path.join(root, 'src/data/products.public.json'), 'utf8'));
const answerKey = JSON.parse(fs.readFileSync(path.join(root, 'scripts/private/products.answer-key.json'), 'utf8'));

const publicCatalog = Object.fromEntries(publicProducts.map((p) => [p.sku, p]));
const serverConfig = {
  gameDate: configDefault.gameDate,
  budget: configDefault.defaultMission.budget,
  requiredCategories: configDefault.defaultMission.requiredCategories,
  scoring: { ...configDefault.scoring, onBudgetBonus: 0, extraCategoryPenalty: 0 },
};

function findSku(categoryKey, rating) {
  const match = publicProducts.find(
    (p) => p.categoryKey === categoryKey && answerKey[p.sku]?.rating === rating
  );
  assert.ok(match, `Expected SKU for ${categoryKey}/${rating}`);
  return match.sku;
}

test('accepts valid @mepcoeng.ac.in registration and normalizes email + roll number', () => {
  const res = validateRegistrationInput({
    fullName: '  Ananya   R  ',
    rollNumber: ' 22cse 041 ',
    email: '  Ananya.22CSE041@MepcoEng.AC.IN ',
  });
  assert.equal(res.valid, true);
  assert.equal(res.normalized.fullName, 'Ananya R');
  assert.equal(res.normalized.rollNumber, '22CSE041');
  assert.equal(res.normalized.email, 'ananya.22cse041@mepcoeng.ac.in');
  assert.equal(
    normalizeEmail('TEST@MEPCOENG.AC.IN'),
    normalizeEmail('  test@mepcoeng.ac.in ')
  );
  assert.equal(normalizeRollNumber('22 cse 001'), '22CSE001');
});

test('rejects non-college domains, malformed emails, and invalid roll numbers', () => {
  assert.equal(
    validateRegistrationInput({ fullName: 'A', rollNumber: '22CSE001', email: 'a@gmail.com' }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({ fullName: 'Valid Name', rollNumber: '22CSE001', email: 'student@gmail.com' }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({ fullName: 'Valid Name', rollNumber: '22CSE001', email: 'fake-mepcoeng.ac.in' }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({ fullName: 'Valid Name', rollNumber: '22CSE001', email: 'a@evil.mepcoeng.ac.in' }).valid,
    false
  );
  assert.equal(
    validateRegistrationInput({ fullName: 'Valid Name', rollNumber: '!!', email: 'ok@mepcoeng.ac.in' }).valid,
    false
  );
});

test('OTP generation, salted HMAC hashing, and constant-time verification', () => {
  const secret = 'test-secret-key-32-chars-minimum!';
  const code = generateOtpCode();
  const salt = generateSalt();
  const digest = hashOtp(code, salt, secret);

  assert.match(code, /^\d{6}$/);
  assert.equal(verifyOtpHash(code, salt, digest, secret), true);
  assert.equal(verifyOtpHash('000000', salt, digest, secret), code === '000000');
  assert.equal(verifyOtpHash('12345', salt, digest, secret), false);
  assert.equal(verifyOtpHash(code, salt, digest, 'wrong-secret'), false);
});

test('rate limiting enforces cooldown and hourly window cap', () => {
  const t0 = 1_700_000_000_000;
  const r1 = evaluateRateLimit({ existing: null, nowMs: t0, cooldownMs: 45_000, maxPerWindow: 2 });
  assert.equal(r1.allowed, true);

  const r2 = evaluateRateLimit({ existing: r1.nextState, nowMs: t0 + 10_000, cooldownMs: 45_000, maxPerWindow: 2 });
  assert.equal(r2.allowed, false);
  assert.equal(r2.reason, 'cooldown');

  const r3 = evaluateRateLimit({ existing: r1.nextState, nowMs: t0 + 60_000, cooldownMs: 45_000, maxPerWindow: 2 });
  assert.equal(r3.allowed, true);

  const r4 = evaluateRateLimit({ existing: r3.nextState, nowMs: t0 + 120_000, cooldownMs: 45_000, maxPerWindow: 2 });
  assert.equal(r4.allowed, false);
  assert.equal(r4.reason, 'window_cap');
});

test('server-side scoring computes exact Green total points, bill, and ignores client tampering', () => {
  const items = serverConfig.requiredCategories.map((cat) => ({
    sku: findSku(cat, 'Green'),
    bundleQty: 1,
    // Malicious client-injected fields MUST be ignored completely!
    points: 99999,
    sellingPricePerPack: 1,
    finalBill: 12,
    completionTimeSec: 1,
  }));

  const startMs = 1_700_000_000_000;
  const nowMs = startMs + 185_000; // 185 seconds elapsed

  const result = evaluateSubmission({
    items,
    publicCatalog,
    answerKey,
    config: serverConfig,
    serverStartedAtMs: startMs,
    nowMs,
  });

  assert.equal(result.isMissionComplete, true);
  assert.equal(result.isWithinBudget, true);
  assert.equal(result.isValid, true);
  assert.equal(result.status, 'Valid');
  assert.equal(result.finalBill, 1336);
  assert.equal(result.remainingBudget, 164);
  assert.equal(result.totalPoints, 120); // 12 Green * 10 pts
  assert.equal(result.completionTimeSec, 185);
  assert.equal(result.ratingCounts.Green, 12);
});

test('detects incomplete mission, multi-buy offer traps, and over-budget carts', () => {
  const incomplete = evaluateSubmission({
    items: [{ sku: findSku('rice', 'Green'), bundleQty: 1 }],
    publicCatalog,
    answerKey,
    config: serverConfig,
    serverStartedAtMs: 1000,
    nowMs: 11000,
  });
  assert.equal(incomplete.isMissionComplete, false);
  assert.equal(incomplete.isValid, false);
  assert.equal(incomplete.status, 'Incomplete');

  // All 12 Yellow multi-buy 2-pack offers exceed ₹1,500 budget heavily!
  const allYellow = serverConfig.requiredCategories.map((cat) => ({
    sku: findSku(cat, 'Yellow'),
    bundleQty: 1,
  }));
  const over = evaluateSubmission({
    items: allYellow,
    publicCatalog,
    answerKey,
    config: serverConfig,
    serverStartedAtMs: 1000,
    nowMs: 61000,
  });
  assert.equal(over.isMissionComplete, true);
  assert.equal(over.isWithinBudget, false);
  assert.equal(over.isValid, false);
  assert.equal(over.status, 'Over Budget');
  assert.equal(over.totalPacks, 24);
  assert.equal(over.totalPoints, 24); // 12 Yellow * 2 pts
});

test('ranks by highest points first, then shortest completion time (never bill amount)', () => {
  const ranked = rankSubmissionsByPoints([
    { uid: 'low-bill-low-pts', displayName: 'Cheap Cart', totalPoints: 80, finalBill: 900, completionTimeSec: 60, isValid: true },
    { uid: 'high-pts-slow', displayName: 'Slower Top', totalPoints: 116, finalBill: 1400, completionTimeSec: 210, isValid: true },
    { uid: 'high-pts-fast', displayName: 'Faster Top', totalPoints: 116, finalBill: 1450, completionTimeSec: 150, isValid: true },
    { uid: 'invalid-high', displayName: 'Over Budget', totalPoints: 120, finalBill: 1900, completionTimeSec: 40, isValid: false },
  ]);

  assert.deepEqual(
    ranked.map((r) => r.uid),
    ['high-pts-fast', 'high-pts-slow', 'low-bill-low-pts', 'invalid-high']
  );
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 2);
  assert.equal(ranked[2].rank, 3);
  assert.equal(ranked[3].rank, null);
});

test('public leaderboard shows strictly Top 5 and leaks zero PII', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({
    uid: `u${i}`,
    displayName: `Student ${i}`,
    email: `student${i}@mepcoeng.ac.in`,
    rollNumber: `22CSE00${i}`,
    finalBill: 1300 + i * 10,
    totalPoints: 100 + i,
    completionTimeSec: 200 - i * 5,
    isValid: true,
    items: [{ sku: 'sc_123' }],
  }));

  const top5 = buildPublicTopFive(many);
  assert.equal(top5.length, 5);
  assert.equal(top5[0].totalPoints, 107);
  assert.equal(top5[4].totalPoints, 103);

  const sanitized = toPublicLeaderboardEntry(many[0]);
  assert.deepEqual(Object.keys(sanitized).sort(), [
    'completionTimeSec',
    'displayName',
    'submittedAt',
    'totalPoints',
  ]);
  assert.equal('email' in top5[0], false);
  assert.equal('rollNumber' in top5[0], false);
  assert.equal('finalBill' in top5[0], false);
  assert.equal('items' in top5[0], false);
});

test('prevents concurrent duplicate official submissions atomically', async () => {
  const locks = new Set();
  async function tryAtomicSubmit(email) {
    const key = normalizeEmail(email);
    await Promise.resolve(); // Simulate async boundary
    if (locks.has(key)) throw new Error('already-exists');
    locks.add(key);
    return { ok: true };
  }

  const results = await Promise.allSettled([
    tryAtomicSubmit('dup@mepcoeng.ac.in'),
    tryAtomicSubmit('DUP@MEPCOENG.AC.IN'),
    tryAtomicSubmit(' dup@mepcoeng.ac.in '),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 2);
});

test('admin allowlist check rejects participants and unauthorised emails', () => {
  const allowlist = parseAdminAllowlist('admin1@mepcoeng.ac.in, coordinator@mepcoeng.ac.in');
  assert.equal(isEmailInAdminAllowlist('ADMIN1@mepcoeng.ac.in', allowlist), true);
  assert.equal(isEmailInAdminAllowlist('student@mepcoeng.ac.in', allowlist), false);
  assert.equal(isEmailInAdminAllowlist('hacker@gmail.com', allowlist), false);
});

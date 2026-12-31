/**
 * SMART CART — Pure Server-Side Core Logic
 *
 * Shared between Firebase Cloud Functions (functions/index.js) and the
 * automated Node test suite (tests/smart-cart-logic.test.mjs).
 * Zero side effects and zero external dependencies (Node crypto only).
 */

import crypto from 'node:crypto';

export const ALLOWED_DOMAIN = '@mepcoeng.ac.in';
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;

export const DEFAULT_SCORING_RULES = Object.freeze({
  Green: 10,
  Blue: 8,
  Lavender: 5,
  Yellow: 2,
  Red: -5,
  onBudgetBonus: 0,
  extraCategoryPenalty: 0,
});

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const ROLL_RE = /^[A-Z0-9][A-Z0-9/-]{3,24}$/;
const SKU_RE = /^sc_[a-z0-9]+$/;

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmailFormat(email) {
  const norm = normalizeEmail(email);
  return norm.length > 0 && norm.length <= 254 && EMAIL_RE.test(norm);
}

export function isValidCollegeEmail(email) {
  const norm = normalizeEmail(email);
  return isValidEmailFormat(norm) && norm.endsWith(ALLOWED_DOMAIN);
}

export function normalizeRollNumber(rollNumber) {
  return String(rollNumber ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function isValidRollNumber(rollNumber) {
  const norm = normalizeRollNumber(rollNumber);
  return ROLL_RE.test(norm);
}

export function emailToLockKey(email) {
  return normalizeEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function rollToLockKey(rollNumber) {
  return normalizeRollNumber(rollNumber).replace(/[^a-z0-9]/gi, '_').toLowerCase();
}

export function validateRegistrationInput({ fullName, rollNumber, email }) {
  const cleanName = String(fullName ?? '').trim().replace(/\s+/g, ' ');
  const cleanRoll = normalizeRollNumber(rollNumber);
  const cleanEmail = normalizeEmail(email);
  const errors = {};

  if (cleanName.length < 2 || cleanName.length > 100) {
    errors.fullName = 'Please enter your full name (2–100 characters).';
  }
  if (!isValidRollNumber(cleanRoll)) {
    errors.rollNumber = 'Please enter a valid college roll number (e.g., 22CSE001).';
  }
  if (!isValidEmailFormat(cleanEmail)) {
    errors.email = 'Please enter a valid email address.';
  } else if (!cleanEmail.endsWith(ALLOWED_DOMAIN)) {
    errors.email = `Only college email addresses ending in ${ALLOWED_DOMAIN} are allowed.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      fullName: cleanName,
      rollNumber: cleanRoll,
      email: cleanEmail,
      emailKey: emailToLockKey(cleanEmail),
      rollKey: rollToLockKey(cleanRoll),
    },
  };
}

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function generateSalt() {
  return crypto.randomBytes(16).toString('hex');
}

export function hashOtp(code, salt, serverSecret) {
  return crypto
    .createHmac('sha256', String(serverSecret || 'smart-cart-otp-fallback'))
    .update(`${salt}:${String(code).trim()}`)
    .digest('hex');
}

export function verifyOtpHash(code, salt, expectedHashHex, serverSecret) {
  if (!/^\d{6}$/.test(String(code ?? '').trim())) return false;
  if (!salt || !expectedHashHex) return false;
  const candidate = Buffer.from(hashOtp(code, salt, serverSecret), 'hex');
  const expected = Buffer.from(String(expectedHashHex), 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function evaluateRateLimit({
  existing,
  nowMs,
  cooldownMs = 45_000,
  windowMs = 60 * 60 * 1000,
  maxPerWindow = 5,
}) {
  if (!existing) {
    return {
      allowed: true,
      retryAfterSec: 0,
      nextState: { count: 1, windowStartMs: nowMs, lastAttemptMs: nowMs },
    };
  }

  const lastMs = Number(existing.lastAttemptMs || 0);
  const winStart = Number(existing.windowStartMs || nowMs);
  const elapsedSinceLast = nowMs - lastMs;

  if (elapsedSinceLast < cooldownMs) {
    return {
      allowed: false,
      reason: 'cooldown',
      retryAfterSec: Math.ceil((cooldownMs - elapsedSinceLast) / 1000),
      nextState: existing,
    };
  }

  if (nowMs - winStart > windowMs) {
    return {
      allowed: true,
      retryAfterSec: 0,
      nextState: { count: 1, windowStartMs: nowMs, lastAttemptMs: nowMs },
    };
  }

  const count = Number(existing.count || 0);
  if (count >= maxPerWindow) {
    return {
      allowed: false,
      reason: 'window_cap',
      retryAfterSec: Math.ceil((windowMs - (nowMs - winStart)) / 1000),
      nextState: existing,
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    nextState: { count: count + 1, windowStartMs: winStart, lastAttemptMs: nowMs },
  };
}

export function parseAdminAllowlist(rawValue) {
  return String(rawValue ?? '')
    .split(/[\s,;]+/)
    .map((e) => normalizeEmail(e))
    .filter((e) => e.length > 0 && isValidEmailFormat(e));
}

export function isEmailInAdminAllowlist(email, allowlist) {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  return allowlist.includes(norm);
}

/**
 * Sanitizes and merges client-submitted cart lines ({ sku, bundleQty }).
 * Throws an Error with message if malformed. Ignores any client-sent prices/points!
 */
export function sanitizeCartItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Your basket is empty. Add products before submitting.');
  }
  if (rawItems.length > 60) {
    throw new Error('Too many distinct product lines in basket.');
  }

  const merged = new Map();
  for (const line of rawItems) {
    const sku = String(line?.sku ?? '').trim();
    const bundleQty = Number(line?.bundleQty);
    if (!SKU_RE.test(sku) || !Number.isInteger(bundleQty) || bundleQty <= 0 || bundleQty > 50) {
      throw new Error('Invalid product SKU or quantity in basket.');
    }
    merged.set(sku, (merged.get(sku) || 0) + bundleQty);
  }
  return Array.from(merged.entries()).map(([sku, bundleQty]) => ({ sku, bundleQty }));
}

/**
 * Authoritative server-side scoring & validation engine.
 * NEVER reads prices, discounts, points, or completion time from client payloads.
 */
export function evaluateSubmission({
  items,
  publicCatalog,
  answerKey,
  config,
  serverStartedAtMs,
  nowMs,
}) {
  const sanitized = sanitizeCartItems(items);
  const requiredCategories = Array.isArray(config?.requiredCategories)
    ? config.requiredCategories
    : [];
  const budget = Number(config?.budget ?? 1500);
  const gameDateStr = String(config?.gameDate ?? '2027-01-15');
  const scoring = { ...DEFAULT_SCORING_RULES, ...(config?.scoring || {}) };

  let finalBill = 0;
  let totalPacks = 0;
  let totalMrpValue = 0;
  let totalDiscountSavings = 0;
  const ratingCounts = { Green: 0, Blue: 0, Lavender: 0, Yellow: 0, Red: 0 };
  const coveredCategories = new Set();
  const categoryEntries = new Map();
  const evaluatedItems = [];

  for (const { sku, bundleQty } of sanitized) {
    const pubItem = publicCatalog[sku];
    const keyItem = answerKey[sku];
    if (!pubItem || !keyItem) {
      throw new Error(`Unknown product SKU: ${sku}`);
    }

    const packsInOffer = Number(pubItem.packsInOffer || 1);
    const unitSellingPrice = Number(pubItem.sellingPricePerPack);
    const mrpPerPack =
      pubItem.mrpPerPack === null || pubItem.mrpPerPack === undefined
        ? null
        : Number(pubItem.mrpPerPack);
    const totalPaidForOffer = Number(pubItem.totalPaidForOffer ?? unitSellingPrice * packsInOffer);
    const lineTotal = totalPaidForOffer * bundleQty;
    const linePacks = packsInOffer * bundleQty;
    const lineMrp = mrpPerPack !== null ? mrpPerPack * linePacks : null;
    const lineDiscountAmount =
      lineMrp !== null ? Number((lineMrp - lineTotal).toFixed(2)) : null;

    finalBill += lineTotal;
    totalPacks += linePacks;
    if (lineMrp !== null) {
      totalMrpValue += lineMrp;
      if (lineDiscountAmount > 0) {
        totalDiscountSavings += lineDiscountAmount;
      }
    }

    const isExpired =
      pubItem.bestBefore && typeof pubItem.bestBefore === 'string'
        ? pubItem.bestBefore < gameDateStr
        : false;
    const isAboveMrp = mrpPerPack !== null && unitSellingPrice > mrpPerPack;
    const rating = String(keyItem.rating || 'Lavender');
    const points = Number(scoring[rating] ?? keyItem.points ?? 0);

    if (Object.prototype.hasOwnProperty.call(ratingCounts, rating)) {
      ratingCounts[rating] += 1;
    }

    const catKey = pubItem.categoryKey;
    coveredCategories.add(catKey);
    if (!categoryEntries.has(catKey)) {
      categoryEntries.set(catKey, []);
    }
    categoryEntries.get(catKey).push({
      sku,
      brand: pubItem.brand,
      rating,
      points,
    });

    evaluatedItems.push({
      sku,
      sourceId: keyItem.sourceId,
      categoryKey: catKey,
      categoryLabel: pubItem.categoryLabel,
      brand: pubItem.brand,
      productName: pubItem.productName,
      packSize: pubItem.packSize,
      unit: pubItem.unit,
      mrpPerPack,
      sellingPricePerPack: unitSellingPrice,
      offerText: pubItem.offerText || 'No offer',
      packsInOffer,
      bundleQty,
      linePacks,
      lineTotal: Number(lineTotal.toFixed(2)),
      lineDiscountAmount,
      effectiveUnitPrice: pubItem.effectiveUnitPrice,
      unitPriceBasis: pubItem.unitPriceBasis,
      rating,
      points,
      alertType: isExpired ? 'expired' : isAboveMrp ? 'above_mrp' : keyItem.alertType || null,
      reason: keyItem.reason || '',
    });
  }

  // Score once per required category. If multiple brands of the same required
  // category are added, score the lowest-scoring selection to prevent gaming.
  const categoryBreakdown = [];
  let baseCategoryPoints = 0;

  for (const catKey of requiredCategories) {
    const picks = categoryEntries.get(catKey) || [];
    if (picks.length === 0) {
      categoryBreakdown.push({
        categoryKey: catKey,
        status: 'missing',
        selectedBrand: null,
        rating: null,
        points: 0,
      });
      continue;
    }
    const worst = [...picks].sort((a, b) => a.points - b.points)[0];
    baseCategoryPoints += worst.points;
    categoryBreakdown.push({
      categoryKey: catKey,
      status: picks.length > 1 ? 'multiple_selected_lowest_scored' : 'scored',
      selectedBrand: worst.brand,
      rating: worst.rating,
      points: worst.points,
    });
  }

  const missingCategories = requiredCategories.filter((k) => !coveredCategories.has(k));
  const extraCategories = Array.from(coveredCategories).filter(
    (k) => !requiredCategories.includes(k)
  );
  const isMissionComplete = missingCategories.length === 0;
  const isWithinBudget = finalBill <= budget;
  const isValid = isMissionComplete && isWithinBudget;

  const onBudgetBonus = isValid ? Number(scoring.onBudgetBonus || 0) : 0;
  const extraCategoryPenalty =
    extraCategories.length * Number(scoring.extraCategoryPenalty || 0);
  const totalPoints = baseCategoryPoints + onBudgetBonus - extraCategoryPenalty;

  const invalidReasons = [];
  if (!isMissionComplete) {
    invalidReasons.push(`Missing ${missingCategories.length} required mission category(s).`);
  }
  if (!isWithinBudget) {
    invalidReasons.push(`Exceeded budget of ₹${budget} (final bill ₹${finalBill}).`);
  }

  const safeStartMs =
    Number.isFinite(serverStartedAtMs) && serverStartedAtMs > 0 && serverStartedAtMs <= nowMs
      ? serverStartedAtMs
      : nowMs;
  const completionTimeSec = Math.max(1, Math.round((nowMs - safeStartMs) / 1000));

  return {
    finalBill: Number(finalBill.toFixed(2)),
    budget,
    remainingBudget: Number((budget - finalBill).toFixed(2)),
    totalMrpValue: Number(totalMrpValue.toFixed(2)),
    totalDiscountSavings: Number(totalDiscountSavings.toFixed(2)),
    totalPacks,
    completionTimeSec,
    isMissionComplete,
    isWithinBudget,
    isValid,
    status: isValid ? 'Valid' : !isMissionComplete ? 'Incomplete' : 'Over Budget',
    invalidReasons,
    missingCategories,
    extraCategories,
    totalPoints,
    scoreBreakdown: {
      scoringRulesApplied: scoring,
      baseCategoryPoints,
      onBudgetBonus,
      extraCategoryPenalty,
      ratingCounts,
      byCategory: categoryBreakdown,
    },
    ratingCounts,
    items: evaluatedItems,
  };
}

/**
 * Points-based ranking rule:
 *   1. Valid completed submissions always rank before non-qualifying entries.
 *   2. Highest totalPoints first.
 *   3. Shortest validated completionTimeSec first (tie-breaker).
 */
export function rankSubmissionsByPoints(submissions) {
  return [...submissions]
    .sort((a, b) => {
      if (Boolean(a.isValid) !== Boolean(b.isValid)) {
        return a.isValid ? -1 : 1;
      }
      const ptsDiff = Number(b.totalPoints || 0) - Number(a.totalPoints || 0);
      if (ptsDiff !== 0) return ptsDiff;
      return Number(a.completionTimeSec || 0) - Number(b.completionTimeSec || 0);
    })
    .map((entry, idx) => ({
      ...entry,
      rank: entry.isValid ? idx + 1 : null,
    }));
}

/**
 * Public leaderboard projection: strictly NO email, roll number, bill, or cart details.
 */
export function toPublicLeaderboardEntry(submission) {
  return {
    displayName: String(submission.displayName || 'Participant').slice(0, 100),
    totalPoints: Number(submission.totalPoints || 0),
    completionTimeSec: Number(submission.completionTimeSec || 0),
    submittedAt: submission.submittedAt || null,
  };
}

export function buildPublicTopFive(submissions) {
  return rankSubmissionsByPoints(submissions.filter((s) => s.isValid))
    .slice(0, 5)
    .map((entry) => ({
      rank: entry.rank,
      ...toPublicLeaderboardEntry(entry),
    }));
}

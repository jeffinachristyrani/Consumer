/**
 * SMART CART — Complete Admin Excel Export (SheetJS / xlsx)
 *
 * Exports the entire competition dataset into 6 structured sheets:
 *   1. Complete Leaderboard (highest points -> shortest completion time)
 *   2. All Participants
 *   3. Valid Submissions
 *   4. All Submissions
 *   5. Shopping Cart Details (per selected product, MRP, discount, offer, price)
 *   6. Score Breakdowns (per category / rating rule applied)
 */

import * as XLSX from 'xlsx';

function formatSeconds(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function addSheet(wb, rows, sheetName, emptyNote) {
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: emptyNote }]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
}

export function exportAdminReportToExcel({
  leaderboard = [],
  participants = [],
  submissions = [],
}) {
  const wb = XLSX.utils.book_new();

  // 1. Complete Leaderboard
  addSheet(
    wb,
    leaderboard.map((row) => ({
      Rank: row.rank ?? 'Unranked',
      'Full Name': row.fullName || row.displayName || '',
      'Roll Number': row.rollNumber || '',
      'College Email': row.email || '',
      'Total Points': row.totalPoints ?? 0,
      'Completion Time': formatSeconds(row.completionTimeSec),
      'Completion Time (sec)': row.completionTimeSec ?? 0,
      'Final Bill (₹)': row.finalBill ?? '',
      'Validation Status': row.status || (row.isValid ? 'Valid' : 'Invalid'),
      'Submitted At': row.submittedAt || '',
    })),
    'Complete Leaderboard',
    'No submissions yet'
  );

  // 2. All Registered Participants
  addSheet(
    wb,
    participants.map((p) => ({
      'Full Name': p.fullName || p.displayName || '',
      'Roll Number': p.rollNumber || '',
      'College Email': p.email || '',
      'Verification Status': p.verificationStatus || (p.emailVerified ? 'Verified' : 'Pending'),
      'Participation Status': p.participationStatus || (p.hasSubmitted ? 'Submitted' : 'Registered'),
      'Submission Status': p.hasSubmitted ? 'Submitted' : 'Pending',
      'Registered At': p.registeredAt || '',
      'Last Active': p.lastLoginAt || '',
    })),
    'All Participants',
    'No registered participants yet'
  );

  // Helper mapper for submission rows
  const mapSubmission = (s) => ({
    'Submission ID': s.submissionId || s.uid || '',
    'Full Name': s.fullName || s.displayName || '',
    'Roll Number': s.rollNumber || '',
    'College Email': s.email || '',
    'Validation Status': s.status || (s.isValid ? 'Valid' : 'Invalid'),
    'Qualifies (Valid)': s.isValid ? 'Yes' : 'No',
    'Mission Complete': s.isMissionComplete ? 'Yes' : 'No',
    'Total Points': s.totalPoints ?? 0,
    'Final Bill (₹)': s.finalBill ?? '',
    'Budget (₹)': s.budget ?? '',
    'Remaining Budget (₹)': s.remainingBudget ?? '',
    'Total MRP Value (₹)': s.totalMrpValue ?? '',
    'Discount Savings (₹)': s.totalDiscountSavings ?? '',
    'Total Packs': s.totalPacks ?? '',
    'Completion Time': formatSeconds(s.completionTimeSec),
    'Completion Time (sec)': s.completionTimeSec ?? 0,
    'Green Count': s.ratingCounts?.Green ?? 0,
    'Blue Count': s.ratingCounts?.Blue ?? 0,
    'Lavender Count': s.ratingCounts?.Lavender ?? 0,
    'Yellow Count': s.ratingCounts?.Yellow ?? 0,
    'Red Count': s.ratingCounts?.Red ?? 0,
    'Invalid Reasons': Array.isArray(s.invalidReasons) ? s.invalidReasons.join('; ') : '',
    'Submitted At': s.submittedAt || '',
  });

  // 3. Valid Submissions
  addSheet(
    wb,
    submissions.filter((s) => s.isValid).map(mapSubmission),
    'Valid Submissions',
    'No valid submissions yet'
  );

  // 4. All Submissions
  addSheet(wb, submissions.map(mapSubmission), 'All Submissions', 'No submissions yet');

  // 5. Shopping Cart Details (per selected product)
  const cartRows = [];
  for (const s of submissions) {
    for (const item of s.items || []) {
      cartRows.push({
        'Full Name': s.fullName || s.displayName || '',
        'Roll Number': s.rollNumber || '',
        'College Email': s.email || '',
        Category: item.categoryLabel || item.categoryKey || '',
        Brand: item.brand || '',
        'Product Name': item.productName || '',
        'Pack Size': `${item.packSize} ${item.unit}`,
        'Offer Shown': item.offerText || 'No offer',
        'Total Packs': item.linePacks ?? '',
        'MRP per Pack (₹)': item.mrpPerPack ?? 'Not printed',
        'Selling Price per Pack (₹)': item.sellingPricePerPack ?? '',
        'Line Total (₹)': item.lineTotal ?? '',
        'Discount vs MRP (₹)': item.lineDiscountAmount ?? 'N/A',
        Rating: item.rating || '',
        Points: item.points ?? '',
        'Alert Type': item.alertType || '',
        'Rating Reason': item.reason || '',
      });
    }
  }
  addSheet(wb, cartRows, 'Shopping Cart Details', 'No cart items yet');

  // 6. Score Breakdowns
  const breakdownRows = [];
  for (const s of submissions) {
    const byCat = s.scoreBreakdown?.byCategory || [];
    if (byCat.length === 0) {
      breakdownRows.push({
        'Full Name': s.fullName || s.displayName || '',
        'Roll Number': s.rollNumber || '',
        'Total Points': s.totalPoints ?? 0,
        Category: '—',
        'Selected Brand': '—',
        Rating: '—',
        Points: 0,
        Status: s.status || '',
      });
      continue;
    }
    for (const cat of byCat) {
      breakdownRows.push({
        'Full Name': s.fullName || s.displayName || '',
        'Roll Number': s.rollNumber || '',
        'Total Points': s.totalPoints ?? 0,
        Category: cat.categoryKey,
        'Selected Brand': cat.selectedBrand || 'Missing',
        Rating: cat.rating || '—',
        Points: cat.points ?? 0,
        Status: cat.status || '',
      });
    }
  }
  addSheet(wb, breakdownRows, 'Score Breakdowns', 'No score breakdowns yet');

  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `smart-cart-complete-report-${timestamp}.xlsx`);
}

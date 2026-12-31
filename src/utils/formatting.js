/**
 * Formatting helpers for Indian Rupee currency, game dates, and quantities.
 */

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimal = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount, { decimals = false } = {}) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '—';
  }
  const num = Number(amount);
  return decimals || !Number.isInteger(num) ? inrDecimal.format(num) : inrWhole.format(num);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO date string ("2027-01-15") cleanly as "15 Jan 2027"
 * without timezone drift across browsers.
 */
export function formatDisplayDate(isoDate) {
  if (!isoDate) return 'Not applicable';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const [, year, month, day] = match;
  const monthLabel = MONTHS[Number(month) - 1] ?? month;
  return `${Number(day)} ${monthLabel} ${year}`;
}

export function formatPackSize(packSize, unit) {
  if (unit === 'pcs') {
    return `${packSize} ${packSize === 1 ? 'piece' : 'pcs'}`;
  }
  if (packSize >= 1000 && unit === 'g') {
    return `${packSize / 1000} kg (${packSize} g)`;
  }
  if (packSize >= 1000 && unit === 'ml') {
    return `${packSize / 1000} L (${packSize} ml)`;
  }
  return `${packSize} ${unit}`;
}

export function formatCompactPack(packSize, unit) {
  if (unit === 'pcs') return `${packSize} pcs`;
  if (packSize === 1000 && unit === 'g') return '1 kg';
  if (packSize === 1000 && unit === 'ml') return '1 L';
  return `${packSize} ${unit}`;
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds || 0)));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${String(mins % 60).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

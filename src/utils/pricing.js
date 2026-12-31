/**
 * Basket & offer pricing helpers.
 * Respects Excel's Implementation Notes!B8:
 *   "Charge 'Total paid for offer' when the offer requires more than one pack."
 */

export function getPacksPerSelection(product) {
  return product?.packsInOffer > 1 ? product.packsInOffer : 1;
}

export function getSelectionPrice(product) {
  // Single offer bundle price (e.g., 2 packs for "buy 2" offers)
  return Number(product.totalPaidForOffer ?? product.sellingPricePerPack * getPacksPerSelection(product));
}

export function getLineTotal(product, bundleQty) {
  return getSelectionPrice(product) * bundleQty;
}

export function getLinePackCount(product, bundleQty) {
  return getPacksPerSelection(product) * bundleQty;
}

export function getPrintedDiscountPercent(product) {
  if (product.mrpPerPack === null || product.mrpPerPack === undefined) {
    return null;
  }
  // Never display a misleading "0% off" label if sellingPrice > MRP.
  // Players must spot Above-MRP violations by comparing MRP vs Selling Price.
  if (product.sellingPricePerPack > product.mrpPerPack) {
    return null;
  }
  const pct = ((product.mrpPerPack - product.sellingPricePerPack) / product.mrpPerPack) * 100;
  return pct > 0 ? Math.round(pct) : 0;
}

export function calculateBasketSummary(items, budget, requiredCategories = []) {
  let subtotal = 0;
  let totalPacks = 0;
  let totalSelections = 0;
  const coveredCategories = new Set();

  for (const item of items) {
    subtotal += getLineTotal(item.product, item.bundleQty);
    totalPacks += getLinePackCount(item.product, item.bundleQty);
    totalSelections += item.bundleQty;
    coveredCategories.add(item.product.categoryKey);
  }

  const remainingBudget = budget - subtotal;
  const isOverBudget = remainingBudget < 0;
  const requiredCovered = requiredCategories.filter((key) => coveredCategories.has(key));
  const missingCategories = requiredCategories.filter((key) => !coveredCategories.has(key));
  const distractorCount = Array.from(coveredCategories).filter(
    (key) => !requiredCategories.includes(key)
  ).length;

  return {
    subtotal,
    totalPacks,
    totalSelections,
    uniqueProducts: items.length,
    remainingBudget,
    budgetUsedPct: Math.min(100, budget > 0 ? Math.round((subtotal / budget) * 100) : 0),
    isOverBudget,
    requiredCovered,
    missingCategories,
    coveredCategories,
    distractorCount,
    isMissionComplete: requiredCategories.length > 0 && missingCategories.length === 0,
  };
}

import { useEffect, useMemo, useState } from 'react';
import config from '../data/config.default.json';
import products from '../data/products.public.json';
import { calculateBasketSummary } from '../utils/pricing';
import { BasketContext } from './useBasket';

const STORAGE_KEY = 'smart_cart_basket_v1';
const TIMER_KEY = 'smart_cart_started_at_v1';

const productsBySku = new Map(products.map((p) => [p.sku, p]));

function hydrateItems(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((entry) => {
      const product = productsBySku.get(entry?.sku);
      const qty = Number(entry?.bundleQty);
      if (!product || !Number.isInteger(qty) || qty <= 0) return null;
      return { product, bundleQty: qty };
    })
    .filter(Boolean);
}

function loadInitialItems() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? hydrateItems(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function loadInitialStartedAt() {
  try {
    const raw = Number(sessionStorage.getItem(TIMER_KEY));
    if (Number.isFinite(raw) && raw > 0) return raw;
  } catch {
    // Ignore storage issues
  }
  return null;
}

export function BasketProvider({ children, mission = config.defaultMission }) {
  const [items, setItems] = useState(loadInitialItems);
  const [startedAt, setStartedAt] = useState(loadInitialStartedAt);
  const [lastAddedToast, setLastAddedToast] = useState(null);

  useEffect(() => {
    try {
      const compact = items.map((i) => ({ sku: i.product.sku, bundleQty: i.bundleQty }));
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota issues
    }
  }, [items]);

  useEffect(() => {
    try {
      if (startedAt) sessionStorage.setItem(TIMER_KEY, String(startedAt));
      else sessionStorage.removeItem(TIMER_KEY);
    } catch {
      // Ignore storage issues
    }
  }, [startedAt]);

  useEffect(() => {
    if (!lastAddedToast) return undefined;
    const timer = window.setTimeout(() => setLastAddedToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [lastAddedToast]);

  const ensureSessionStarted = () => {
    setStartedAt((prev) => prev || Date.now());
  };

  const getElapsedSeconds = () => {
    if (!startedAt) return 0;
    return Math.max(1, Math.round((Date.now() - startedAt) / 1000));
  };

  const addItem = (product, bundleQty = 1) => {
    const qtyToAdd = Math.max(1, Math.floor(bundleQty));
    setStartedAt((prev) => prev || Date.now());
    setItems((prev) => {
      const existing = prev.find((i) => i.product.sku === product.sku);
      if (existing) {
        return prev.map((i) =>
          i.product.sku === product.sku
            ? { ...i, bundleQty: i.bundleQty + qtyToAdd }
            : i
        );
      }
      return [...prev, { product, bundleQty: qtyToAdd }];
    });
    setLastAddedToast({
      id: Date.now(),
      text: `Added ${product.brand} to your basket`,
      packs: product.packsInOffer * qtyToAdd,
    });
  };

  const updateQuantity = (sku, nextBundleQty) => {
    if (nextBundleQty <= 0) {
      setItems((prev) => prev.filter((i) => i.product.sku !== sku));
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.product.sku === sku ? { ...i, bundleQty: Math.floor(nextBundleQty) } : i
      )
    );
  };

  const removeItem = (sku) => {
    setItems((prev) => prev.filter((i) => i.product.sku !== sku));
  };

  const clearBasket = () => {
    setItems([]);
  };

  const resetRun = () => {
    setItems([]);
    setStartedAt(null);
  };

  const summary = useMemo(
    () => calculateBasketSummary(items, mission.budget, mission.requiredCategories),
    [items, mission.budget, mission.requiredCategories]
  );

  const getProductQty = (sku) => {
    const match = items.find((i) => i.product.sku === sku);
    return match ? match.bundleQty : 0;
  };

  const value = {
    items,
    mission,
    summary,
    startedAt,
    ensureSessionStarted,
    getElapsedSeconds,
    lastAddedToast,
    dismissToast: () => setLastAddedToast(null),
    addItem,
    updateQuantity,
    removeItem,
    clearBasket,
    resetRun,
    getProductQty,
  };

  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import config from '../data/config.default.json';
import products from '../data/products.public.json';
import { apiSaveGameProgress, fetchMyProgress } from '../services/submissionService';
import { calculateBasketSummary } from '../utils/pricing';
import { useAuth } from './authStore';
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
  const { user, profile, existingSubmission, isFirebaseConfigured } = useAuth();
  const [items, setItems] = useState(loadInitialItems);
  const [startedAt, setStartedAt] = useState(loadInitialStartedAt);
  const [lastAddedToast, setLastAddedToast] = useState(null);
  const [syncStatus, setSyncStatus] = useState('local'); // 'local' | 'saving' | 'saved' | 'offline'
  const hydratedUidRef = useRef(null);
  const saveTimerRef = useRef(null);

  // Local fast recovery backup (never treated as permanent competition record)
  useEffect(() => {
    try {
      const compact = items.map((i) => ({ sku: i.product.sku, bundleQty: i.bundleQty }));
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore privacy mode issues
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

  // Recover server-persisted progress when participant signs in / refreshes
  useEffect(() => {
    if (!user || !isFirebaseConfigured || hydratedUidRef.current === user.uid) return;
    if (profile?.hasSubmitted || existingSubmission) {
      hydratedUidRef.current = user.uid;
      return;
    }

    let active = true;
    fetchMyProgress(user.uid)
      .then((serverProgress) => {
        if (!active) return;
        hydratedUidRef.current = user.uid;
        if (serverProgress?.serverStartedAtMs) {
          setStartedAt(serverProgress.serverStartedAtMs);
        }
        if (serverProgress?.items?.length > 0) {
          const restored = hydrateItems(serverProgress.items);
          setItems((curr) => (curr.length > 0 ? curr : restored));
          setSyncStatus('saved');
        }
      })
      .catch(() => {
        hydratedUidRef.current = user.uid;
      });

    return () => {
      active = false;
    };
  }, [user, profile?.hasSubmitted, existingSubmission, isFirebaseConfigured]);

  // Debounced auto-save to Firestore via Cloud Function (server owns startedAt!)
  useEffect(() => {
    if (!user || !isFirebaseConfigured || profile?.hasSubmitted || existingSubmission) {
      return undefined;
    }
    if (items.length === 0 && !startedAt) return undefined;

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      setSyncStatus('saving');
      apiSaveGameProgress(items)
        .then(() => setSyncStatus('saved'))
        .catch(() => setSyncStatus('offline'));
    }, 850);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [items, startedAt, user, isFirebaseConfigured, profile?.hasSubmitted, existingSubmission]);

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
    return Math.max(0, Math.round((Date.now() - startedAt) / 1000));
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
    syncStatus,
    ensureSessionStarted,
    getElapsedSeconds,
    lastAddedToast,
    dismissToast: () => setLastAddedToast(null),
    addItem,
    updateQuantity,
    removeItem,
    clearBasket,
    getProductQty,
  };

  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}

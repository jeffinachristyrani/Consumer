import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authStore';
import { useBasket } from '../../context/useBasket';
import { apiSaveGameProgress, submitOfficialCart } from '../../services/submissionService';
import { formatCompactPack, formatDuration, formatINR } from '../../utils/formatting';
import { getLinePackCount, getLineTotal, getPacksPerSelection } from '../../utils/pricing';
import { getProductImage } from '../../utils/productAssets';
import { BasketIcon, CheckIcon, CloseIcon, MinusIcon, PlusIcon, ShieldIcon, TrashIcon } from '../common/Icons';

export function BasketDrawer({ isOpen, onClose, categoriesByKey }) {
  const {
    items,
    mission,
    summary,
    syncStatus,
    updateQuantity,
    removeItem,
    clearBasket,
  } = useBasket();
  const {
    user,
    profile,
    existingSubmission,
    openLoginModal,
    refreshSubmissionStatus,
    isFirebaseConfigured,
    allowedDomain,
  } = useAuth();

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (showSubmitModal) setShowSubmitModal(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, showSubmitModal]);

  if (!isOpen) return null;

  const alreadySubmitted = Boolean(existingSubmission || receipt);
  const activeReceipt = receipt || existingSubmission;

  const handleSubmitClick = () => {
    setSubmitError('');

    if (alreadySubmitted) {
      setShowSubmitModal(true);
      return;
    }

    // Require completed mission before allowing submission
    if (!summary.isMissionComplete) {
      setSubmitError(
        `Complete all ${mission.requiredCategories.length} required mission items before submitting (${summary.missingCategories.length} still missing).`
      );
      return;
    }

    // Require verified participant account (preserve basket while authenticating!)
    if (!user) {
      openLoginModal({
        mode: 'register',
        reason: `Register or sign in with your verified ${allowedDomain} email to submit your completed mission. Your basket is preserved.`,
        onSuccess: () => {
          setShowSubmitModal(true);
        },
      });
      return;
    }

    setShowSubmitModal(true);
  };

  const handleConfirmOfficialSubmit = async () => {
    setSubmitError('');
    if (!user) {
      openLoginModal({ mode: 'register', reason: 'Please verify your college email to submit.' });
      return;
    }
    if (!isFirebaseConfigured) {
      setSubmitError(
        'Firebase backend is not configured yet. Deploy Firestore rules, Cloud Functions, and SMTP secrets to record official submissions.'
      );
      return;
    }
    if (!summary.isMissionComplete) {
      setSubmitError('Please add all required mission items before submitting.');
      return;
    }
    if (alreadySubmitted) {
      setSubmitError('An official submission has already been recorded for this participant.');
      return;
    }

    setSubmitting(true);
    try {
      // Flush latest basket state before locking official submission
      await apiSaveGameProgress(items).catch(() => {});
      // Server recalculates prices, offers, points, validity & completion time!
      const result = await submitOfficialCart({ items });
      setReceipt(result);
      await refreshSubmissionStatus(result);
    } catch (err) {
      const code = err?.code || '';
      if (code.includes('already-exists')) {
        setSubmitError('An official submission has already been recorded for this email/roll number.');
        await refreshSubmissionStatus();
      } else {
        setSubmitError(err?.message || 'Submission failed. Please retry — duplicate submissions are blocked safely.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="basket-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping basket"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="basket-drawer__head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BasketIcon size={24} />
            <div>
              <h2 style={{ fontSize: '1.3rem' }}>Your Basket</h2>
              <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-500)' }}>
                {summary.totalPacks} pack{summary.totalPacks === 1 ? '' : 's'} •{' '}
                {summary.requiredCovered.length}/{mission.requiredCategories.length} mission items
                {user && syncStatus === 'saved' ? ' • Progress saved' : ''}
                {user && syncStatus === 'saving' ? ' • Saving…' : ''}
                {user && syncStatus === 'offline' ? ' • Offline backup' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="sc-btn sc-btn--sm sc-btn--ghost"
            onClick={onClose}
            aria-label="Close basket"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="basket-drawer__body">
          {alreadySubmitted && activeReceipt && (
            <div className="checkout-notice checkout-notice--ok">
              <strong>Official submission recorded.</strong> Points:{' '}
              <strong>{activeReceipt.totalPoints ?? '—'}</strong> • Time:{' '}
              {formatDuration(activeReceipt.completionTimeSec)} ({activeReceipt.status}).
            </div>
          )}

          {items.length === 0 ? (
            <div className="empty-state" style={{ marginTop: 20 }}>
              <BasketIcon size={40} />
              <h3 style={{ marginTop: 10 }}>Your basket is empty</h3>
              <p style={{ marginTop: 6, fontSize: '0.92rem' }}>
                Click any product on the wooden shelves to inspect its price, MRP, and dates, then add it here.
              </p>
            </div>
          ) : (
            items.map(({ product, bundleQty }) => {
              const packsPerSel = getPacksPerSelection(product);
              const linePacks = getLinePackCount(product, bundleQty);
              const lineTotal = getLineTotal(product, bundleQty);

              return (
                <div className="basket-item" key={product.sku}>
                  <img
                    src={getProductImage(product.imageFile)}
                    alt={product.brand}
                    className="basket-item__img"
                  />
                  <div>
                    <div className="basket-item__top">
                      <div>
                        <div className="basket-item__brand">{product.brand}</div>
                        <div className="basket-item__meta">
                          {product.categoryLabel} • {formatCompactPack(product.packSize, product.unit)}
                          {packsPerSel > 1 ? ` • Offer (${packsPerSel} packs/unit)` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="sc-btn sc-btn--sm sc-btn--ghost"
                        style={{ padding: 5, border: 'none' }}
                        onClick={() => removeItem(product.sku)}
                        disabled={alreadySubmitted}
                        aria-label={`Remove ${product.brand}`}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>

                    <div className="basket-item__controls">
                      <div className="qty-stepper">
                        <button
                          type="button"
                          className="qty-stepper__btn"
                          style={{ width: 26, height: 26 }}
                          disabled={alreadySubmitted}
                          onClick={() => updateQuantity(product.sku, bundleQty - 1)}
                          aria-label={`Decrease quantity of ${product.brand}`}
                        >
                          <MinusIcon size={12} />
                        </button>
                        <span className="qty-stepper__val" style={{ fontSize: '0.88rem' }}>
                          {linePacks}
                        </span>
                        <button
                          type="button"
                          className="qty-stepper__btn"
                          style={{ width: 26, height: 26 }}
                          disabled={alreadySubmitted}
                          onClick={() => updateQuantity(product.sku, bundleQty + 1)}
                          aria-label={`Increase quantity of ${product.brand}`}
                        >
                          <PlusIcon size={12} />
                        </button>
                      </div>
                      <span className="basket-item__price">{formatINR(lineTotal)}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="basket-drawer__foot">
          <div className="bill-row">
            <span>Mission Budget</span>
            <span>{formatINR(mission.budget)}</span>
          </div>
          <div className="bill-row">
            <span>Estimated Bill</span>
            <span>{formatINR(summary.subtotal)}</span>
          </div>
          <div className={`bill-row bill-row--total ${summary.isOverBudget ? 'bill-row--over' : ''}`}>
            <span>{summary.isOverBudget ? 'Over Budget By' : 'Remaining Budget'}</span>
            <span>{formatINR(Math.abs(summary.remainingBudget))}</span>
          </div>

          <div className="budget-bar">
            <div
              className={`budget-bar__fill ${
                summary.isOverBudget
                  ? 'budget-bar__fill--over'
                  : summary.budgetUsedPct > 85
                  ? 'budget-bar__fill--warn'
                  : ''
              }`}
              style={{ width: `${summary.budgetUsedPct}%` }}
            />
          </div>

          {summary.isOverBudget && (
            <div className="checkout-notice checkout-notice--warn">
              Over the {formatINR(mission.budget)} budget — compare unit prices or remove extra packs to qualify for the leaderboard.
            </div>
          )}

          {!summary.isOverBudget && summary.missingCategories.length > 0 && items.length > 0 && (
            <div className="checkout-notice checkout-notice--info">
              Still needed ({summary.missingCategories.length}):{' '}
              {summary.missingCategories
                .slice(0, 4)
                .map((k) => categoriesByKey.get(k)?.categoryLabel ?? k)
                .join(', ')}
              {summary.missingCategories.length > 4 ? '…' : ''}
            </div>
          )}

          {!summary.isOverBudget && summary.isMissionComplete && !alreadySubmitted && (
            <div className="checkout-notice checkout-notice--ok" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckIcon size={15} />
              All {mission.requiredCategories.length} mission items ready for official submission!
            </div>
          )}

          {submitError && !showSubmitModal && (
            <div className="checkout-notice checkout-notice--warn">{submitError}</div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="sc-btn sc-btn--ghost"
              disabled={items.length === 0 || alreadySubmitted}
              onClick={clearBasket}
            >
              Clear
            </button>
            <button
              type="button"
              className="sc-btn sc-btn--primary"
              style={{ flex: 1 }}
              disabled={items.length === 0 && !alreadySubmitted}
              onClick={handleSubmitClick}
            >
              <ShieldIcon size={16} />
              {alreadySubmitted
                ? 'View Confirmation'
                : !summary.isMissionComplete
                ? `Complete Mission (${summary.requiredCovered.length}/${mission.requiredCategories.length})`
                : user
                ? 'Submit Official Cart'
                : 'Verify & Submit'}
            </button>
          </div>
        </div>
      </aside>

      {showSubmitModal && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 98 }}
          onClick={(e) => {
            e.stopPropagation();
            setShowSubmitModal(false);
          }}
        >
          <div className="inspect-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="inspect-modal__close"
              onClick={() => setShowSubmitModal(false)}
              aria-label="Close submission dialog"
            >
              <CloseIcon size={18} />
            </button>

            {alreadySubmitted && activeReceipt ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 36 }}>
                  <span className="rules-check" style={{ width: 34, height: 34 }}>
                    <CheckIcon size={18} />
                  </span>
                  <h2 style={{ fontSize: '1.5rem' }}>Submission Confirmed</h2>
                </div>
                <p style={{ marginTop: 8, color: 'var(--ink-700)', fontSize: '0.95rem' }}>
                  Your shopping mission has been validated on the server and recorded once for{' '}
                  <strong>{activeReceipt.email}</strong>.
                </p>

                <div className="inspect-grid" style={{ marginTop: 16 }}>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Participant</div>
                    <div className="inspect-field__value">{activeReceipt.fullName}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Roll Number</div>
                    <div className="inspect-field__value">{activeReceipt.rollNumber || '—'}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Points Earned</div>
                    <div className="inspect-field__value" style={{ fontSize: '1.25rem', color: 'var(--sage-800)' }}>
                      {activeReceipt.totalPoints}
                    </div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Validated Time</div>
                    <div className="inspect-field__value">{formatDuration(activeReceipt.completionTimeSec)}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Final Bill</div>
                    <div className="inspect-field__value">{formatINR(activeReceipt.finalBill)}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Status</div>
                    <div className="inspect-field__value">{activeReceipt.status}</div>
                  </div>
                </div>

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                  <Link to="/leaderboard" className="sc-btn sc-btn--butter" onClick={() => onClose()}>
                    View Top-5 Leaderboard
                  </Link>
                  <button
                    type="button"
                    className="sc-btn sc-btn--primary"
                    onClick={() => setShowSubmitModal(false)}
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 style={{ fontSize: '1.5rem', paddingRight: 36 }}>Confirm Official Submission</h2>
                <p style={{ marginTop: 6, color: 'var(--ink-700)', fontSize: '0.94rem' }}>
                  Submitting as <strong>{profile?.fullName || user?.displayName}</strong>{' '}
                  {profile?.rollNumber ? `(${profile.rollNumber})` : ''} — {user?.email}.
                </p>

                <div className="checkout-notice checkout-notice--info" style={{ marginTop: 12 }}>
                  Final points, prices, offers, budget check, and completion time are computed authoritatively on the server. Each participant may submit <strong>once</strong>.
                </div>

                <div className="inspect-grid" style={{ marginTop: 14 }}>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Estimated Bill</div>
                    <div className="inspect-field__value">{formatINR(summary.subtotal)}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Budget Cap</div>
                    <div className="inspect-field__value">{formatINR(mission.budget)}</div>
                  </div>
                  <div className="inspect-field" style={{ gridColumn: '1 / -1' }}>
                    <div className="inspect-field__label">Mission Checklist</div>
                    <div className="inspect-field__value">
                      {summary.requiredCovered.length} / {mission.requiredCategories.length} categories covered
                    </div>
                  </div>
                </div>

                {summary.isOverBudget && (
                  <div className="checkout-notice checkout-notice--warn" style={{ marginTop: 12 }}>
                    Warning: this basket exceeds the budget. You can still submit, but over-budget entries will not qualify for the leaderboard.
                  </div>
                )}

                {submitError && (
                  <div className="checkout-notice checkout-notice--warn" style={{ marginTop: 12 }}>
                    {submitError}
                  </div>
                )}

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="sc-btn sc-btn--ghost"
                    onClick={() => setShowSubmitModal(false)}
                  >
                    Back to Basket
                  </button>
                  <button
                    type="button"
                    className="sc-btn sc-btn--primary"
                    disabled={submitting}
                    onClick={handleConfirmOfficialSubmit}
                  >
                    {submitting ? 'Validating on server…' : 'Confirm & Submit'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

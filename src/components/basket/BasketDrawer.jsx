import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authStore';
import { useBasket } from '../../context/useBasket';
import { apiSubmitFirstScore } from '../../services/submissionService';
import { formatCompactPack, formatDuration, formatINR } from '../../utils/formatting';
import { getLinePackCount, getLineTotal, getPacksPerSelection } from '../../utils/pricing';
import { getProductImage } from '../../utils/productAssets';
import { BasketIcon, CheckIcon, CloseIcon, MinusIcon, PlusIcon, ShieldIcon, TrashIcon } from '../common/Icons';

export function BasketDrawer({ isOpen, onClose, categoriesByKey }) {
  const {
    items,
    mission,
    summary,
    updateQuantity,
    removeItem,
    clearBasket,
    resetRun,
    getElapsedSeconds,
  } = useBasket();
  const {
    player,
    openLoginModal,
    updatePlayerRecord,
    isSupabaseConfigured,
    allowedDomain,
  } = useAuth();

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resultPayload, setResultPayload] = useState(null);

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

  const hasSavedFirstScore = Boolean(player?.has_submitted);

  const handleSubmitClick = () => {
    setSubmitError('');
    setResultPayload(null);

    if (!summary.isMissionComplete) {
      setSubmitError(
        `Complete all ${mission.requiredCategories.length} required mission items before submitting (${summary.missingCategories.length} still missing).`
      );
      return;
    }

    if (!player) {
      openLoginModal({
        reason: `Enter your name, roll number, and ${allowedDomain} email to save your score. Your basket and timer are preserved!`,
        onSuccess: () => {
          setShowSubmitModal(true);
        },
      });
      return;
    }

    setShowSubmitModal(true);
  };

  const handleConfirmSubmit = async () => {
    setSubmitError('');
    if (!player) {
      openLoginModal({ reason: 'Enter your participant details to submit.' });
      return;
    }
    if (!isSupabaseConfigured) {
      setSubmitError(
        'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your .env file.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiSubmitFirstScore({
        name: player.name,
        rollNo: player.roll_no,
        email: player.email,
        items,
        completionTimeSec: getElapsedSeconds(),
      });
      setResultPayload(res);
      if (res?.saved_record) {
        updatePlayerRecord(res.saved_record);
      }
    } catch (err) {
      setSubmitError(err?.message || 'Could not submit score. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlayAgain = () => {
    resetRun();
    setResultPayload(null);
    setShowSubmitModal(false);
    onClose();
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
          {hasSavedFirstScore && (
            <div className="checkout-notice checkout-notice--info">
              First score locked: <strong>{player.score} pts</strong> in{' '}
              <strong>{formatDuration(player.completion_time_sec)}</strong>. You can keep playing for practice anytime!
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

          {!summary.isOverBudget && summary.isMissionComplete && (
            <div className="checkout-notice checkout-notice--ok" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckIcon size={15} />
              All {mission.requiredCategories.length} mission items ready!
            </div>
          )}

          {submitError && !showSubmitModal && (
            <div className="checkout-notice checkout-notice--warn">{submitError}</div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="sc-btn sc-btn--ghost"
              disabled={items.length === 0}
              onClick={clearBasket}
            >
              Clear
            </button>
            <button
              type="button"
              className="sc-btn sc-btn--primary"
              style={{ flex: 1 }}
              disabled={items.length === 0}
              onClick={handleSubmitClick}
            >
              <ShieldIcon size={16} />
              {!summary.isMissionComplete
                ? `Complete Mission (${summary.requiredCovered.length}/${mission.requiredCategories.length})`
                : hasSavedFirstScore
                ? 'Score Practice Run'
                : player
                ? 'Submit First Score'
                : 'Enter Details & Submit'}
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
          <div className="inspect-modal" style={{ maxWidth: 530 }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="inspect-modal__close"
              onClick={() => setShowSubmitModal(false)}
              aria-label="Close submission dialog"
            >
              <CloseIcon size={18} />
            </button>

            {resultPayload ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 36 }}>
                  <span className="rules-check" style={{ width: 34, height: 34 }}>
                    <CheckIcon size={18} />
                  </span>
                  <h2 style={{ fontSize: '1.5rem' }}>
                    {resultPayload.saved_as_first_score
                      ? 'First Score Recorded!'
                      : 'Practice Run Scored'}
                  </h2>
                </div>

                <div className={`checkout-notice ${resultPayload.saved_as_first_score ? 'checkout-notice--ok' : 'checkout-notice--info'}`} style={{ marginTop: 12 }}>
                  {resultPayload.message}
                </div>

                {resultPayload.practice_run && (
                  <div style={{ marginTop: 12 }}>
                    <div className="inspect-field__label" style={{ marginBottom: 6 }}>This Practice Run</div>
                    <div className="inspect-grid" style={{ marginTop: 0 }}>
                      <div className="inspect-field">
                        <div className="inspect-field__label">Practice Score</div>
                        <div className="inspect-field__value">{resultPayload.practice_run.score} pts</div>
                      </div>
                      <div className="inspect-field">
                        <div className="inspect-field__label">Practice Time</div>
                        <div className="inspect-field__value">{formatDuration(resultPayload.practice_run.completion_time_sec)}</div>
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 14 }}>
                  <div className="inspect-field__label" style={{ marginBottom: 6 }}>
                    Official Saved First Score (Locked)
                  </div>
                  <div className="inspect-grid" style={{ marginTop: 0 }}>
                    <div className="inspect-field">
                      <div className="inspect-field__label">Player</div>
                      <div className="inspect-field__value">{resultPayload.saved_record?.name}</div>
                    </div>
                    <div className="inspect-field">
                      <div className="inspect-field__label">Roll Number</div>
                      <div className="inspect-field__value">{resultPayload.saved_record?.roll_no}</div>
                    </div>
                    <div className="inspect-field">
                      <div className="inspect-field__label">First Score</div>
                      <div className="inspect-field__value" style={{ fontSize: '1.25rem', color: 'var(--sage-800)' }}>
                        {resultPayload.saved_record?.score} pts
                      </div>
                    </div>
                    <div className="inspect-field">
                      <div className="inspect-field__label">Time</div>
                      <div className="inspect-field__value">
                        {formatDuration(resultPayload.saved_record?.completion_time_sec)}
                      </div>
                    </div>
                    <div className="inspect-field">
                      <div className="inspect-field__label">Final Bill</div>
                      <div className="inspect-field__value">
                        {formatINR(resultPayload.saved_record?.final_bill)}
                      </div>
                    </div>
                    <div className="inspect-field">
                      <div className="inspect-field__label">Status</div>
                      <div className="inspect-field__value">{resultPayload.saved_record?.status}</div>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="sc-btn sc-btn--butter" onClick={handlePlayAgain}>
                    Play Again (Practice)
                  </button>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Link to="/leaderboard" className="sc-btn" onClick={() => onClose()}>
                      Leaderboard
                    </Link>
                    <button type="button" className="sc-btn sc-btn--primary" onClick={() => setShowSubmitModal(false)}>
                      Done
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h2 style={{ fontSize: '1.5rem', paddingRight: 36 }}>
                  {hasSavedFirstScore ? 'Score Practice Run' : 'Confirm First Official Score'}
                </h2>
                <p style={{ marginTop: 6, color: 'var(--ink-700)', fontSize: '0.94rem' }}>
                  Player: <strong>{player?.name}</strong> ({player?.roll_no}) — {player?.email}
                </p>

                <div className="checkout-notice checkout-notice--info" style={{ marginTop: 12 }}>
                  {hasSavedFirstScore
                    ? 'Your first score is already locked in the database. Submitting now shows your practice score without changing your official record.'
                    : 'Only your first score is stored in the leaderboard table. You can still play again anytime afterwards for practice!'}
                </div>

                <div className="inspect-grid" style={{ marginTop: 14 }}>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Estimated Bill</div>
                    <div className="inspect-field__value">{formatINR(summary.subtotal)}</div>
                  </div>
                  <div className="inspect-field">
                    <div className="inspect-field__label">Elapsed Time</div>
                    <div className="inspect-field__value">{formatDuration(getElapsedSeconds())}</div>
                  </div>
                </div>

                {summary.isOverBudget && (
                  <div className="checkout-notice checkout-notice--warn" style={{ marginTop: 12 }}>
                    Warning: this basket exceeds the {formatINR(mission.budget)} budget, so it will be recorded as Over Budget.
                  </div>
                )}

                {submitError && (
                  <div className="checkout-notice checkout-notice--warn" style={{ marginTop: 12 }}>
                    {submitError}
                  </div>
                )}

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="sc-btn sc-btn--ghost" onClick={() => setShowSubmitModal(false)}>
                    Back to Basket
                  </button>
                  <button type="button" className="sc-btn sc-btn--primary" disabled={submitting} onClick={handleConfirmSubmit}>
                    {submitting ? 'Scoring…' : hasSavedFirstScore ? 'Score Practice' : 'Submit First Score'}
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

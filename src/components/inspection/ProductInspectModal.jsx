import { useEffect, useState } from 'react';
import { formatDisplayDate, formatINR, formatPackSize } from '../../utils/formatting';
import {
  getLinePackCount,
  getLineTotal,
  getPacksPerSelection,
  getPrintedDiscountPercent,
} from '../../utils/pricing';
import { getProductImage } from '../../utils/productAssets';
import { BasketIcon, CloseIcon, MinusIcon, PlusIcon, TagIcon } from '../common/Icons';

export function ProductInspectModal({ product, qtyInBasket, onClose, onAdd }) {
  const [bundleQty, setBundleQty] = useState(1);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!product) return null;

  const packsPerSelection = getPacksPerSelection(product);
  const printedDiscount = getPrintedDiscountPercent(product);
  const totalPacksToAdd = getLinePackCount(product, bundleQty);
  const totalCostToAdd = getLineTotal(product, bundleQty);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspect-modal-title"
      onClick={onClose}
    >
      <div className="inspect-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="inspect-modal__close"
          onClick={onClose}
          aria-label="Close product inspection"
        >
          <CloseIcon size={18} />
        </button>

        <div className="inspect-top">
          <div className="inspect-art-card">
            <img
              src={getProductImage(product.imageFile)}
              alt={`${product.brand} ${product.productName}`}
            />
            <div className="inspect-art-ledge" aria-hidden="true" />
          </div>

          <div>
            <div className="inspect-cat-row">
              <span className="sc-pill sc-pill--sage">{product.categoryLabel}</span>
              <span className="sc-pill">{formatPackSize(product.packSize, product.unit)}</span>
              {qtyInBasket > 0 && (
                <span className="sc-pill sc-pill--butter">
                  In basket: {qtyInBasket * packsPerSelection} pack(s)
                </span>
              )}
            </div>

            <h2 id="inspect-modal-title" className="inspect-brand">
              {product.brand}
            </h2>
            <p className="inspect-product-name">{product.productName}</p>

            <div className="inspect-price-box">
              <div className="inspect-price-main">
                <span className="inspect-selling">
                  {formatINR(product.sellingPricePerPack)}
                </span>
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink-500)' }}>
                  per pack
                </span>
                {product.mrpPerPack !== null ? (
                  <span className="inspect-mrp">
                    Printed MRP: <strong>{formatINR(product.mrpPerPack)}</strong>
                  </span>
                ) : (
                  <span className="inspect-mrp">
                    Printed MRP: <em>Not printed on pack</em>
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink-700)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <TagIcon size={14} />
                  Unit price: <strong>{formatINR(product.effectiveUnitPrice, { decimals: true })}</strong> {product.unitPriceBasis}
                </span>
                {printedDiscount !== null && printedDiscount > 0 && (
                  <span className="sc-pill sc-pill--butter" style={{ fontSize: '0.72rem', padding: '2px 8px' }}>
                    {printedDiscount}% off MRP
                  </span>
                )}
              </div>

              {product.hasOffer && (
                <div className="inspect-offer-banner">
                  Offer: {product.offerText}
                  {packsPerSelection > 1 && (
                    <div style={{ marginTop: 2, fontWeight: 700 }}>
                      Total paid for offer ({packsPerSelection} packs): {formatINR(product.totalPaidForOffer)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Neutral pack label & date details (no spoilers, no competition date shown) */}
        <div className="inspect-grid">
          <div className="inspect-field">
            <div className="inspect-field__label">Packed On</div>
            <div className="inspect-field__value">
              {formatDisplayDate(product.packedOn)}
            </div>
          </div>

          <div className="inspect-field">
            <div className="inspect-field__label">Best Before</div>
            <div className="inspect-field__value">
              {product.bestBeforeApplicable
                ? formatDisplayDate(product.bestBefore)
                : 'Not applicable'}
            </div>
          </div>

          <div className="inspect-field" style={{ gridColumn: '1 / -1' }}>
            <div className="inspect-field__label">Label Information Shown</div>
            <div className="inspect-field__value">{product.labelInfo}</div>
          </div>
        </div>

        {product.productHighlight && (
          <div className="inspect-highlight-box">
            Product note on pack: {product.productHighlight}
          </div>
        )}

        {product.packClaim && (
          <div className="inspect-claim-box">
            Claim printed on pack: &ldquo;{product.packClaim}&rdquo;
          </div>
        )}

        <div className="inspect-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="qty-stepper" aria-label="Select quantity">
              <button
                type="button"
                className="qty-stepper__btn"
                onClick={() => setBundleQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
              >
                <MinusIcon size={14} />
              </button>
              <span className="qty-stepper__val">{bundleQty}</span>
              <button
                type="button"
                className="qty-stepper__btn"
                onClick={() => setBundleQty((q) => q + 1)}
                aria-label="Increase quantity"
              >
                <PlusIcon size={14} />
              </button>
            </div>
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--ink-700)' }}>
              {packsPerSelection > 1
                ? `${bundleQty} offer(s) = ${totalPacksToAdd} packs`
                : `${totalPacksToAdd} pack${totalPacksToAdd > 1 ? 's' : ''}`}
            </span>
          </div>

          <button
            type="button"
            className="sc-btn sc-btn--primary"
            onClick={() => {
              onAdd(product, bundleQty);
              onClose();
            }}
          >
            <BasketIcon size={18} />
            Add to Basket • {formatINR(totalCostToAdd)}
          </button>
        </div>
      </div>
    </div>
  );
}

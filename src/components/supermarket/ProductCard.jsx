import { formatCompactPack, formatINR } from '../../utils/formatting';
import { getProductImage } from '../../utils/productAssets';

export function ProductCard({ product, qtyInBasket = 0, onInspect }) {
  const isOffer = product.hasOffer && product.packsInOffer > 1;
  const offerShortLabel = isOffer ? `Buy ${product.packsInOffer} Offer` : product.hasOffer ? 'Offer' : null;

  return (
    <button
      type="button"
      className={`product-slot ${qtyInBasket > 0 ? 'product-slot--in-cart' : ''}`}
      onClick={() => onInspect(product)}
      aria-label={`Inspect ${product.brand} ${product.productName}, ${formatCompactPack(product.packSize, product.unit)}, ${formatINR(product.sellingPricePerPack)}`}
    >
      {offerShortLabel && (
        <span className="product-slot__offer">{offerShortLabel}</span>
      )}
      {qtyInBasket > 0 && (
        <span className="product-slot__qty" title={`${qtyInBasket * product.packsInOffer} pack(s) in basket`}>
          {qtyInBasket * product.packsInOffer}
        </span>
      )}

      <div className="product-slot__art">
        <img
          src={getProductImage(product.imageFile)}
          alt={`${product.brand} — ${product.categoryLabel}`}
          className="product-slot__img"
          loading="lazy"
        />
      </div>

      {/* Authoritative Excel label shown cleanly beneath every pack */}
      <div className="product-slot__tag">
        <span className="product-slot__brand" title={product.brand}>
          {product.brand}
        </span>
        <span className="product-slot__size">
          {formatCompactPack(product.packSize, product.unit)}
        </span>
        <div className="product-slot__prices">
          <span className="product-slot__price">
            {formatINR(product.sellingPricePerPack)}
          </span>
          {product.mrpPerPack !== null ? (
            <span className="product-slot__mrp">
              MRP {formatINR(product.mrpPerPack)}
            </span>
          ) : (
            <span className="product-slot__mrp product-slot__mrp--missing">
              No MRP
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

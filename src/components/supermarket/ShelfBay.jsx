import { ProductCard } from './ProductCard';

export function ShelfBay({
  categoryKey,
  categoryLabel,
  unitPriceBasis,
  products,
  getProductQty,
  onInspect,
  isHighlighted = false,
}) {
  const ordered = [...products].sort((a, b) => a.shelfPosition - b.shelfPosition);

  return (
    <section
      id={`shelf-${categoryKey}`}
      className={`shelf-bay ${isHighlighted ? 'shelf-bay--highlight' : ''}`}
      aria-label={`${categoryLabel} shelf`}
    >
      <div className="shelf-bay__head">
        <h3 className="shelf-bay__title">{categoryLabel}</h3>
        <span className="shelf-bay__unit">Compare {unitPriceBasis}</span>
      </div>
      <div className="shelf-scroll">
        <div className="shelf-row">
          {ordered.map((product) => (
            <ProductCard
              key={product.sku}
              product={product}
              qtyInBasket={getProductQty(product.sku)}
              onInspect={onInspect}
            />
          ))}
        </div>
      </div>
      <div className="shelf-ledge" aria-hidden="true" />
    </section>
  );
}

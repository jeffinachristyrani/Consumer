import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { NavAuthControls } from '../components/auth/NavAuthControls';
import { BasketDrawer } from '../components/basket/BasketDrawer';
import { MissionChecklist } from '../components/basket/MissionChecklist';
import { ArrowLeftIcon, BasketIcon, CloseIcon, SearchIcon } from '../components/common/Icons';
import { ProductInspectModal } from '../components/inspection/ProductInspectModal';
import { CatShopkeeper } from '../components/mascot/CatShopkeeper';
import { ShelfBay } from '../components/supermarket/ShelfBay';
import { useBasket } from '../context/useBasket';
import { SUPERMARKET_AISLES } from '../data/aisles';
import config from '../data/config.default.json';
import products from '../data/products.public.json';
import { formatINR } from '../utils/formatting';

const categoriesByKey = new Map(config.categories.map((c) => [c.categoryKey, c]));

const productsByCategory = new Map();
for (const product of products) {
  if (!productsByCategory.has(product.categoryKey)) {
    productsByCategory.set(product.categoryKey, []);
  }
  productsByCategory.get(product.categoryKey).push(product);
}

export function SupermarketPage({ onBackHome }) {
  const { mission, summary, addItem, getProductQty, lastAddedToast, dismissToast } = useBasket();
  const [activeAisle, setActiveAisle] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isBasketOpen, setIsBasketOpen] = useState(false);
  const [highlightedShelf, setHighlightedShelf] = useState(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleAisles = useMemo(() => {
    return SUPERMARKET_AISLES.filter(
      (aisle) => activeAisle === 'all' || aisle.id === activeAisle
    )
      .map((aisle) => {
        const shelves = aisle.categoryKeys
          .map((catKey) => {
            const cat = categoriesByKey.get(catKey);
            const catProducts = productsByCategory.get(catKey) || [];
            if (!cat) return null;
            if (!normalizedQuery) {
              return { cat, items: catProducts };
            }
            const catMatches = cat.categoryLabel.toLowerCase().includes(normalizedQuery);
            const matchingItems = catMatches
              ? catProducts
              : catProducts.filter(
                  (p) =>
                    p.brand.toLowerCase().includes(normalizedQuery) ||
                    p.productName.toLowerCase().includes(normalizedQuery)
                );
            if (matchingItems.length === 0) return null;
            return { cat, items: matchingItems };
          })
          .filter(Boolean);

        return { ...aisle, shelves };
      })
      .filter((aisle) => aisle.shelves.length > 0);
  }, [activeAisle, normalizedQuery]);

  const handleJumpToCategory = (catKey) => {
    setActiveAisle('all');
    setSearchQuery('');
    setHighlightedShelf(catKey);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`shelf-${catKey}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    window.setTimeout(() => {
      setHighlightedShelf((curr) => (curr === catKey ? null : curr));
    }, 1800);
  };

  return (
    <div className="market-page">
      <div className="market-header-wrap">
        <div className="awning-strip" aria-hidden="true" />
        <header className="market-header">
          <div className="market-header__left">
            <button
              type="button"
              className="sc-btn sc-btn--sm sc-btn--ghost"
              onClick={onBackHome}
              aria-label="Back to landing page"
            >
              <ArrowLeftIcon size={16} />
              Home
            </button>
            <div className="brand-mark" style={{ cursor: 'default' }}>
              <span className="brand-mark__badge" style={{ width: 42, height: 42 }}>
                <BasketIcon size={22} />
              </span>
              <span>
                <div className="brand-mark__title" style={{ fontSize: '1.22rem' }}>
                  SMART CART
                </div>
                <div className="brand-mark__sub" style={{ fontSize: '0.7rem' }}>
                  {config.catalogueSummary.totalCategories} Shelves • {config.catalogueSummary.totalProducts} Packs
                </div>
              </span>
            </div>
          </div>

          <div className="market-header__hud">
            <Link to="/leaderboard" className="sc-btn sc-btn--sm sc-btn--peach">
              Top 5
            </Link>

            <div className={`hud-budget ${summary.isOverBudget ? 'hud-budget--over' : ''}`}>
              <div className="hud-budget__row">
                <span>{summary.isOverBudget ? 'Over budget' : 'Remaining'}</span>
                <span className="hud-budget__amount">
                  {summary.isOverBudget ? '-' : ''}
                  {formatINR(Math.abs(summary.remainingBudget))}
                </span>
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
            </div>

            <NavAuthControls />

            <button
              type="button"
              className="sc-btn sc-btn--primary basket-trigger"
              onClick={() => setIsBasketOpen(true)}
            >
              <BasketIcon size={18} />
              <span>Basket</span>
              <span className="basket-badge">{summary.totalPacks}</span>
            </button>
          </div>
        </header>
      </div>

      <div className="market-layout">
        <MissionChecklist
          mission={mission}
          categoriesByKey={categoriesByKey}
          coveredCategories={summary.coveredCategories}
          distractorCount={summary.distractorCount}
          onJumpToCategory={handleJumpToCategory}
        />

        <main className="market-main">
          <CatShopkeeper variant="banner" />

          <div className="market-toolbar">
            <div className="aisle-tabs" role="tablist" aria-label="Filter supermarket aisles">
              <button
                type="button"
                role="tab"
                aria-selected={activeAisle === 'all'}
                className={`aisle-tab ${activeAisle === 'all' ? 'aisle-tab--active' : ''}`}
                onClick={() => setActiveAisle('all')}
              >
                All Aisles (20)
              </button>
              {SUPERMARKET_AISLES.map((aisle) => (
                <button
                  key={aisle.id}
                  type="button"
                  role="tab"
                  aria-selected={activeAisle === aisle.id}
                  className={`aisle-tab ${activeAisle === aisle.id ? 'aisle-tab--active' : ''}`}
                  onClick={() => setActiveAisle(aisle.id)}
                >
                  {aisle.sign}: {aisle.name}
                </button>
              ))}
            </div>

            <div className="search-box">
              <SearchIcon size={16} className="search-box__icon" />
              <input
                type="search"
                className="search-box__input"
                placeholder="Find brand or item…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search supermarket products"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-box__clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>
          </div>

          {visibleAisles.length === 0 ? (
            <div className="empty-state">
              <h3>No products matched &ldquo;{searchQuery}&rdquo;</h3>
              <p style={{ marginTop: 6 }}>Try searching by brand name or category like &ldquo;Rice&rdquo; or &ldquo;Soap&rdquo;.</p>
              <button
                type="button"
                className="sc-btn sc-btn--butter"
                style={{ marginTop: 14 }}
                onClick={() => {
                  setSearchQuery('');
                  setActiveAisle('all');
                }}
              >
                Reset Shelves
              </button>
            </div>
          ) : (
            <div className="aisles-stack">
              {visibleAisles.map((aisle) => (
                <section key={aisle.id} className="aisle-section" aria-label={aisle.name}>
                  <div className="aisle-banner">
                    <div className={`aisle-sign aisle-sign--${aisle.accent}`}>
                      <span className="aisle-sign__code">{aisle.sign}</span>
                      <h2 className="aisle-sign__name">{aisle.name}</h2>
                    </div>
                    <p className="aisle-banner__sub">{aisle.subtitle}</p>
                  </div>

                  <div className="shelves-list">
                    {aisle.shelves.map(({ cat, items }) => (
                      <ShelfBay
                        key={cat.categoryKey}
                        categoryKey={cat.categoryKey}
                        categoryLabel={cat.categoryLabel}
                        unitPriceBasis={cat.unitPriceBasis}
                        products={items}
                        getProductQty={getProductQty}
                        onInspect={setSelectedProduct}
                        isHighlighted={highlightedShelf === cat.categoryKey}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </main>
      </div>

      {selectedProduct && (
        <ProductInspectModal
          product={selectedProduct}
          qtyInBasket={getProductQty(selectedProduct.sku)}
          onClose={() => setSelectedProduct(null)}
          onAdd={addItem}
        />
      )}

      <BasketDrawer
        isOpen={isBasketOpen}
        onClose={() => setIsBasketOpen(false)}
        categoriesByKey={categoriesByKey}
      />

      {lastAddedToast && (
        <div className="sc-toast" role="status" onClick={dismissToast}>
          <BasketIcon size={17} />
          <span>{lastAddedToast.text}</span>
          <span style={{ opacity: 0.78, fontSize: '0.82rem' }}>
            ({lastAddedToast.packs} pack{lastAddedToast.packs > 1 ? 's' : ''})
          </span>
        </div>
      )}
    </div>
  );
}

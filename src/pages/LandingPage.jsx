import { Link } from 'react-router-dom';
import { NavAuthControls } from '../components/auth/NavAuthControls';
import { ArrowRightIcon, BasketIcon, CheckIcon } from '../components/common/Icons';
import { CatShopkeeper } from '../components/mascot/CatShopkeeper';
import config from '../data/config.default.json';
import products from '../data/products.public.json';
import strategiesData from '../data/strategies.json';
import { formatINR } from '../utils/formatting';
import { getProductImage } from '../utils/productAssets';

// Pick 4 charming shelf preview packs from real extracted sprites (mixed categories)
const PREVIEW_SKUS = ['sc_cac6794', 'sc_fde4cf5', 'sc_bc04f03', 'sc_2da33fd'];
const previewProducts = PREVIEW_SKUS.map((sku) => products.find((p) => p.sku === sku)).filter(Boolean);

const STEPS = [
  {
    num: 1,
    cls: 'step-card--1',
    title: 'Check your list',
    body: `Find all ${config.defaultMission.requiredCategories.length} items requested in the mission while ignoring the ${config.defaultMission.distractorCategoryCount} extra distractor categories.`,
  },
  {
    num: 2,
    cls: 'step-card--2',
    title: 'Explore the shelves',
    body: 'Scroll through 4 cosy supermarket aisles holding 100 everyday product packs across 20 categories.',
  },
  {
    num: 3,
    cls: 'step-card--3',
    title: 'Inspect every label',
    body: 'Compare unit prices, check MRP against shelf prices, read packed-on & best-before dates, and question big offers.',
  },
  {
    num: 4,
    cls: 'step-card--4',
    title: 'Earn top points',
    body: `Stay within ${formatINR(config.defaultMission.budget)}. Rankings reward the highest points first, with shortest time as the tie-breaker!`,
  },
];

export function LandingPage({ onStartShopping }) {
  return (
    <div className="landing">
      <div className="awning-strip" aria-hidden="true" />
      <div className="awning-scallops" aria-hidden="true" />

      <header className="landing-header">
        <Link to="/" className="brand-mark">
          <span className="brand-mark__badge">
            <BasketIcon size={28} />
          </span>
          <span>
            <div className="brand-mark__title">SMART CART</div>
            <div className="brand-mark__sub">Consumer Club Supermarket</div>
          </span>
        </Link>

        <div className="landing-header__meta">
          <Link to="/leaderboard" className="sc-btn sc-btn--peach">
            Leaderboard
          </Link>
          <NavAuthControls />
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div>
            <div className="hero-eyebrow">
              Welcome to the Consumer Awareness Game
            </div>
            <h1 className="hero-title">
              Shop smart, spot the traps, and beat the{' '}
              <span className="hero-title__highlight">supermarket!</span>
            </h1>
            <p className="hero-copy">
              Step into a cosy virtual supermarket run by Milo the shopkeeper. Your mission: pick
              the smartest products across everyday aisles, verify prices and dates, steer clear of
              misleading claims, and stay under budget.
            </p>

            <div className="hero-actions">
              <button
                type="button"
                className="sc-btn sc-btn--primary sc-btn--lg"
                onClick={onStartShopping}
              >
                <BasketIcon size={24} />
                Start Shopping
                <ArrowRightIcon size={22} />
              </button>
              <Link to="/leaderboard" className="sc-btn sc-btn--lg">
                Top 5 Leaderboard
              </Link>
            </div>

            <div className="hero-stats">
              <div className="hero-stat">
                <div className="hero-stat__value">{config.catalogueSummary.totalCategories}</div>
                <div className="hero-stat__label">Shelf Categories</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat__value">{config.defaultMission.requiredCategories.length}</div>
                <div className="hero-stat__label">Mission Items</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat__value">{formatINR(config.defaultMission.budget)}</div>
                <div className="hero-stat__label">Budget Cap</div>
              </div>
            </div>
          </div>

          <div className="hero-visual">
            <CatShopkeeper variant="hero" />
            <div className="mini-shelf" aria-label="Sample illustrated supermarket shelf">
              <div className="mini-shelf__items">
                {previewProducts.map((item) => (
                  <img
                    key={item.sku}
                    src={getProductImage(item.imageFile)}
                    alt={item.brand}
                    className="mini-shelf__img"
                  />
                ))}
              </div>
              <div className="mini-shelf__ledge" aria-hidden="true" />
            </div>
          </div>
        </section>

        <section id="how-to-play" className="landing-section">
          <div className="section-heading">
            <h2>How to Play</h2>
            <p>
              No dry quizzes — learn practical consumer skills right from the shelves in four simple steps.
            </p>
          </div>

          <div className="steps-grid">
            {STEPS.map((step) => (
              <article key={step.num} className={`step-card ${step.cls}`}>
                <span className="step-card__num">{step.num}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section" style={{ paddingTop: 0 }}>
          <div className="rules-box">
            <div>
              <h2>Shopper Rules</h2>
              <ul className="rules-list">
                <li>
                  <span className="rules-check"><CheckIcon size={14} /></span>
                  <span>Use the authoritative product label panel when inspecting any item — every pack shows its exact brand, weight, MRP, price, and dates.</span>
                </li>
                <li>
                  <span className="rules-check"><CheckIcon size={14} /></span>
                  <span>Enter your name, roll number, and <strong>@mepcoeng.ac.in</strong> email to record your first official score — you can replay anytime for practice!</span>
                </li>
                <li>
                  <span className="rules-check"><CheckIcon size={14} /></span>
                  <span>Multi-buy offers charge the full bundle price in your basket, so check whether you really need two packs!</span>
                </li>
                <li>
                  <span className="rules-check"><CheckIcon size={14} /></span>
                  <span>Do not assume the cheapest item is the safest or best value — read carefully before adding.</span>
                </li>
              </ul>
            </div>

            <div>
              <h2>Skills You&apos;ll Practise</h2>
              <div className="skills-chips">
                {strategiesData.strategies.map((item) => (
                  <span key={item.id} className="skill-chip">
                    {item.strategy}
                  </span>
                ))}
              </div>
              <div className="helpline-note">
                Real-world takeaway: Always keep your bill. National Consumer Helpline:{' '}
                <strong>{strategiesData.helplineNumber}</strong>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer__inner">
          <span>SMART CART — College Consumer Club Edition</span>
          <span>100 fictional products • First score saved per @mepcoeng.ac.in email &amp; roll number</span>
        </div>
      </footer>
    </div>
  );
}

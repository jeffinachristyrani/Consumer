import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { NavAuthControls } from '../components/auth/NavAuthControls';
import { ArrowLeftIcon, BasketIcon } from '../components/common/Icons';
import { CatShopkeeper } from '../components/mascot/CatShopkeeper';
import { subscribePublicTopFive } from '../services/submissionService';
import { isSupabaseConfigured } from '../services/supabase';
import { formatDuration } from '../utils/formatting';

export function LeaderboardPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    const unsub = subscribePublicTopFive(
      (data) => {
        setRows(data);
        setLoading(false);
        setError('');
      },
      (err) => {
        setError(err?.message || 'Unable to load the live leaderboard right now.');
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  return (
    <div className="landing">
      <div className="awning-strip" aria-hidden="true" />
      <div className="awning-scallops" aria-hidden="true" />

      <header className="landing-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Link to="/" className="sc-btn sc-btn--sm sc-btn--ghost">
            <ArrowLeftIcon size={16} />
            Home
          </Link>
          <Link to="/" className="brand-mark">
            <span className="brand-mark__badge">
              <BasketIcon size={26} />
            </span>
            <span>
              <div className="brand-mark__title">SMART CART</div>
              <div className="brand-mark__sub">Top 5 Leaderboard</div>
            </span>
          </Link>
        </div>

        <div className="landing-header__meta">
          <Link to="/shop" className="sc-btn sc-btn--primary">
            <BasketIcon size={18} />
            Go Shopping
          </Link>
          <NavAuthControls />
        </div>
      </header>

      <main className="lb-page">
        <section className="lb-hero">
          <h1 className="hero-title" style={{ fontSize: 'clamp(2.2rem, 4vw, 3.4rem)' }}>
            Top 5 Smart Shoppers
          </h1>
          <p className="lb-subtitle">
            Ranked by <strong>highest first score</strong>, with{' '}
            <strong>shortest completion time</strong> as the tie-breaker.
            Only valid completed missions qualify.
          </p>
        </section>

        <section className="lb-card" aria-label="Public top five leaderboard">
          {!isSupabaseConfigured && (
            <div className="checkout-notice checkout-notice--info" style={{ marginBottom: 18 }}>
              Live rankings will appear here once Supabase is configured in <code>.env</code> and <code>supabase/schema.sql</code> is run.
            </div>
          )}

          {error && (
            <div className="checkout-notice checkout-notice--warn" style={{ marginBottom: 18 }}>
              {error}
            </div>
          )}

          {loading ? (
            <div className="empty-state">
              <h3>Loading live top 5…</h3>
            </div>
          ) : rows.length === 0 ? (
            <div className="empty-state">
              <h3>No qualifying entries yet</h3>
              <p style={{ marginTop: 8 }}>
                Be the first smart shopper to complete the mission within budget and claim Rank #1!
              </p>
              <Link to="/shop" className="sc-btn sc-btn--primary" style={{ marginTop: 16 }}>
                <BasketIcon size={18} />
                Start Shopping
              </Link>
            </div>
          ) : (
            <div className="lb-list">
              {rows.map((entry) => (
                <div
                  key={entry.id}
                  className={`lb-row ${entry.rank <= 3 ? `lb-row--top${entry.rank}` : ''}`}
                >
                  <div className={`rank-badge lb-rank ${entry.rank <= 3 ? `rank-badge--${entry.rank}` : ''}`}>
                    {entry.rank}
                  </div>
                  <div className="lb-name">{entry.displayName}</div>
                  <div className="lb-points">
                    <span>{entry.totalPoints}</span>
                    <small>pts</small>
                  </div>
                  <div className="lb-time">{formatDuration(entry.completionTimeSec)}</div>
                </div>
              ))}
            </div>
          )}

          <p className="lb-privacy-note">
            Privacy first: only the top 5 names, points, and completion times are shown publicly. Emails, roll numbers, and cart details stay private.
          </p>
        </section>

        <div style={{ maxWidth: 820, width: '100%', margin: '26px auto 0' }}>
          <CatShopkeeper
            variant="banner"
            interactive={false}
            message="Remember: the cheapest cart does not always win! Smart, verified, trustworthy choices earn the highest points."
          />
        </div>
      </main>
    </div>
  );
}

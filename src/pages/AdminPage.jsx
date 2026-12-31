import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon, BasketIcon, CloseIcon, SearchIcon, ShieldIcon } from '../components/common/Icons';
import { useAuth } from '../context/authStore';
import { exportAdminReportToExcel } from '../services/exportService';
import { ADMIN_EMAIL_PLACEHOLDER, isFirebaseConfigured } from '../services/firebase';
import { fetchAdminDashboardData } from '../services/submissionService';
import { formatDisplayDate, formatDuration, formatINR } from '../utils/formatting';

const RATING_KEYS = ['Green', 'Blue', 'Lavender', 'Yellow', 'Red'];
const PAGE_SIZE = 20;

export function AdminPage() {
  const {
    user,
    isAdmin,
    loading: authLoading,
    requestAdminSignInOtp,
    completeAdminSignInOtp,
    logout,
  } = useAuth();

  // Admin OTP Login Form State (separate from participant registration!)
  const [adminEmail, setAdminEmail] = useState('');
  const [adminOtp, setAdminOtp] = useState('');
  const [adminStep, setAdminStep] = useState('email');
  const [adminAuthMsg, setAdminAuthMsg] = useState('');
  const [adminAuthErr, setAdminAuthErr] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);

  // Dashboard State
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [page, setPage] = useState(1);

  const [dashboardData, setDashboardData] = useState(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [selectedParticipant, setSelectedParticipant] = useState(null);

  const loadData = useCallback(async () => {
    if (!isAdmin || !isFirebaseConfigured) return;
    setDataLoading(true);
    setDataError('');
    try {
      const payload = await fetchAdminDashboardData();
      setDashboardData(payload);
    } catch (err) {
      setDataError(err?.message || 'Unable to load admin dashboard data from the server.');
    } finally {
      setDataLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !isFirebaseConfigured) return undefined;
    let active = true;
    fetchAdminDashboardData()
      .then((payload) => {
        if (active) {
          setDashboardData(payload);
          setDataError('');
        }
      })
      .catch((err) => {
        if (active) {
          setDataError(err?.message || 'Unable to load admin dashboard data from the server.');
        }
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const submissionsByUid = useMemo(() => {
    const map = new Map();
    for (const s of dashboardData?.submissions || []) {
      map.set(s.uid || s.submissionId, s);
    }
    return map;
  }, [dashboardData?.submissions]);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (dashboardData?.participants || []).filter((p) => {
      if (statusFilter === 'submitted' && !p.hasSubmitted) return false;
      if (statusFilter === 'pending' && p.hasSubmitted) return false;
      if (!q) return true;
      return (
        String(p.fullName || p.displayName || '').toLowerCase().includes(q) ||
        String(p.rollNumber || '').toLowerCase().includes(q) ||
        String(p.email || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) =>
        String(a.fullName || '').localeCompare(String(b.fullName || ''))
      );
    }
    if (sortBy === 'roll') {
      return [...list].sort((a, b) =>
        String(a.rollNumber || '').localeCompare(String(b.rollNumber || ''))
      );
    }
    return [...list].sort((a, b) =>
      String(b.registeredAt || '').localeCompare(String(a.registeredAt || ''))
    );
  }, [dashboardData?.participants, searchQuery, statusFilter, sortBy]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (dashboardData?.submissions || []).filter((s) => {
      if (statusFilter === 'valid' && !s.isValid) return false;
      if (statusFilter === 'invalid' && s.isValid) return false;
      if (!q) return true;
      return (
        String(s.fullName || s.displayName || '').toLowerCase().includes(q) ||
        String(s.rollNumber || '').toLowerCase().includes(q) ||
        String(s.email || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'points') {
      return [...list].sort((a, b) => Number(b.totalPoints || 0) - Number(a.totalPoints || 0));
    }
    if (sortBy === 'time') {
      return [...list].sort(
        (a, b) => Number(a.completionTimeSec || 0) - Number(b.completionTimeSec || 0)
      );
    }
    if (sortBy === 'bill') {
      return [...list].sort((a, b) => Number(a.finalBill || 0) - Number(b.finalBill || 0));
    }
    return [...list].sort((a, b) =>
      String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
    );
  }, [dashboardData?.submissions, searchQuery, statusFilter, sortBy]);

  const activeLeaderboard = dashboardData?.leaderboard || [];
  const totalPagesFor = (len) => Math.max(1, Math.ceil(len / PAGE_SIZE));
  const slicePage = (arr) => arr.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const changeTab = (next) => {
    setActiveTab(next);
    setSearchQuery('');
    setStatusFilter('all');
    setSortBy('default');
    setPage(1);
  };

  const handleRequestAdminOtp = async (e) => {
    e.preventDefault();
    setAdminAuthErr('');
    setAdminAuthMsg('');
    if (!adminEmail.trim()) {
      setAdminAuthErr('Enter your authorised administrator email.');
      return;
    }
    setAdminBusy(true);
    try {
      const res = await requestAdminSignInOtp({ email: adminEmail.trim() });
      setAdminStep('otp');
      setAdminAuthMsg(res?.message || 'Admin verification code sent.');
    } catch (err) {
      setAdminAuthErr(err?.message || 'Unable to send admin verification code.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleVerifyAdminOtp = async (e) => {
    e.preventDefault();
    setAdminAuthErr('');
    if (!/^\d{6}$/.test(adminOtp.trim())) {
      setAdminAuthErr('Enter the 6-digit verification code.');
      return;
    }
    setAdminBusy(true);
    try {
      await completeAdminSignInOtp({ email: adminEmail.trim(), otp: adminOtp.trim() });
      setAdminOtp('');
      setAdminStep('email');
    } catch (err) {
      setAdminAuthErr(err?.message || 'Invalid verification code.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleExport = () => {
    if (!dashboardData) return;
    exportAdminReportToExcel(dashboardData);
  };

  const header = (
    <header className="admin-header">
      <div className="awning-strip" aria-hidden="true" />
      <div className="admin-header__inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Link to="/" className="sc-btn sc-btn--sm sc-btn--ghost">
            <ArrowLeftIcon size={16} />
            Store
          </Link>
          <div className="brand-mark" style={{ cursor: 'default' }}>
            <span className="brand-mark__badge" style={{ width: 42, height: 42, background: 'var(--peach-200)' }}>
              <ShieldIcon size={22} />
            </span>
            <span>
              <div className="brand-mark__title" style={{ fontSize: '1.25rem' }}>
                SMART CART Admin
              </div>
              <div className="brand-mark__sub" style={{ fontSize: '0.7rem' }}>
                Consumer Club Management Console
              </div>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {user && isAdmin && dashboardData && (
            <button type="button" className="sc-btn sc-btn--primary sc-btn--sm" onClick={handleExport}>
              Export Complete Excel
            </button>
          )}
          {user && (
            <button type="button" className="sc-btn sc-btn--sm sc-btn--ghost" onClick={logout}>
              Logout ({user.email})
            </button>
          )}
        </div>
      </div>
    </header>
  );

  if (authLoading) {
    return (
      <div className="admin-page">
        {header}
        <div className="admin-gate">
          <h2>Verifying administrator credentials…</h2>
        </div>
      </div>
    );
  }

  if (!isFirebaseConfigured) {
    return (
      <div className="admin-page">
        {header}
        <div className="admin-gate">
          <ShieldIcon size={40} />
          <h1>Admin Console Locked</h1>
          <p style={{ color: 'var(--ink-700)' }}>
            Admin access uses a separate server-verified Email OTP flow checked against the <code>ADMIN_EMAILS</code> allowlist and Firebase custom claims (<code>admin: true, role: &apos;admin&apos;</code>).
          </p>
          <pre className="code-block">
{`firebase functions:secrets:set ADMIN_EMAILS
# e.g. ${ADMIN_EMAIL_PLACEHOLDER}
node scripts/seed-firebase.mjs
node scripts/grant-admin.mjs ${ADMIN_EMAIL_PLACEHOLDER}`}
          </pre>
          <Link to="/" className="sc-btn sc-btn--butter">
            <BasketIcon size={18} />
            Back to SMART CART
          </Link>
        </div>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="admin-page">
        {header}
        <div className="admin-gate">
          <ShieldIcon size={42} />
          <h1>{user && !isAdmin ? 'Admin Access Required' : 'Administrator Sign-In'}</h1>
          <p style={{ color: 'var(--ink-700)' }}>
            {user && !isAdmin
              ? `Signed in as ${user.email}, which does not have administrator permissions.`
              : 'Enter an authorised administrator email address to receive a one-time verification code (OTP).'}
          </p>

          {adminStep === 'email' ? (
            <form onSubmit={handleRequestAdminOtp} style={{ width: '100%', display: 'grid', gap: 12, textAlign: 'left' }}>
              <div>
                <label htmlFor="admin-email-input" className="field-label">
                  Authorised Admin Email
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  className="field-input"
                  placeholder={ADMIN_EMAIL_PLACEHOLDER}
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </div>
              {adminAuthErr && (
                <div className="checkout-notice checkout-notice--warn">{adminAuthErr}</div>
              )}
              <button type="submit" className="sc-btn sc-btn--primary" disabled={adminBusy}>
                {adminBusy ? 'Sending OTP…' : 'Send Admin OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyAdminOtp} style={{ width: '100%', display: 'grid', gap: 12, textAlign: 'left' }}>
              {adminAuthMsg && (
                <div className="checkout-notice checkout-notice--ok">{adminAuthMsg}</div>
              )}
              <div>
                <label htmlFor="admin-otp-input" className="field-label">
                  6-Digit Admin Verification Code
                </label>
                <input
                  id="admin-otp-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="field-input otp-input"
                  placeholder="000000"
                  value={adminOtp}
                  onChange={(e) => setAdminOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                />
              </div>
              {adminAuthErr && (
                <div className="checkout-notice checkout-notice--warn">{adminAuthErr}</div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="sc-btn sc-btn--ghost"
                  onClick={() => {
                    setAdminStep('email');
                    setAdminOtp('');
                    setAdminAuthErr('');
                  }}
                >
                  Change Email
                </button>
                <button type="submit" className="sc-btn sc-btn--primary" style={{ flex: 1 }} disabled={adminBusy}>
                  {adminBusy ? 'Verifying…' : 'Verify & Open Admin'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const stats = dashboardData?.stats || {
    totalParticipants: 0,
    totalSubmissions: 0,
    pendingParticipants: 0,
    validSubmissions: 0,
    invalidSubmissions: 0,
    avgCompletionTimeSec: 0,
    highestScore: 0,
  };

  return (
    <div className="admin-page">
      {header}

      <main className="admin-body">
        {dataError && (
          <div className="checkout-notice checkout-notice--warn" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>{dataError}</span>
            <button type="button" className="sc-btn sc-btn--sm" onClick={loadData}>
              Retry
            </button>
          </div>
        )}

        {/* Controls */}
        <div className="admin-controls">
          <div className="admin-tabs" role="tablist" aria-label="Admin dashboard sections">
            <button type="button" role="tab" aria-selected={activeTab === 'overview'} className={`aisle-tab ${activeTab === 'overview' ? 'aisle-tab--active' : ''}`} onClick={() => changeTab('overview')}>
              Overview
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'leaderboard'} className={`aisle-tab ${activeTab === 'leaderboard' ? 'aisle-tab--active' : ''}`} onClick={() => changeTab('leaderboard')}>
              Complete Leaderboard ({activeLeaderboard.length})
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'participants'} className={`aisle-tab ${activeTab === 'participants' ? 'aisle-tab--active' : ''}`} onClick={() => changeTab('participants')}>
              Participants ({dashboardData?.participants?.length ?? 0})
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'submissions'} className={`aisle-tab ${activeTab === 'submissions' ? 'aisle-tab--active' : ''}`} onClick={() => changeTab('submissions')}>
              Submissions ({dashboardData?.submissions?.length ?? 0})
            </button>
          </div>

          <button type="button" className="sc-btn sc-btn--sm" onClick={loadData} disabled={dataLoading}>
            {dataLoading ? 'Refreshing…' : 'Refresh Data'}
          </button>
        </div>

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <>
            <section className="kpi-grid" aria-label="Dashboard overview metrics">
              <div className="kpi-card kpi-card--sage">
                <span className="kpi-card__label">Registered Participants</span>
                <span className="kpi-card__value">{stats.totalParticipants}</span>
                <span className="kpi-card__hint">Verified @mepcoeng.ac.in accounts</span>
              </div>
              <div className="kpi-card kpi-card--butter">
                <span className="kpi-card__label">Completed Submissions</span>
                <span className="kpi-card__value">{stats.totalSubmissions}</span>
                <span className="kpi-card__hint">{stats.pendingParticipants} pending / incomplete</span>
              </div>
              <div className="kpi-card kpi-card--peach">
                <span className="kpi-card__label">Valid Submissions</span>
                <span className="kpi-card__value">{stats.validSubmissions}</span>
                <span className="kpi-card__hint">{stats.invalidSubmissions} over-budget / invalid</span>
              </div>
              <div className="kpi-card kpi-card--sky">
                <span className="kpi-card__label">Highest Score</span>
                <span className="kpi-card__value">{stats.highestScore} pts</span>
                <span className="kpi-card__hint">Avg time: {formatDuration(stats.avgCompletionTimeSec)}</span>
              </div>
            </section>

            <section className="admin-table-card">
              <div className="admin-table-card__head">
                <div>
                  <h2 style={{ fontSize: '1.35rem' }}>Current Top Five</h2>
                  <p style={{ fontSize: '0.86rem', color: 'var(--ink-500)', fontWeight: 700 }}>
                    Ranked by highest points first, then shortest validated completion time
                  </p>
                </div>
                <button type="button" className="sc-btn sc-btn--sm sc-btn--butter" onClick={() => changeTab('leaderboard')}>
                  View Full Leaderboard
                </button>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Participant</th>
                      <th>Points</th>
                      <th>Completion Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dashboardData?.topFive || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--ink-500)' }}>
                          No qualifying submissions yet.
                        </td>
                      </tr>
                    ) : (
                      dashboardData.topFive.map((row) => (
                        <tr key={row.rank}>
                          <td><span className={`rank-badge ${row.rank <= 3 ? `rank-badge--${row.rank}` : ''}`}>{row.rank}</span></td>
                          <td><strong>{row.displayName}</strong></td>
                          <td><strong>{row.totalPoints} pts</strong></td>
                          <td>{formatDuration(row.completionTimeSec)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* COMPLETE LEADERBOARD TAB */}
        {activeTab === 'leaderboard' && (
          <section className="admin-table-card">
            <div className="admin-table-card__head">
              <div>
                <h2 style={{ fontSize: '1.35rem' }}>Complete Leaderboard</h2>
                <p style={{ fontSize: '0.86rem', color: 'var(--ink-500)', fontWeight: 700 }}>
                  Full ranked participant list — (1) Highest Points, (2) Shortest Validated Time
                </p>
              </div>
              <button type="button" className="sc-btn sc-btn--sm sc-btn--butter" onClick={handleExport} disabled={!dashboardData}>
                Download .xlsx
              </button>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Participant</th>
                    <th>Roll No.</th>
                    <th>Points</th>
                    <th>Completion Time</th>
                    <th>Final Bill</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activeLeaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--ink-500)' }}>
                        No submissions yet.
                      </td>
                    </tr>
                  ) : (
                    slicePage(activeLeaderboard).map((row) => (
                      <tr key={row.submissionId || row.uid}>
                        <td>
                          {row.rank ? (
                            <span className={`rank-badge ${row.rank <= 3 ? `rank-badge--${row.rank}` : ''}`}>{row.rank}</span>
                          ) : (
                            <span className="status-pill status-pill--invalid">—</span>
                          )}
                        </td>
                        <td>
                          <strong>{row.fullName || row.displayName}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-500)' }}>{row.email}</div>
                        </td>
                        <td>{row.rollNumber || '—'}</td>
                        <td><strong>{row.totalPoints} pts</strong></td>
                        <td>{formatDuration(row.completionTimeSec)}</td>
                        <td>{formatINR(row.finalBill)}</td>
                        <td>
                          <span className={`status-pill ${row.isValid ? 'status-pill--valid' : 'status-pill--invalid'}`}>
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="pagination-bar">
              <span>Page {page} of {totalPagesFor(activeLeaderboard.length)} ({activeLeaderboard.length} entries)</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page >= totalPagesFor(activeLeaderboard.length)} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          </section>
        )}

        {/* PARTICIPANTS TAB */}
        {activeTab === 'participants' && (
          <section className="admin-table-card">
            <div className="admin-table-card__head">
              <h2 style={{ fontSize: '1.35rem' }}>Registered Participants</h2>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="search-box">
                  <SearchIcon size={16} className="search-box__icon" />
                  <input type="search" className="search-box__input" placeholder="Search name, roll, email…" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} />
                </div>
                <select className="admin-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="Filter participants">
                  <option value="all">All Statuses</option>
                  <option value="submitted">Submitted</option>
                  <option value="pending">Pending</option>
                </select>
                <select className="admin-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort participants">
                  <option value="default">Newest First</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="roll">Roll Number</option>
                </select>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Full Name</th>
                    <th>Roll No.</th>
                    <th>College Email</th>
                    <th>Registered</th>
                    <th>Verified</th>
                    <th>Participation</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--ink-500)' }}>
                        No matching participants found.
                      </td>
                    </tr>
                  ) : (
                    slicePage(filteredParticipants).map((p) => (
                      <tr key={p.uid}>
                        <td><strong>{p.fullName || p.displayName}</strong></td>
                        <td>{p.rollNumber || '—'}</td>
                        <td>{p.email}</td>
                        <td>{p.registeredAt ? formatDisplayDate(p.registeredAt.slice(0, 10)) : '—'}</td>
                        <td>
                          <span className={`status-pill ${p.emailVerified ? 'status-pill--valid' : 'status-pill--pending'}`}>
                            {p.verificationStatus || (p.emailVerified ? 'Verified' : 'Pending')}
                          </span>
                        </td>
                        <td>
                          <span className={`status-pill ${p.hasSubmitted ? 'status-pill--valid' : 'status-pill--pending'}`}>
                            {p.hasSubmitted ? 'Submitted' : p.participationStatus || 'Registered'}
                          </span>
                        </td>
                        <td>
                          <button type="button" className="sc-btn sc-btn--sm" onClick={() => setSelectedParticipant(p)}>
                            Details
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="pagination-bar">
              <span>Page {page} of {totalPagesFor(filteredParticipants.length)} ({filteredParticipants.length} participants)</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page >= totalPagesFor(filteredParticipants.length)} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          </section>
        )}

        {/* SUBMISSIONS TAB */}
        {activeTab === 'submissions' && (
          <section className="admin-table-card">
            <div className="admin-table-card__head">
              <h2 style={{ fontSize: '1.35rem' }}>Submissions &amp; Score Audit</h2>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="search-box">
                  <SearchIcon size={16} className="search-box__icon" />
                  <input type="search" className="search-box__input" placeholder="Search name, roll, email…" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} />
                </div>
                <select className="admin-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="Filter submissions">
                  <option value="all">All</option>
                  <option value="valid">Valid Only</option>
                  <option value="invalid">Invalid / Over Budget</option>
                </select>
                <select className="admin-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort submissions">
                  <option value="default">Most Recent</option>
                  <option value="points">Highest Points</option>
                  <option value="time">Shortest Time</option>
                  <option value="bill">Lowest Bill</option>
                </select>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Participant</th>
                    <th>Points</th>
                    <th>Time</th>
                    <th>Final Bill</th>
                    <th>Ratings</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--ink-500)' }}>
                        No matching submissions found.
                      </td>
                    </tr>
                  ) : (
                    slicePage(filteredSubmissions).map((s) => (
                      <tr key={s.submissionId || s.uid}>
                        <td>
                          <strong>{s.fullName || s.displayName}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-500)' }}>
                            {s.rollNumber ? `${s.rollNumber} • ` : ''}{s.email}
                          </div>
                        </td>
                        <td><strong>{s.totalPoints} pts</strong></td>
                        <td>{formatDuration(s.completionTimeSec)}</td>
                        <td>{formatINR(s.finalBill)}</td>
                        <td>
                          <div className="rating-strip">
                            {RATING_KEYS.map((rk) => (
                              <span key={rk} className={`rating-chip rating-chip--${rk}`}>
                                {rk[0]}:{s.ratingCounts?.[rk] ?? 0}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <span className={`status-pill ${s.isValid ? 'status-pill--valid' : 'status-pill--invalid'}`}>
                            {s.status}
                          </span>
                        </td>
                        <td>
                          <button type="button" className="sc-btn sc-btn--sm" onClick={() => setSelectedSubmission(s)}>
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="pagination-bar">
              <span>Page {page} of {totalPagesFor(filteredSubmissions.length)} ({filteredSubmissions.length} submissions)</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
                <button type="button" className="sc-btn sc-btn--sm" disabled={page >= totalPagesFor(filteredSubmissions.length)} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Participant Detail Modal */}
      {selectedParticipant && (
        <div className="modal-backdrop" onClick={() => setSelectedParticipant(null)}>
          <div className="inspect-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="inspect-modal__close" onClick={() => setSelectedParticipant(null)} aria-label="Close participant modal">
              <CloseIcon size={18} />
            </button>
            <h2 style={{ fontSize: '1.5rem', paddingRight: 36 }}>{selectedParticipant.fullName || selectedParticipant.displayName}</h2>
            <p style={{ color: 'var(--ink-500)', fontWeight: 700 }}>{selectedParticipant.email}</p>

            <div className="inspect-grid" style={{ marginTop: 14 }}>
              <div className="inspect-field">
                <div className="inspect-field__label">Roll Number</div>
                <div className="inspect-field__value">{selectedParticipant.rollNumber || '—'}</div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Verification</div>
                <div className="inspect-field__value">{selectedParticipant.verificationStatus || 'Verified'}</div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Participation</div>
                <div className="inspect-field__value">{selectedParticipant.participationStatus || 'Registered'}</div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Submission</div>
                <div className="inspect-field__value">{selectedParticipant.hasSubmitted ? 'Submitted' : 'Pending'}</div>
              </div>
            </div>

            {submissionsByUid.get(selectedParticipant.uid) && (
              <div style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="sc-btn sc-btn--primary"
                  onClick={() => {
                    const sub = submissionsByUid.get(selectedParticipant.uid);
                    setSelectedParticipant(null);
                    setSelectedSubmission(sub);
                  }}
                >
                  Open Complete Submission
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Submission Cart & Score Breakdown Modal */}
      {selectedSubmission && (
        <div className="modal-backdrop" onClick={() => setSelectedSubmission(null)}>
          <div className="inspect-modal" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="inspect-modal__close" onClick={() => setSelectedSubmission(null)} aria-label="Close submission modal">
              <CloseIcon size={18} />
            </button>
            <h2 style={{ fontSize: '1.5rem', paddingRight: 36 }}>
              {selectedSubmission.fullName || selectedSubmission.displayName} — Complete Audit
            </h2>
            <p style={{ color: 'var(--ink-500)', fontWeight: 700 }}>
              {selectedSubmission.rollNumber ? `${selectedSubmission.rollNumber} • ` : ''}
              {selectedSubmission.email}
              {selectedSubmission.submittedAt ? ` • Submitted: ${selectedSubmission.submittedAt.replace('T', ' ').slice(0, 19)} UTC` : ''}
            </p>

            <div className="inspect-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
              <div className="inspect-field">
                <div className="inspect-field__label">Total Points</div>
                <div className="inspect-field__value">{selectedSubmission.totalPoints} pts</div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Final Bill / Remaining</div>
                <div className="inspect-field__value">
                  {formatINR(selectedSubmission.finalBill)} / {formatINR(selectedSubmission.remainingBudget)}
                </div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Completion Time</div>
                <div className="inspect-field__value">{formatDuration(selectedSubmission.completionTimeSec)}</div>
              </div>
              <div className="inspect-field">
                <div className="inspect-field__label">Status</div>
                <div className="inspect-field__value">{selectedSubmission.status}</div>
              </div>
            </div>

            {selectedSubmission.invalidReasons?.length > 0 && (
              <div className="checkout-notice checkout-notice--warn" style={{ marginTop: 12 }}>
                {selectedSubmission.invalidReasons.join(' • ')}
              </div>
            )}

            <div className="admin-table-wrap" style={{ marginTop: 16 }}>
              <table className="admin-table" style={{ minWidth: 740 }}>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Brand / Offer</th>
                    <th>Packs</th>
                    <th>Price / Pack</th>
                    <th>MRP</th>
                    <th>Line Total</th>
                    <th>Rating / Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedSubmission.items || []).map((item) => (
                    <tr key={item.sku}>
                      <td>{item.categoryLabel}</td>
                      <td>
                        <strong>{item.brand}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--ink-500)' }}>{item.offerText || 'No offer'}</div>
                        {item.reason && (
                          <div style={{ fontSize: '0.74rem', color: 'var(--ink-700)' }}>{item.reason}</div>
                        )}
                      </td>
                      <td>{item.linePacks}</td>
                      <td>{formatINR(item.sellingPricePerPack)}</td>
                      <td>{item.mrpPerPack !== null ? formatINR(item.mrpPerPack) : 'Not printed'}</td>
                      <td>{formatINR(item.lineTotal)}</td>
                      <td>
                        <span className={`rating-chip rating-chip--${item.rating}`}>
                          {item.rating} ({item.points > 0 ? `+${item.points}` : item.points})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  isEligibleCollegeEmail,
  isValidRollNumber,
  normalizeEmail,
  normalizeRollNumber,
  useAuth,
} from '../../context/authStore';
import { CloseIcon, ShieldIcon } from '../common/Icons';

export function LoginModal() {
  const {
    loginModalState,
    closeLoginModal,
    registerPlayer,
    signInPlayer,
    isSupabaseConfigured,
    allowedDomain,
  } = useAuth();

  const [tab, setTab] = useState('signin'); // 'signin' | 'register'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
  const [suggestSignIn, setSuggestSignIn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loginModalState.open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeLoginModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loginModalState.open, closeLoginModal]);

  if (!loginModalState.open) return null;

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setFieldErrors({});
    setErrorMessage('');
    setSuggestSignIn(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuggestSignIn(false);
    const errs = {};
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const normEmail = normalizeEmail(email);
    const normRoll = normalizeRollNumber(rollNumber);

    if (tab === 'register' && (cleanName.length < 2 || cleanName.length > 100)) {
      errs.fullName = 'Please enter your full name (2–100 characters).';
    }
    if (!normEmail) {
      errs.email = 'College email address is required.';
    } else if (!isEligibleCollegeEmail(normEmail)) {
      errs.email = `Only email addresses ending in ${allowedDomain} are allowed.`;
    }
    if (!normRoll) {
      errs.rollNumber = 'College roll number is required.';
    } else if (tab === 'register' && !isValidRollNumber(normRoll)) {
      errs.rollNumber = 'Please enter a valid college roll number (e.g., 22CSE001).';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    if (!isSupabaseConfigured) {
      setErrorMessage(
        'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your .env file.'
      );
      return;
    }

    setBusy(true);
    try {
      if (tab === 'signin') {
        await signInPlayer({ email: normEmail, rollNo: normRoll });
      } else {
        await registerPlayer({ name: cleanName, rollNo: normRoll, email: normEmail });
      }
      setFullName('');
      setEmail('');
      setRollNumber('');
    } catch (err) {
      const code = err?.code || '';
      const isDuplicate =
        tab === 'register' &&
        ['already_exists', 'duplicate_email', 'duplicate_roll', 'duplicate'].includes(code);
      setSuggestSignIn(isDuplicate);
      setErrorMessage(
        err?.message || (tab === 'signin' ? 'Sign in failed.' : 'Registration failed.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 110 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      onClick={closeLoginModal}
    >
      <div
        className="inspect-modal"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="inspect-modal__close"
          onClick={closeLoginModal}
          aria-label="Close sign in modal"
        >
          <CloseIcon size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 36 }}>
          <ShieldIcon size={26} />
          <h2 id="login-modal-title" style={{ fontSize: '1.55rem' }}>
            {tab === 'signin' ? 'Sign In' : 'Register'}
          </h2>
        </div>

        <p style={{ marginTop: 8, color: 'var(--ink-700)', fontSize: '0.94rem' }}>
          {loginModalState.reason ||
            (tab === 'signin'
              ? 'Sign in with your college email ID as username and your roll number as password.'
              : 'Create your participant record once. Duplicate emails and roll numbers are not allowed.')}
        </p>

        <div className="aisle-tabs" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`aisle-tab ${tab === 'signin' ? 'aisle-tab--active' : ''}`}
            onClick={() => switchTab('signin')}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`aisle-tab ${tab === 'register' ? 'aisle-tab--active' : ''}`}
            onClick={() => switchTab('register')}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'grid', gap: 12 }} noValidate>
          {tab === 'register' && (
            <div>
              <label htmlFor="reg-fullname" className="field-label">
                Full Name *
              </label>
              <input
                id="reg-fullname"
                type="text"
                className="field-input"
                placeholder="Enter your full name"
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
              {fieldErrors.fullName && <div className="field-error">{fieldErrors.fullName}</div>}
            </div>
          )}

          <div>
            <label htmlFor="reg-email" className="field-label">
              College Email ID (Username) *
            </label>
            <input
              id="reg-email"
              type="email"
              className="field-input"
              placeholder={`yourname${allowedDomain}`}
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
            {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
          </div>

          <div>
            <label htmlFor="reg-roll" className="field-label">
              Roll Number (Password) *
            </label>
            <input
              id="reg-roll"
              type={tab === 'signin' ? 'password' : 'text'}
              className="field-input"
              placeholder={tab === 'signin' ? 'Enter your roll number' : 'e.g., 22CSE001'}
              maxLength={25}
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              autoComplete={tab === 'signin' ? 'current-password' : 'off'}
            />
            {fieldErrors.rollNumber && <div className="field-error">{fieldErrors.rollNumber}</div>}
          </div>

          <div className="checkout-notice checkout-notice--info">
            You can play as many times as you like — <strong>only your first score</strong> is officially saved.
          </div>

          {errorMessage && (
            <div className="checkout-notice checkout-notice--warn" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
              <span>{errorMessage}</span>
              {suggestSignIn && (
                <button
                  type="button"
                  className="sc-btn sc-btn--sm sc-btn--butter"
                  onClick={() => switchTab('signin')}
                >
                  Switch to Sign In
                </button>
              )}
            </div>
          )}

          <div style={{ marginTop: 6, display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="sc-btn sc-btn--ghost" onClick={closeLoginModal}>
              Explore First
            </button>
            <button type="submit" className="sc-btn sc-btn--primary" disabled={busy}>
              {busy
                ? tab === 'signin'
                  ? 'Signing in…'
                  : 'Registering…'
                : tab === 'signin'
                ? 'Sign In'
                : 'Register & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

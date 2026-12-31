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
    player,
    loginModalState,
    closeLoginModal,
    registerPlayer,
    isSupabaseConfigured,
    allowedDomain,
  } = useAuth();

  const [fullName, setFullName] = useState(player?.name || '');
  const [rollNumber, setRollNumber] = useState(player?.roll_no || '');
  const [email, setEmail] = useState(player?.email || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const errs = {};
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const normRoll = normalizeRollNumber(rollNumber);
    const normEmail = normalizeEmail(email);

    if (cleanName.length < 2 || cleanName.length > 100) {
      errs.fullName = 'Please enter your full name (2–100 characters).';
    }
    if (!isValidRollNumber(normRoll)) {
      errs.rollNumber = 'Please enter a valid college roll number (e.g., 22CSE001).';
    }
    if (!normEmail) {
      errs.email = 'College email address is required.';
    } else if (!isEligibleCollegeEmail(normEmail)) {
      errs.email = `Only email addresses ending in ${allowedDomain} are allowed.`;
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    if (!isSupabaseConfigured) {
      setErrorMessage(
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env and restart the dev server.'
      );
      return;
    }

    setBusy(true);
    try {
      await registerPlayer({
        name: cleanName,
        rollNo: normRoll,
        email: normEmail,
      });
    } catch (err) {
      setErrorMessage(err?.message || 'Could not save participant details.');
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
          aria-label="Close registration modal"
        >
          <CloseIcon size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 36 }}>
          <ShieldIcon size={26} />
          <h2 id="login-modal-title" style={{ fontSize: '1.55rem' }}>
            Participant Details
          </h2>
        </div>

        <p style={{ marginTop: 8, color: 'var(--ink-700)', fontSize: '0.94rem' }}>
          {loginModalState.reason ||
            `Enter your details to record your first official score. Duplicate emails and roll numbers are not allowed — you can replay anytime for practice!`}
        </p>

        <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'grid', gap: 12 }} noValidate>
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

          <div>
            <label htmlFor="reg-roll" className="field-label">
              College Roll Number *
            </label>
            <input
              id="reg-roll"
              type="text"
              className="field-input"
              placeholder="e.g., 22CSE001"
              maxLength={25}
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
            />
            {fieldErrors.rollNumber && <div className="field-error">{fieldErrors.rollNumber}</div>}
          </div>

          <div>
            <label htmlFor="reg-email" className="field-label">
              College Email Address *
            </label>
            <input
              id="reg-email"
              type="email"
              className="field-input"
              placeholder={`yourname${allowedDomain}`}
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
          </div>

          <div className="checkout-notice checkout-notice--info">
            You can play as many times as you like, and <strong>only your first score</strong> is officially saved.
          </div>

          {errorMessage && (
            <div className="checkout-notice checkout-notice--warn">{errorMessage}</div>
          )}

          <div style={{ marginTop: 6, display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="sc-btn sc-btn--ghost" onClick={closeLoginModal}>
              Explore First
            </button>
            <button type="submit" className="sc-btn sc-btn--primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

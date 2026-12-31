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
    requestRegisterOtp,
    completeRegisterOtp,
    requestSignInOtp,
    completeSignInOtp,
    isFirebaseConfigured,
    allowedDomain,
  } = useAuth();

  const [tab, setTab] = useState('register'); // 'register' | 'signin'
  const [step, setStep] = useState('form'); // 'form' | 'otp'
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!loginModalState.open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeLoginModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loginModalState.open, closeLoginModal]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (!loginModalState.open) return null;

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setStep('form');
    setOtp('');
    setFieldErrors({});
    setErrorMessage('');
    setStatusMessage('');
  };

  const handleRequestOtp = async (e) => {
    e?.preventDefault?.();
    setErrorMessage('');
    setStatusMessage('');
    const errs = {};
    const normEmail = normalizeEmail(email);
    const normRoll = normalizeRollNumber(rollNumber);

    if (tab === 'register') {
      if (fullName.trim().length < 2 || fullName.trim().length > 100) {
        errs.fullName = 'Enter your full name (2–100 characters).';
      }
      if (!isValidRollNumber(normRoll)) {
        errs.rollNumber = 'Enter a valid college roll number (e.g., 22CSE001).';
      }
    }
    if (!normEmail) {
      errs.email = 'College email address is required.';
    } else if (!isEligibleCollegeEmail(normEmail)) {
      errs.email = `Only valid email addresses ending in ${allowedDomain} are accepted.`;
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    if (!isFirebaseConfigured) {
      setErrorMessage(
        'Email OTP backend is not configured yet. Connect Firebase and SMTP secrets to send live verification codes.'
      );
      return;
    }

    setBusy(true);
    try {
      const res =
        tab === 'register'
          ? await requestRegisterOtp({
              fullName: fullName.trim(),
              rollNumber: normRoll,
              email: normEmail,
            })
          : await requestSignInOtp({ email: normEmail });

      setEmail(normEmail);
      setRollNumber(normRoll);
      setStep('otp');
      setCooldown(45);
      setStatusMessage(res?.message || `Verification code sent to ${normEmail}.`);
    } catch (err) {
      setErrorMessage(err?.message || 'Could not send verification code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMessage('Please enter the 6-digit numeric verification code.');
      return;
    }

    setBusy(true);
    try {
      if (tab === 'register') {
        await completeRegisterOtp({ email: normalizeEmail(email), otp: cleanOtp });
      } else {
        await completeSignInOtp({ email: normalizeEmail(email), otp: cleanOtp });
      }
      setStep('form');
      setOtp('');
      setStatusMessage('');
    } catch (err) {
      setErrorMessage(err?.message || 'Verification failed. Check the code and try again.');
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
        style={{ maxWidth: 510 }}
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
            {tab === 'register' ? 'Participant Registration' : 'Participant Sign-In'}
          </h2>
        </div>

        <p style={{ marginTop: 8, color: 'var(--ink-700)', fontSize: '0.94rem' }}>
          {loginModalState.reason ||
            `Verify ownership of your ${allowedDomain} college email with a one-time code (OTP). Your basket is preserved throughout.`}
        </p>

        {/* Mode Switcher */}
        <div className="aisle-tabs" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`aisle-tab ${tab === 'register' ? 'aisle-tab--active' : ''}`}
            onClick={() => switchTab('register')}
          >
            New Participant
          </button>
          <button
            type="button"
            className={`aisle-tab ${tab === 'signin' ? 'aisle-tab--active' : ''}`}
            onClick={() => switchTab('signin')}
          >
            Already Registered
          </button>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleRequestOtp} style={{ marginTop: 16, display: 'grid', gap: 12 }} noValidate>
            {tab === 'register' && (
              <>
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
                  {fieldErrors.fullName && (
                    <div className="field-error">{fieldErrors.fullName}</div>
                  )}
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
                  {fieldErrors.rollNumber && (
                    <div className="field-error">{fieldErrors.rollNumber}</div>
                  )}
                </div>
              </>
            )}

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
              {fieldErrors.email && (
                <div className="field-error">{fieldErrors.email}</div>
              )}
            </div>

            {errorMessage && (
              <div className="checkout-notice checkout-notice--warn">{errorMessage}</div>
            )}

            {!isFirebaseConfigured && (
              <div className="checkout-notice checkout-notice--info">
                Backend setup required: configure Firebase &amp; SMTP secrets (see <code>DEPLOYMENT.md</code>) to send live email OTP codes.
              </div>
            )}

            <div style={{ marginTop: 6, display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="sc-btn sc-btn--ghost"
                onClick={closeLoginModal}
              >
                Explore First
              </button>
              <button
                type="submit"
                className="sc-btn sc-btn--primary"
                disabled={busy}
              >
                {busy ? 'Sending OTP…' : 'Send Verification OTP'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} style={{ marginTop: 16, display: 'grid', gap: 12 }}>
            {statusMessage && (
              <div className="checkout-notice checkout-notice--ok">{statusMessage}</div>
            )}

            <div>
              <label htmlFor="reg-otp" className="field-label">
                6-Digit Verification Code (sent to {email})
              </label>
              <input
                id="reg-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="field-input otp-input"
                placeholder="000000"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoFocus
              />
            </div>

            {errorMessage && (
              <div className="checkout-notice checkout-notice--warn">{errorMessage}</div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              <button
                type="button"
                className="sc-btn sc-btn--sm sc-btn--ghost"
                onClick={() => {
                  setStep('form');
                  setOtp('');
                  setErrorMessage('');
                }}
              >
                Change email
              </button>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="sc-btn sc-btn--sm"
                  disabled={busy || cooldown > 0}
                  onClick={handleRequestOtp}
                >
                  {cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend OTP'}
                </button>
                <button
                  type="submit"
                  className="sc-btn sc-btn--primary"
                  disabled={busy || otp.length !== 6}
                >
                  {busy ? 'Verifying…' : 'Verify & Continue'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

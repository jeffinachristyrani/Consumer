import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signOut } from 'firebase/auth';
import { ALLOWED_EMAIL_DOMAIN, auth, isFirebaseConfigured } from '../services/firebase';
import {
  apiRequestAdminOtp,
  apiRequestLoginOtp,
  apiRequestRegistrationOtp,
  apiVerifyAdminOtp,
  apiVerifyLoginOtp,
  apiVerifyRegistrationOtp,
  fetchMyProfile,
  fetchMySubmission,
  verifyAdminClaimOnServer,
} from '../services/submissionService';
import { AuthContext, isEligibleCollegeEmail, normalizeEmail } from './authStore';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [existingSubmission, setExistingSubmission] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [authError, setAuthError] = useState('');
  const [loginModalState, setLoginModalState] = useState({
    open: false,
    mode: 'register',
    reason: '',
    onSuccess: null,
  });

  const hydrateUser = useCallback(async (firebaseUser) => {
    if (!firebaseUser) {
      setUser(null);
      setProfile(null);
      setExistingSubmission(null);
      setIsAdmin(false);
      return { ok: false };
    }

    const tokenResult = await firebaseUser.getIdTokenResult(true);
    const emailLower = normalizeEmail(tokenResult.claims?.email || firebaseUser.email);
    const verified = tokenResult.claims?.email_verified === true || firebaseUser.emailVerified === true;
    const hasAdminClaim =
      verified && tokenResult.claims?.admin === true && tokenResult.claims?.role === 'admin';

    if (!hasAdminClaim && (!verified || !isEligibleCollegeEmail(emailLower))) {
      await signOut(auth);
      setUser(null);
      setProfile(null);
      setExistingSubmission(null);
      setIsAdmin(false);
      const msg = `Only verified college accounts ending in ${ALLOWED_EMAIL_DOMAIN} are allowed.`;
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    setUser(firebaseUser);
    setAuthError('');

    if (hasAdminClaim) {
      try {
        await verifyAdminClaimOnServer();
        setIsAdmin(true);
      } catch {
        setIsAdmin(false);
      }
    } else {
      setIsAdmin(false);
    }

    if (isEligibleCollegeEmail(emailLower)) {
      try {
        const myProfile = await fetchMyProfile(firebaseUser.uid);
        setProfile(myProfile);
        if (myProfile?.hasSubmitted) {
          const sub = await fetchMySubmission(firebaseUser.uid);
          setExistingSubmission(sub);
        } else {
          setExistingSubmission(null);
        }
      } catch {
        setProfile(null);
      }
    }

    return { ok: true, isAdmin: hasAdminClaim, user: firebaseUser };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return undefined;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      try {
        await hydrateUser(fbUser);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, [hydrateUser]);

  const finishCustomTokenSignIn = useCallback(
    async (customToken) => {
      const cred = await signInWithCustomToken(auth, customToken);
      const res = await hydrateUser(cred.user);
      if (res.ok) {
        const cb = loginModalState.onSuccess;
        setLoginModalState({ open: false, mode: 'register', reason: '', onSuccess: null });
        if (typeof cb === 'function') cb(res.user);
      }
      return res;
    },
    [hydrateUser, loginModalState.onSuccess]
  );

  const requestRegisterOtp = useCallback(async ({ fullName, rollNumber, email }) => {
    setAuthError('');
    return apiRequestRegistrationOtp({ fullName, rollNumber, email });
  }, []);

  const completeRegisterOtp = useCallback(
    async ({ email, otp }) => {
      setAuthError('');
      const data = await apiVerifyRegistrationOtp({ email, otp });
      return finishCustomTokenSignIn(data.customToken);
    },
    [finishCustomTokenSignIn]
  );

  const requestSignInOtp = useCallback(async ({ email }) => {
    setAuthError('');
    return apiRequestLoginOtp({ email });
  }, []);

  const completeSignInOtp = useCallback(
    async ({ email, otp }) => {
      setAuthError('');
      const data = await apiVerifyLoginOtp({ email, otp });
      return finishCustomTokenSignIn(data.customToken);
    },
    [finishCustomTokenSignIn]
  );

  const requestAdminSignInOtp = useCallback(async ({ email }) => {
    setAuthError('');
    return apiRequestAdminOtp({ email });
  }, []);

  const completeAdminSignInOtp = useCallback(
    async ({ email, otp }) => {
      setAuthError('');
      const data = await apiVerifyAdminOtp({ email, otp });
      return finishCustomTokenSignIn(data.customToken);
    },
    [finishCustomTokenSignIn]
  );

  const logout = useCallback(async () => {
    if (auth) await signOut(auth);
    setUser(null);
    setProfile(null);
    setExistingSubmission(null);
    setIsAdmin(false);
    setAuthError('');
  }, []);

  const refreshSubmissionStatus = useCallback(
    async (receipt) => {
      if (receipt) {
        setExistingSubmission(receipt);
        setProfile((prev) => ({
          ...(prev || {}),
          hasSubmitted: true,
          participationStatus: 'Submitted',
          officialSubmissionId: receipt.submissionId,
        }));
        return;
      }
      if (user && isFirebaseConfigured) {
        const sub = await fetchMySubmission(user.uid);
        setExistingSubmission(sub);
        if (sub) {
          setProfile((prev) => ({
            ...(prev || {}),
            hasSubmitted: true,
            participationStatus: 'Submitted',
            officialSubmissionId: sub.submissionId,
          }));
        }
      }
    },
    [user]
  );

  const openLoginModal = useCallback(
    ({ mode = 'register', reason = '', onSuccess = null } = {}) => {
      setAuthError('');
      setLoginModalState({ open: true, mode, reason, onSuccess });
    },
    []
  );

  const closeLoginModal = useCallback(() => {
    setLoginModalState({ open: false, mode: 'register', reason: '', onSuccess: null });
  }, []);

  const value = {
    user,
    profile,
    existingSubmission,
    isAdmin,
    loading,
    authError,
    isFirebaseConfigured,
    allowedDomain: ALLOWED_EMAIL_DOMAIN,
    requestRegisterOtp,
    completeRegisterOtp,
    requestSignInOtp,
    completeSignInOtp,
    requestAdminSignInOtp,
    completeAdminSignInOtp,
    logout,
    openLoginModal,
    closeLoginModal,
    loginModalState,
    refreshSubmissionStatus,
    clearAuthError: () => setAuthError(''),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * SMART CART — Firebase Client SDK Configuration
 *
 * Authentication: Email OTP verification + Firebase Custom Tokens (NO Google Login).
 * Services:
 *  - Firebase Authentication (custom token sessions from verified OTP)
 *  - Cloud Firestore (persistent progress, public top-5 leaderboard, admin data)
 *  - Cloud Functions (OTP, atomic registration, validation, scoring & admin APIs)
 *
 * Hosting: Vercel.
 */

import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

export const ALLOWED_EMAIL_DOMAIN = '@mepcoeng.ac.in';
export const ADMIN_EMAIL_PLACEHOLDER = 'YOUR_ADMIN_EMAIL@mepcoeng.ac.in';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.authDomain &&
    firebaseConfig.appId &&
    !firebaseConfig.apiKey.startsWith('your_')
);

let app = null;
let auth = null;
let db = null;
let functions = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  functions = getFunctions(app);

  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
}

export { app, auth, db, functions };

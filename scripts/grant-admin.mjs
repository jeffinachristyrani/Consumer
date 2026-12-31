/**
 * SMART CART — Grant / Revoke Firebase Admin Custom Claim
 *
 * Usage:
 *   Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase Admin SDK service-account JSON, then:
 *     node scripts/grant-admin.mjs YOUR_ADMIN_EMAIL@mepcoeng.ac.in
 *
 * To revoke:
 *     node scripts/grant-admin.mjs YOUR_ADMIN_EMAIL@mepcoeng.ac.in --revoke
 */

import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const targetEmail = (process.argv[2] || '').trim().toLowerCase();
const revoke = process.argv.includes('--revoke');

if (!targetEmail || !targetEmail.includes('@')) {
  console.error('Usage: node scripts/grant-admin.mjs YOUR_ADMIN_EMAIL@mepcoeng.ac.in [--revoke]');
  process.exit(1);
}

initializeApp({ credential: applicationDefault() });

const auth = getAuth();
let user;
try {
  user = await auth.getUserByEmail(targetEmail);
} catch {
  user = await auth.createUser({
    email: targetEmail,
    emailVerified: true,
    displayName: 'SMART CART Admin',
  });
}

await auth.setCustomUserClaims(
  user.uid,
  revoke ? { admin: false, role: 'participant' } : { admin: true, role: 'admin' }
);

console.log(
  revoke
    ? `Revoked admin claim for ${targetEmail} (uid=${user.uid})`
    : `Granted { admin: true, role: 'admin' } to ${targetEmail} (uid=${user.uid})`
);
console.log('The admin must sign out and sign back in on /admin to refresh their ID token.');

# SMART CART — Deployment, Environment Variables & Firebase Setup

## Architecture Summary

- **Frontend**: React + Vite (JSX + CSS), deployed on **Vercel**.
- **Authentication**: **Email OTP Verification** via Firebase Cloud Functions + Firebase Custom Tokens (**no Google Sign-In**).
- **Database**: **Cloud Firestore** (persistent participants, progress, submissions, sanitized top-5 public leaderboard, private answer key, configurable mission/scoring rules).
- **Backend / API**: **Firebase Cloud Functions (v2)** for OTP issuance/verification, rate limiting, atomic uniqueness locks (email + roll number), server-owned completion timers, server-side points calculation, duplicate submission locks, and admin dashboard queries.
- **Security**: [firestore.rules](firestore.rules) + [firestore.indexes.json](firestore.indexes.json).

---

## 1. Frontend Environment Variables (`.env.local` & Vercel)

Copy `.env.example` to `.env.local` (and add the same keys in **Vercel → Project Settings → Environment Variables**):

| Variable | Description |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase web app API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | `<project-id>.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase web app ID |
| `VITE_USE_FIREBASE_EMULATORS` | Set `false` in production (`true` for local emulator testing) |

> **Never** place SMTP passwords, `OTP_SECRET`, `ADMIN_EMAILS`, or Firebase Admin SDK service-account keys in Vite or Vercel frontend environment variables.

---

## 2. Firebase Cloud Functions Secrets

Set these secrets in Firebase before deploying functions:

```powershell
cd functions
npm install
cd ..

firebase functions:secrets:set OTP_SECRET      # Strong random 32+ char string
firebase functions:secrets:set SMTP_HOST       # e.g., smtp.gmail.com
firebase functions:secrets:set SMTP_PORT       # e.g., 587
firebase functions:secrets:set SMTP_USER       # Sender email / SMTP username
firebase functions:secrets:set SMTP_PASS       # SMTP app password / API key
firebase functions:secrets:set SMTP_FROM       # e.g., SMART CART <noreply@yourdomain.com>
firebase functions:secrets:set ADMIN_EMAILS    # Comma-separated, e.g. YOUR_ADMIN_EMAIL@mepcoeng.ac.in
```

---

## 3. Deploy Firestore Rules, Indexes & Cloud Functions

```powershell
firebase login
firebase use <YOUR_FIREBASE_PROJECT_ID>
firebase deploy --only firestore:rules,firestore:indexes,functions
```

---

## 4. Seed Mission Config, Scoring Rules & Private Answer Key

Download a Firebase Admin SDK service-account JSON and save it **outside this repository**, then run:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\secrets\smart-cart-service-account.json"
node scripts/seed-firebase.mjs
```

This writes:
- `/config/default` — configurable mission items, budget (`₹1,500`), scoring weights, internal `gameDate` (`2027-01-15`).
- `/private/answerKey` — protected answer key & authoritative prices (blocked from all client reads/writes by `firestore.rules`).

---

## 5. Granting Administrator Access (`/admin`)

1. Add the email to `ADMIN_EMAILS` secret (Step 2) so the Admin Email OTP flow accepts it.
2. Optionally pre-grant custom claims immediately with:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\secrets\smart-cart-service-account.json"
node scripts/grant-admin.mjs YOUR_ADMIN_EMAIL@mepcoeng.ac.in
```

3. Visit `/admin`, enter your authorised email, verify the 6-digit OTP sent to your inbox, and access the Overview, Complete Leaderboard, Participants, Submissions audit, and **Export Complete Excel** reports.

Participants can never assign themselves administrator roles.

---

## 6. Vercel Frontend Deployment

1. Push this repo to GitHub (verify `scripts/private/` and `.env.local` are ignored via `.gitignore`).
2. Import the repository in **Vercel** (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Add all `VITE_FIREBASE_*` environment variables.
4. `vercel.json` handles SPA rewrites so `/shop`, `/leaderboard`, and `/admin` refresh cleanly.

---

## 7. Local Checks & Automated Tests

```powershell
npm test        # Runs tests/smart-cart-logic.test.mjs (core logic, OTP, scoring, ranking, races)
npm run lint    # ESLint
npm run build   # Vite production build
```

> **Production Readiness Checklist (Required Before Live Event)**
> - Deploy `firestore.rules`, `firestore.indexes.json`, and `functions/` to a live Firebase project (requires Blaze plan for Cloud Functions + outbound SMTP).
> - Run `scripts/seed-firebase.mjs` and verify SMTP OTP delivery to an actual `@mepcoeng.ac.in` inbox.
> - Test end-to-end with the Firebase Emulator Suite (`firebase emulators:start`) before opening registration to students.

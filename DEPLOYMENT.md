# MessMate — Firebase & Vercel Deployment Guide

## 1. Environment Variables (Server-Side Only)

Configure these secrets in your hosting provider (Vercel Project Settings → Environment Variables, or AI Studio Settings → Secrets). **Never prefix them with `VITE_` or commit them to Git.**

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini API key used strictly on the server for `gemini-2.5-flash` insights (`/api/admin/insights`). |
| `ADMIN_PIN` | Kitchen & Surplus Admin PIN (4–12 characters) verified strictly on `/api/admin/auth/login`. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Optional JSON string of your Firebase service account for Firestore persistence on serverless deployments. |
| `APP_URL` | Your deployed application URL. |

> **Preview convenience:** If `ADMIN_PIN` is unset when running locally or in preview, MessMate presents a one-time **Set First-Run Kitchen Admin PIN** screen and hashes the chosen PIN with `scrypt`. Setting `ADMIN_PIN` in the environment overrides it immediately.

---

## 2. Firebase Setup & Rules Deployment

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/) and enable **Cloud Firestore**.
2. Generate a **Service Account** key under *Project Settings → Service accounts → Generate new private key* and paste the minified JSON into `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Install the Firebase CLI and deploy the included `firestore.rules`:

```bash
npm install -g firebase-tools
firebase login
firebase init firestore
firebase deploy --only firestore:rules
```

The included `firestore.rules` enforces:
- Deterministic poll document IDs (`${date}_${meal}_${rollNumber}`) with create-only duplicate blocking.
- Zero public read access to student roll numbers in `/polls`.
- Public read-only access to `/dailySummaries` and `/surplus`, while all admin mutations remain restricted to server-side `/api/admin/*` routes.

---

## 3. Vercel Deployment Steps

1. Push this repository to GitHub (verify `.env` and `data/` remain ignored by `.gitignore`).
2. Import the repository in [Vercel](https://vercel.com/new).
3. Set Build Command to `npm run build` and Output Directory to `dist`.
4. Add `GEMINI_API_KEY`, `ADMIN_PIN`, and `FIREBASE_SERVICE_ACCOUNT_JSON` under **Environment Variables**.
5. Deploy and verify:
   - Submit a test Student Poll and confirm duplicate prevention on a second identical submission.
   - Unlock Kitchen Dashboard using `ADMIN_PIN`, test the 500-student Demo Seed/Clear buttons, and verify Gemini AI Insights and Surplus Food status updates.

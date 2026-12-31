# Vercel Deployment Guide (JARVIS Web)

Update your existing Vercel project so it builds the standalone `web/` directory (NOT the Android Gradle root).

## 1. Vercel Project Settings
Go to **Vercel Dashboard → Your Project → Settings → General / Build & Development Settings**:
- **Framework Preset:** `Vite`
- **Root Directory:** `web`
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

*(These are also declared in `web/vercel.json` along with SPA rewrites that keep `/api/*` serverless routes working.)*

## 2. Environment Variables (Vercel → Settings → Environment Variables)
Never commit real secrets to GitHub.

### Client-side Firebase config (existing project `gen-lang-client-0599956093`)
- `VITE_FIREBASE_API_KEY` — Web API key from Firebase Console → Project Settings → Web App
- `VITE_FIREBASE_AUTH_DOMAIN` — `gen-lang-client-0599956093.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID` — `gen-lang-client-0599956093`
- `VITE_FIREBASE_STORAGE_BUCKET` — `gen-lang-client-0599956093.firebasestorage.app`
- `VITE_FIREBASE_MESSAGING_SENDER_ID` — `992149417896`
- `VITE_FIREBASE_APP_ID` — Web App ID from Firebase Console
- `VITE_FIREBASE_DATABASE_ID` — `ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc`

### One-Time Backend Vault Secrets (Required ONCE for Built-In "MY AI API KEYS")
Personal user keys for Gemini, OpenAI, Claude, and Custom providers are saved inside **Settings → AI Providers & Settings → MY AI API KEYS** — **no Vercel redeployment or env var edits are needed per user key.**

Add these two master secrets **once** in Vercel → Settings → Environment Variables:
- `CREDENTIAL_ENCRYPTION_KEY` — 32-byte key generated once via:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin service account JSON for project `gen-lang-client-0599956093` (used strictly on the server to verify Firebase ID tokens and read/write the client-locked `/users/{uid}/aiCredentials` collection).
- `FIREBASE_DATABASE_ID` — `ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc`

### Optional Admin Fallback Provider Keys (NOT required when users save their own keys)
- `GEMINI_API_KEY` *(optional default fallback)*
- `OPENAI_API_KEY` *(optional fallback)*
- `ANTHROPIC_API_KEY` *(optional fallback)*
- `CUSTOM_AI_BASE_URL` / `CUSTOM_AI_API_KEY` / `CUSTOM_AI_MODEL` *(optional fallback)*

Also add your Vercel domain (`https://<your-app>.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works.

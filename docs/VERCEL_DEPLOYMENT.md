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

### Server-side AI Keys (used ONLY inside `/api/ai/chat`, never sent to browser)
- `GEMINI_API_KEY` *(default provider)*
- `OPENAI_API_KEY` *(optional)*
- `ANTHROPIC_API_KEY` *(optional)*
- `CUSTOM_AI_BASE_URL` *(optional `https://...` OpenAI-compatible URL)*
- `CUSTOM_AI_API_KEY` *(optional)*
- `CUSTOM_AI_MODEL` *(optional)*

Also add your Vercel domain (`https://<your-app>.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works.

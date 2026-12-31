# JARVIS Web Command Center (`web/`)

Standalone React + TypeScript + Vite web application designed for **Vercel**.

## Vercel Settings
- **Framework Preset:** Vite
- **Root Directory:** `web`
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

## Environment Variables
Copy `.env.example` to `.env.local` for local dev, or add them in Vercel → Project Settings → Environment Variables:
- Client-side Firebase config: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, etc. (reusing existing project `gen-lang-client-0599956093` and database `ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc`).
- Server-side AI keys (used **only** inside `/api/ai/chat`, never exposed to the browser): `GEMINI_API_KEY` (default), `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `CUSTOM_AI_BASE_URL`, `CUSTOM_AI_API_KEY`.
- **No Ollama** is used or supported.

## Local Commands
```bash
npm install
npm run build
npm run preview
```

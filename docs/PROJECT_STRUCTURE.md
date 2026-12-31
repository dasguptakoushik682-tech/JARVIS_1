# JARVIS Triple-Platform Project Structure

Owner: **Koushik**  
Default Location: **Siliguri, West Bengal, India**  
Default AI Provider: **Google Gemini** (No Ollama anywhere)  
Cloud Backend: Existing Firebase Project `gen-lang-client-0599956093` (DB: `ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc`)

```text
jarvis/
├── app/                     # PRESERVED native Android Kotlin + Jetpack Compose app
│   ├── build.gradle.kts
│   ├── google-services.json
│   └── src/main/java/com/example/
├── gradle/                  # PRESERVED Gradle version catalog & wrapper
├── gradlew
├── settings.gradle.kts
├── build.gradle.kts
├── firebase.json            # Firestore rules config (single DB)
├── firestore.rules          # Security rules (Android + devices + deviceCommands + preferences)
├── firestore.test.js        # Emulator rules test suite
├── firebase-blueprint.json  # Schema blueprint
├── shared/                  # Canonical cross-platform TypeScript & JSON contracts
│   ├── types.ts
│   ├── themes.ts
│   └── command-schema.json
├── web/                     # Standalone Vercel-hosted React + TypeScript + Vite app
│   ├── api/
│   │   ├── ai/chat.ts       # Serverless AI proxy (Gemini default, OpenAI, Claude, Custom HTTPS)
│   │   └── markets.ts       # Serverless Yahoo Finance delayed market proxy
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/AiCore.tsx
│   │   ├── services/{firebase,voice,weatherMarket}.ts
│   │   ├── shared/{types,themes}.ts   # Self-contained mirror for Vercel Root Directory=web
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── styles.css
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vercel.json
│   ├── vite.config.ts
│   ├── .env.example
│   └── README.md
├── desktop/                 # Windows 11 Electron + React + TypeScript desktop app
│   ├── electron/{main,preload}.ts
│   ├── src/{App,main}.tsx
│   ├── src/styles.css
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.electron.json
│   └── vite.config.ts
├── windows-agent/           # Local Python 3.11+ Windows 11 automation backend
│   ├── server.py            # FastAPI server (127.0.0.1:8765, Bearer token auth)
│   ├── validator.py         # Strict allowlist, confirmation gates, path containment
│   ├── handlers.py          # Native Windows APIs (pycaw, pywin32, pyautogui, playwright, etc.)
│   ├── test_agent.py        # Validator & security unit tests
│   ├── requirements.txt
│   ├── .env.example
│   └── README.md
└── docs/
    ├── PROJECT_STRUCTURE.md
    ├── VERCEL_DEPLOYMENT.md
    ├── WINDOWS_BUILD.md
    ├── ANDROID_BUILD.md
    └── TESTING_REPORT.md
```

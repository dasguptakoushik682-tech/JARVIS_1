# Android Build Guide (Preserved Native App)

The existing native Android Kotlin + Jetpack Compose application remains untouched at the repository root (`app/`, `gradle/`, `settings.gradle.kts`, `build.gradle.kts`).

## Key Details
- **App Name:** `JARVIS`
- **Application ID:** `com.aistudio.jarvis.kshqvr`
- **Firebase Project:** `gen-lang-client-0599956093`
- **Firestore Database ID:** `ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc`
- **AI Default:** Google Gemini via Firebase AI Logic + App Check (no API key needed)
- **Local Key Vault:** Optional OpenAI / Claude / Custom HTTPS keys and Windows pairing token encrypted via Android Keystore AES-256-GCM

## Build Commands
```bash
# Debug APK
./gradlew :app:assembleDebug

# Release App Bundle (requires upload keystore env vars)
./gradlew :app:bundleRelease
```

## Distribution
- In Google AI Studio, export the APK/AAB via the settings menu or push to GitHub and open in Android Studio.

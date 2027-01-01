# Interview Coach for Android

Android app for Interview Coach, built with React Native (bare, TypeScript) and
Kotlin native modules. This build has the core coach and practice flow on a phone.
The desktop Electron app stays in the repository root. This folder does not change it.

## What is in this build

- `src/shared/` is based on the desktop `src/shared/*.ts` files from desktop commit
  `d3da15ec904f9f503d49066b4fc73f64b0dc2c66`, with small Android additions:
  `PRACTICE_MAX_MS` and `reachedPracticeLimit` in `practice.ts`, and
  `questionFromLines` in `questions.ts`.
- **Coach tab**: live transcript and three grounded answer bullets from Groq. The
  source can be the phone microphone or other-app audio (Android 10+ with the
  system screen-capture consent). It detects a question with the shared rules,
  waits 900 ms, and has **Answer now**. It shows full error messages and hints.
- **Practice tab**: built-in questions, record with the microphone, timer against
  the 2-minute target, transcript, four Groq scores, one improvement, one
  follow-up question, **Practice this follow-up**, and local history.
- **History tab**: newest 50 sessions, delete one or clear all.
- **Settings tab**: Deepgram key, Groq key, and CV text.
- **License tab**: 14-day trial on first launch and offline Ed25519 license keys,
  same token format and public key as the desktop app. Listening and practice are
  blocked when the trial ends and no valid key is saved.
- `android/app/src/main/java/com/interviewcoachprobe/SecureStoreModule.kt`: keys,
  CV, license token and practice history are stored in one encrypted value per
  key, with an AES-256-GCM key held by Android Keystore.
- `src/probe/deepgram-url.ts` builds the Deepgram URL with the shared keyterms and
  settings, the same as the desktop `openDeepgram`.
- `android/app/src/main/java/com/interviewcoachprobe/AudioProbeModule.kt` records
  16 kHz mono PCM with `AudioRecord` and sends it to Deepgram over a WebSocket from
  Kotlin. Audio never goes over the JS bridge. JS gets state, transcript and level
  events only.
- Two audio sources:
  - **Microphone (your voice)**: the phone microphone.
  - **Other-app audio**: `AudioPlaybackCapture` (Android 10+) after the user
    accepts the system MediaProjection consent dialog. It requests media, game and
    unknown usage only. Phone call audio is not requested and Android blocks it.
    Many apps also block capture of their own audio (for example some meeting apps).
    If the meeting runs on the phone, use speaker mode plus **Microphone**.

Limits of this build:

- Answer bullets arrive all at once from Groq, not word by word.
- CV is pasted as text. PDF/DOCX file import and on-device OCR are not built yet.
- No reconnect or audio queue across Deepgram drops yet.
- No floating overlay, quick settings tile or folder sync yet. The app must stay in
  front while it listens; the screen stays on.
- Transcript and audio stay in memory only and are never saved.
- Keys, CV, license and practice history stay on the phone only.

## Requirements for a local build

- Node 22.11 or newer
- JDK 17
- Android SDK with platform `android-37.0`, build tools `37.0.0`, platform tools
- A phone with Android 10+ (API 29+). This is the minimum required version.

## Install on a phone (no build needed)

A ready-to-install release APK is published here:

https://github.com/Abdulroqeeb19/interview-coach/releases/tag/v0.2.0

Download `app-release.apk` (about 24 MB) on the phone, then:

1. Open the downloaded file in Chrome or your file manager.
2. If Android asks, allow that app to install unknown apps.
3. Tap **Install**.
4. If nothing happens, unzip is not needed: the file is already an APK. Try
   opening it from the **Files** app instead of Chrome.
5. If it still fails, connect the phone to a computer and run:
   `adb install -r app-release.apk`

The APK needs Android 10 or newer.

## Build and install (debug APK)

```bash
cd mobile
npm ci
npm run typecheck
npm test
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Build for a phone without Metro (bundles the JS; signed with the debug key, not
for release to users):

```bash
cd mobile/android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

The APK is at `mobile/android/app/build/outputs/apk/release/app-release.apk`.

The release build uses R8 to shrink code and resources, and includes only the
`armeabi-v7a` and `arm64-v8a` phone CPU types.

## Release signing and version

The release build fails when the release key is not set, so a debug-signed APK is
never named as a release. Debug builds still use the debug keystore. To make a real
release key once:

```bash
keytool -genkeypair -v -keystore interview-coach-release.keystore \
  -alias interview-coach -keyalg RSA -keysize 2048 -validity 10000
```

Keep the keystore file and its passwords outside this repository. Add these lines
to `~/.gradle/gradle.properties`, or set the same names as environment variables:

```properties
INTERVIEWCOACH_RELEASE_STORE_FILE=/absolute/path/interview-coach-release.keystore
INTERVIEWCOACH_RELEASE_STORE_PASSWORD=your-store-password
INTERVIEWCOACH_RELEASE_KEY_ALIAS=interview-coach
INTERVIEWCOACH_RELEASE_KEY_PASSWORD=your-key-password
```

The release build uses that key when the file exists. Keep the key file safe:
later updates must use the same key. Raise `versionCode` in
`android/app/build.gradle` for each release. The current version is `2`
(`0.2.0`).

For a debug build on a phone, the JS bundle needs the Metro server:
`npm start` in `mobile/`, then `adb reverse tcp:8081 tcp:8081`.
The CI workflow builds the same debug APK.

## CI

`.github/workflows/android.yml` runs on `ubuntu-latest`: npm ci, typecheck,
Vitest tests, and `./gradlew assembleDebug` (Gradle 9.4.1 via setup-gradle). It
uploads the debug APK as an artifact.

The branch includes `package-lock.json`, `gradle-wrapper.jar`, and all launcher
icons, so CI uses `npm ci` and `./gradlew`. It only runs when files under
`mobile/` or the workflow itself change, or on manual dispatch.

## Docs

- [docs/PHASE0-REPORT.md](docs/PHASE0-REPORT.md): Phase 0 results, checks and next steps.
- [docs/AUDIO-PROBE.md](docs/AUDIO-PROBE.md): what the probe tests and how to run it.
- [docs/DEVICE-SMOKE.md](docs/DEVICE-SMOKE.md): phone checklist.
- [docs/ANDROID-ARCHITECTURE.md](docs/ANDROID-ARCHITECTURE.md): the design (copy of
  the root `ANDROID-ARCHITECTURE.md`, updated with Phase 0 status).

# Interview Coach for Android

Android app for Interview Coach, built with React Native (bare, TypeScript) and
Kotlin native modules. **This build is the Phase 0 audio probe, not the full app.**

The desktop Electron app stays in the repository root. This folder does not change it.

## What is in this build (Phase 0)

- `src/shared/` is a copy of the desktop `src/shared/*.ts` files (including tests),
  copied unchanged from desktop commit `d3da15ec904f9f503d49066b4fc73f64b0dc2c66`.
- `src/probe/deepgram-url.ts` builds the Deepgram URL with the shared keyterms and
  settings, the same as the desktop `openDeepgram`.
- `android/app/src/main/java/com/interviewcoachprobe/AudioProbeModule.kt` records
  16 kHz mono PCM with `AudioRecord` and sends it to Deepgram over a WebSocket from
  Kotlin. Audio never goes over the JS bridge. JS gets state, transcript and level
  events only.
- Two sources can be tested on a phone:
  - **Test microphone**: the phone microphone.
  - **Test other-app audio**: `AudioPlaybackCapture` (Android 10+) after the user
    accepts the system MediaProjection consent dialog. It requests media, game and
    unknown usage only. Phone call audio is not requested and Android blocks it.
    Many apps also block capture of their own audio (for example some meeting apps).

Limits of the probe:

- No reconnect, no audio queue across reconnects, no foreground service for the
  microphone, no Keystore. Those come in the full app.
- The Deepgram key is held in memory only and is not logged or saved.
- Transcript and audio stay in memory only.

## Requirements for a local build

- Node 22.11 or newer
- JDK 17
- Android SDK with platform `android-37.0`, build tools `37.0.0`, platform tools
- A phone with Android 8.0+ (API 24+). Other-app audio capture needs Android 10+.

## Build and install (debug APK)

```bash
cd mobile
npm install
npm run typecheck
npm test
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

If `gradlew` says the wrapper jar is missing, install Gradle 9.4.1 and run
`gradle wrapper` once, or run `gradle assembleDebug` in `mobile/android`.

Build for a phone without Metro (bundles the JS; signed with the debug key, not
for release to users):

```bash
cd mobile/android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

The APK is at `mobile/android/app/build/outputs/apk/release/app-release.apk`.

For a debug build on a phone, the JS bundle needs the Metro server:
`npm start` in `mobile/`, then `adb reverse tcp:8081 tcp:8081`.
The CI workflow builds the same debug APK.

## CI

`.github/workflows/android.yml` runs on `ubuntu-latest`: npm install, typecheck,
Vitest tests, and `gradle assembleDebug` (Gradle 9.4.1 via setup-gradle). It
uploads the debug APK as an artifact.

The first commit of this branch does not include `package-lock.json` or
`gradle-wrapper.jar` (both too large for the commit tool), so the workflow uses
`npm install` and does not use `./gradlew`. It also omits the xxxhdpi icons and
the xxhdpi round icon; Android scales the smaller ones. It only runs when files
under `mobile/` or the workflow itself change, or on manual dispatch.

## Docs

- [docs/PHASE0-REPORT.md](docs/PHASE0-REPORT.md): Phase 0 results, checks and next steps.
- [docs/AUDIO-PROBE.md](docs/AUDIO-PROBE.md): what the probe tests and how to run it.
- [docs/DEVICE-SMOKE.md](docs/DEVICE-SMOKE.md): phone checklist.
- [docs/ANDROID-ARCHITECTURE.md](docs/ANDROID-ARCHITECTURE.md): the design (copy of
  the root `ANDROID-ARCHITECTURE.md`, updated with Phase 0 status).

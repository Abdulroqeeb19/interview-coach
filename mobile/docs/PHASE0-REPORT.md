# Phase 0 report: audio risk probe

Date: 2026-12-25
Desktop commit used for `src/shared`: `d3da15ec904f9f503d49066b4fc73f64b0dc2c66`

## What was built

- A small React Native (bare, TypeScript) app in `mobile/` with one screen:
  paste a Deepgram key, then test the microphone or other-app audio.
- `AudioProbeModule.kt` records 16 kHz mono PCM with `AudioRecord` and sends it to
  Deepgram over a WebSocket from Kotlin (OkHttp). Audio does not cross the JS bridge.
  JS receives state, level (dBFS) and transcript events only.
- Other-app audio uses `AudioPlaybackCaptureConfiguration` with `USAGE_MEDIA`,
  `USAGE_GAME` and `USAGE_UNKNOWN` only, after the system MediaProjection consent
  dialog. A minimal foreground service with type `mediaProjection` starts for
  Android 14+. The probe waits for the service to call `startForeground` before it
  calls `getMediaProjection` with the consent result.
- `src/shared/*.ts` is an unchanged copy of the desktop folder (checked with `diff`).
- Docs: `README.md`, `docs/AUDIO-PROBE.md`, `docs/DEVICE-SMOKE.md`,
  `docs/ANDROID-ARCHITECTURE.md` (same as the root doc).
- CI workflow: `.github/workflows/android.yml` (ubuntu-latest: npm ci,
  typecheck, Vitest, `./gradlew assembleDebug`, uploads the debug APK).

## Android tooling in the workspace

Nothing was preinstalled: no Java, no Gradle, no Android SDK, no `adb`.
This workspace has no sudo and no phone attached.

Installed locally into the home folder (no sudo):

- JDK 17 (`~/tools/jdk-17.0.21.1+2`)
- Android command-line tools and SDK (`~/Android/Sdk`): platform-tools,
  `platforms;android-37.0`, `build-tools;37.0.0`, NDK 28.2.13676358, CMake 3.22.1
- Gradle 9.4.1 through the project wrapper (`mobile/android/gradlew`)

## Checks run

| Check | Result |
| --- | --- |
| `npm run typecheck` in `mobile/` | Pass |
| `npm test` in `mobile/` (Vitest) | Pass: 12 files, 63 tests (all shared tests plus the Deepgram URL test) |
| `./gradlew assembleDebug --no-daemon` | Pass: `app-debug.apk` (120.7 MB, all ABIs) |
| `./gradlew assembleRelease --no-daemon` | Pass: `app-release.apk` (53.2 MB). It contains `assets/index.android.bundle`, so it runs on a phone without Metro. Signed with the debug keystore (test only, not for users). |
| APK badging (`aapt2 dump badging`) | Package `com.interviewcoachprobe`, version `0.1.0-phase0`, targetSdk 37, permissions INTERNET, RECORD_AUDIO, FOREGROUND_SERVICE, FOREGROUND_SERVICE_MEDIA_PROJECTION, POST_NOTIFICATIONS |
| `diff -rq src/shared mobile/src/shared` | No differences |
| Phone tests in `docs/DEVICE-SMOKE.md` | **Not run**: no phone or emulator in this workspace |

Build notes:

- The first Kotlin compile failed because React Native 0.89 uses
  `onActivityResult(activity: Activity, ...)` (non-null) and `currentActivity` is
  reached through `reactApplicationContext`. Fixed; the build then passed.
- `npm ci` is needed in `mobile/` before Gradle builds, because Gradle needs
  `node_modules/@react-native/gradle-plugin`.

## Answers to the Phase 0 questions

1. **Does the mic stream to Deepgram and return a transcript?**
   Not tested on a phone yet. The code and APK are ready. This needs one run of
   `docs/DEVICE-SMOKE.md` section 1 on a real phone with a Deepgram key.
2. **Does other-app audio capture work?**
   Not tested on a phone yet. Needs `docs/DEVICE-SMOKE.md` section 2 on a real
   phone with a meeting/video app playing on the speaker.
3. **What is blocked by Android (not fixable in code):**
   - Phone call audio cannot be captured. The probe never asks for
     `USAGE_VOICE_COMMUNICATION`.
   - Other apps can block playback capture (`allowAudioPlaybackCapture=false`);
     many meeting apps do. Such apps will give a silent level or an error.
   - The MediaProjection consent dialog appears each session. The user must accept
     it, so hands-free start of other-app capture is not possible.
   - `setContentProtection` has no Android equivalent. `FLAG_SECURE` protects only
     the app's own window. No overlay exists in Phase 0.
   - No global hotkeys, no tray, no open-at-login (Android has no equivalent;
     the full app uses a quick settings tile and notification actions).
4. **Installable APK:** `mobile/artifacts/InterviewCoachProbe-0.1.0-phase0.apk` (the release bundle build above). Install with `adb install -r InterviewCoachProbe-0.1.0-phase0.apk`.
5. **What is not verified:**
   - Real phone behavior (all of the above).
   - The GitHub Actions workflow result is tracked in the chat report. The branch now
     includes `package-lock.json` and `gradle-wrapper.jar`, so CI uses `npm ci`
     and `./gradlew assembleDebug`. Locally `npm ci` and `./gradlew assembleDebug`
     passed.

## Next steps (after you confirm)

1. Run the smoke checklist on a phone (sections 1 and 2). Record results in
   `docs/DEVICE-SMOKE.md`.
2. Decide the audio source based on the result: mic only, or mic plus optional
   playback capture.
3. Full app: onboarding and Keystore keys, CV import, coach mode with overlay and
   streaming bullets, practice mode, trial/license, folder sync, settings,
   quick settings tile, foreground service with notification actions.

Rough estimate for the full app (one developer, with tests and docs):

- Core (Keystore setup, Deepgram/Groq services in Kotlin, coach mode with overlay
  and answer bullets, reconnect/queue): 3 to 4 days.
- CV import (PDF/DOCX/TXT/MD, OCR for image PDFs on device), practice mode,
  history, license screen: 2 to 3 days.
- Folder sync (Android folder picker, encryption, merge, 5 s polling): 1 to 2 days.
- Settings, tile, notification actions, polish, device testing: 1 to 2 days.

Total: about 7 to 11 working days. OCR on Android may add time, because the
desktop OCR library does not run on Android and a native or ML Kit option is
needed.

# Interview Coach for Android: Architecture

Status: Phase 0 audio probe passed build and CI; core coach and practice flow is
built in `mobile/` (commit base: desktop `d3da15e`). Device test results are still
pending. See `mobile/docs/AUDIO-PROBE.md` and `mobile/docs/DEVICE-SMOKE.md`.

What is built now: tabs for Coach, Practice, History, Settings and License;
Android Keystore-backed storage for keys, CV, background, license token and
practice history; shared question detection, prompts, practice parsing and license
format; mic and other-app audio capture; offline Ed25519 license check with the
14-day trial. Answer bullets come from one non-streaming Groq call. Not built yet:
PDF/DOCX CV import and OCR, overlay and quick settings tile, Deepgram reconnect
across drops, and folder sync.

Goal: a separate Android app that gives the core Interview Coach flow on a phone:
live answers from the mic, practice with scored answers and a follow-up question,
CV-based grounding, offline signed license, and encrypted folder sync. It reuses
the pure TypeScript code and prompts from the desktop app.

## 1. Hard limits to test first

Android blocks or limits the parts the desktop relies on:

| Desktop feature | Android position |
|---|---|
| Capture what the call plays (WASAPI loopback) | No direct loopback. Phone call audio is blocked. Other apps' audio needs `AudioPlaybackCapture` (Android 10+) with a MediaProjection consent dialog, and only apps that allow capture. Many apps opt out. |
| Hide window from screen shares (`setContentProtection`) | No on Android. `FLAG_SECURE` hides only the app's own window from screenshots and recording. The overlay cannot be promised to stay out of another app's screen share. |
| Floating overlay over other apps | Possible with `SYSTEM_ALERT_WINDOW` ("Display over other apps"), which the user turns on in system settings. Behavior varies by vendor. |
| Global hotkeys | None. Use a quick settings tile, a notification action, or a button on the overlay. |
| Tray, open at login, single instance | No tray. Listening in the background needs a foreground service with a visible notification. |

**Phase 0 decision:** build a 2–3 day probe APK on a real phone. Test 1: mic capture to
Deepgram. Test 2: `AudioPlaybackCapture` on a speaker call (Zoom/Teams/meet on another
device or a media app) and confirm whether call audio is blocked. Only continue to the
full app if the result is useful (for example: mic-only coaching and practice).

Phase 0 build notes: the probe is in `mobile/`. Playback capture starts a minimal
foreground service with type `mediaProjection` and waits until that service has
called `startForeground` before it uses the consent result, because Android 14+
requires a running service of that type at that point. The probe captures
`USAGE_MEDIA`, `USAGE_GAME` and
`USAGE_UNKNOWN` only; it never asks for voice-communication audio. The probe has no
reconnect; reconnect comes with the full app.

## 2. Stack

- **React Native (bare, TypeScript)** with React Navigation. Chosen so `src/shared`
  and the prompts are reused as-is in the same language.
- **Native Kotlin modules** only where React Native has no answer:
  overlay window, foreground service, audio capture, Keystore access.
- **Networking:** `fetch` with streaming for Groq; Deepgram WebSocket inside the
  native audio module (audio never crosses the JS bridge).
- **Storage:** app-private JSON files (`settings.json`, `practice-history.json`),
  same shapes as desktop. Secrets (Deepgram key, Groq key, sync passphrase) go in
  Android Keystore via `react-native-keychain`.
- **Crypto (sync, license):** AES-256-GCM + scrypt as on desktop, through a native
  module or `react-native-quick-crypto`; Ed25519 license check through
  `@noble/ed25519` with the payload rules moved to shared code.
- **Build:** Gradle debug and release APK/AAB; optional GitHub Actions workflow on
  `ubuntu-latest` (Android SDK is preinstalled there) for CI builds.

## 3. Project layout (new folder `mobile/` or new repo)

```
mobile/
  android/                     Gradle project + Kotlin native modules
  src/
    shared/                    copied from desktop src/shared (single source rule below)
    app/                       app shell, navigation, state
    screens/                   Setup, Keys, CV, Overlay, Practice, History, Sync, License
    services/                  answers, practice, sync, license (TypeScript)
    native/                    typed wrappers over the Kotlin modules
  docs/ANDROID-ARCHITECTURE.md (this file)
```

Do not edit the desktop `src/`. Copy `src/shared/*.ts` (types, license, practice,
questions, transcription, reconnect, sync, format, audio-errors, overlay-layout) and
run their tests in the mobile project. Record the desktop commit the copy came from.
Prompts: move the prompt text out of `src/main/answers.ts` and `src/main/practice.ts`
into shared `prompts.ts` (copy only; desktop keeps working).

## 4. Layers

```
Screens (React Native)
  Setup checklist · Keys · CV · Overlay panel · Practice · History · Sync · License
        │ state + events
App services (TypeScript)
  ListenerController · AnswerService · PracticeService · SyncService · LicenseService
        │ calls
Shared core (src/shared, no platform calls)
  types · questions · transcription params · reconnect rules · practice parse/score ·
  sync merge · license payload · format
        │
Native modules (Kotlin)
  AudioModule        AudioRecord 16 kHz mono PCM → Deepgram WSS, emits transcript events
  OverlayModule      floating window + foreground service + notification actions
  SecureStoreModule  Android Keystore read/write
  CryptoModule       scrypt + AES-256-GCM for the sync file (optional if a JS lib is used)
  CvModule           PDF (PdfRenderer) + DOCX + OCR (ML Kit) → plain text
```

### Listening flow (coach mode)

1. User taps Start (tile, notification, or button). App checks trial/license and keys.
2. Foreground service starts (`FOREGROUND_SERVICE_MICROPHONE`), notification shows
   Stop. Overlay window appears if enabled.
3. `AudioModule` records and streams to Deepgram `nova-3`, `language=en`, plus the
   shared keyterm list. Same reconnect rules as desktop: 3 retries (1 s, 2 s, 4 s),
   bounded in-memory audio queue, stop after a session that keeps dropping.
4. Final transcript lines go to JS. JS runs shared `looksLikeQuestion`, waits 900 ms,
   then calls Groq `openai/gpt-oss-120b` with the shared prompt, CV, background and
   (if enabled) the web-research tool. New question cancels the answer in flight.
5. Answer streams into the overlay. Sources list shows when search was used.
6. Transcript stays in memory only. Stop, hide, or app close clears it.

### Practice flow

1. Pick a question (built-in, custom, or a saved follow-up).
2. Press Record. Mic PCM goes to Deepgram for the transcript; the phone also keeps the
   timer and the 2-minute target.
3. Stop → transcript → Groq scoring prompt via the shared `parsePracticeFeedback`.
   Result: 4 scores, one improvement, one follow-up question (got from the same call).
4. Session saved to local history (limit 50), with duration. "Practice this follow-up"
   starts a new session with that question.

### Sync flow

1. User picks a folder with the system folder picker (persistent URI permission) and
   sets a passphrase. The passphrase is stored in Keystore.
2. On each foreground start and every 5 s while open: read
   `interview-coach-sync.json`, decrypt, merge with shared `mergeSyncPayload`
   (field-by-field, newer edit wins, conflict copy saved with a device suffix),
   apply, push back. No background polling.
3. Synced fields only: CV, background, click-through, hotkeys-equivalent preferences.
   API keys and practice history never sync.

### License flow

- Same `IC1.<payload>.<signature>` token, same Ed25519 public key, 14-day trial on
  first launch. Verify with `@noble/ed25519` and shared payload checks.
- Same limits as desktop: local clock changes can extend the trial; offline keys are
  not bound to a device and cannot be revoked.

### CV import

- Pick file with Android picker. TXT/MD read directly. DOCX unzip and extract text.
  PDF: text layer if present; otherwise render up to 8 pages with `PdfRenderer` and
  OCR with ML Kit. If OCR fails, ask the user to paste the text (same as desktop).

## 5. Security notes

- API keys live on the phone in Keystore. A rooted or debug phone can still expose
  them at runtime. This is weaker than keeping keys only on a PC.
- Overlay is visible to the user only. `FLAG_SECURE` on the app's own screens where
  useful. Do not claim screen-share hiding.
- No transcript or audio is written to disk. Audio buffer is memory-only, bounded.

## 6. Permissions

- `RECORD_AUDIO`
- `SYSTEM_ALERT_WINDOW` (optional overlay; user grants in settings)
- `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`
- `POST_NOTIFICATIONS` (notification with Stop action)
- `MediaProjection` consent per session only if playback capture is used

## 7. Build, test, release

- Unit tests: Vitest for `shared` and services (pure TS), same tests copied from
  desktop where they apply.
- CI: `.github/workflows/android.yml` on `ubuntu-latest` runs typecheck, tests,
  and `./gradlew assembleDebug`; uploads the APK artifact. Release signing needs a
  keystore in repo secrets (same pattern as the Windows workflow).
- Release: AAB for Play, or APK for direct install. Personal Play account: US$25 once
  and a closed test with 12 testers for 14 days before public release.
- Device smoke list: recording permission, overlay over another app, notification
  Stop, background listening for 5 minutes, Deepgram reconnect (airplane mode on/off),
  practice record/score/follow-up, sync with a second device, license activate,
  expired trial block.

## 8. Known unimplemented or risky items

- Other-party audio capture (see section 1) — may not be possible for real calls.
- Screen-share hiding — not possible as on Windows.
- Built so far: core coach and practice (mic and other-app audio, Keystore store,
  license/trial, history). Still open: CV file import and OCR, overlay and tile,
  reconnect and queue, folder sync, answer streaming.
- DOCX/PDF OCR quality on phone — unverified until tested on real files.
- Vendor background restrictions (battery savers) may stop long listening sessions.
- No signing certificate yet; debug APK only until one exists.

# Prompt: Build the Android version of Interview Coach (new chat)

Copy the text below into a new chat. It is self-contained.

---

You are building a new Android app for the Interview Coach product. Work in your own
chat workspace and branch. Do not edit the desktop Electron app files (`src/main`,
`src/preload`, `src/renderer`, `package.json` scripts, `.github/workflows/windows.yml`,
`.github/workflows/macos.yml`). The desktop app is still being built and tested for
Windows and macOS.

## Product context

Interview Coach is a desktop Electron app (repo `Abdulroqeeb19/interview-coach`,
this workspace has a copy). It listens to a video call, shows a live transcript, and
streams three grounded answer bullets when the interviewer asks a question. It uses:

- Deepgram `nova-3` for speech-to-text over WebSocket (`language=en`, plus a fixed
  keyterm list for AI/virtual-assistant/remote-work jargon in
  `src/shared/transcription.ts`). No Nigerian-English locale exists; keep this rule.
- Groq `openai/gpt-oss-120b` for answers and practice scoring. Answers may use web
  research (Exa through Groq's search tool) when the "Research public facts" toggle is on.
- The user's imported CV as main fact source, plus optional background text.
- Practice mode: user records a spoken answer, gets 4 scores (clarity, structure,
  evidence, brevity), one improvement and one follow-up question from the same call.
- Offline license: `IC1.<base64url payload>.<base64url signature>`, Ed25519, 14-day
  trial on first launch. Token payload: `v, email, plan, issued, expires`.
- Encrypted folder sync: AES-256-GCM, scrypt key from passphrase, file
  `interview-coach-sync.json`, merge field by field with newer edit winning, conflict
  copy saved. Synced fields only: `profile`, `cv`, `clickThrough`, hotkeys. API keys
  and practice history never sync.
- CV import from PDF, DOCX, TXT or MD; image-only PDFs are OCR'd locally (up to 8 pages);
  if OCR fails the user pastes the text.

Read the desktop code before copying anything:
- `src/shared/` (reuse as-is): `types.ts`, `license.ts`, `practice.ts`,
  `questions.ts`, `transcription.ts`, `reconnect.ts`, `sync.ts`, `format.ts`,
  `audio-errors.ts`, `overlay-layout.ts`, and their `*.test.ts`.
- `src/main/answers.ts` and `src/main/practice.ts`: the exact prompts and API calls
  (copy the prompt text into shared code; do not rewrite the wording).
- `src/main/listener.ts`, `src/main/deepgram.ts`: reconnect and queue rules
  (3 retries at 1 s, 2 s, 4 s; bounded in-memory queue; stop if a session keeps dropping).
- `src/main/sync-file.ts`: encryption format so desktop and phone files stay compatible.
- `ANDROID-ARCHITECTURE.md` in the repo root: the proposed design. Follow it unless a
  real device test shows a better way; state any change and why.

## Goal

Build a separate Android app with React Native (bare, TypeScript) that reuses
`src/shared` and the prompts, with Kotlin native modules only where needed. Put it in a
new `mobile/` folder (or a new repo if your workspace has no copy of the desktop repo)
and never touch the desktop code. Keep the architecture doc as the source of truth and
update it when the design changes.

## Required features (same behavior as desktop)

1. Setup checklist and keys: Deepgram key and Groq key entry, stored in Android Keystore.
2. CV import and optional background text.
3. Coach mode: start/stop listening, live transcript lines, question detection that
   waits 900 ms, streaming 3 bullets to a floating overlay, "Answer now" action,
   web-research toggle with source hosts, preview an answer.
4. Practice mode: built-in and custom questions, record, transcript, scores,
   improvement, follow-up, "Practice this follow-up", history (limit 50), delete.
5. Trial and license screen with the same offline Ed25519 check and rules.
6. Encrypted folder sync using the Android folder picker, foreground-only polling
   every 5 s, same file format and merge rules as desktop.
7. Settings for overlay opacity/size, click-through if it maps to Android flags.

## Hard Android limits (do not fake these)

- Phone call audio cannot be captured. Other apps' audio needs AudioPlaybackCapture
  with a per-session MediaProjection consent and many apps block it. You may support
  mic only, or mic plus playback capture when the user allows it. Say clearly in the
  UI what source is recording.
- `setContentProtection` has no Android equivalent. `FLAG_SECURE` only protects the
  app's own window. Do not claim the overlay is hidden from screen shares.
- No global hotkeys, no tray, no open-at-login. Use a quick settings tile,
  notification actions (Start/Stop), and a foreground service notification.
- Do not claim a build or device test you did not run. Say what you checked.

## Phase 0 first: audio risk probe

Before building the full app, make the smallest APK that records the mic and streams to
Deepgram, and a test of AudioPlaybackCapture on a speaker/other-app audio source.
Check what Android tooling exists in your workspace (Java, Android SDK, Gradle) and
say what is missing. If no SDK is present, add a GitHub Actions workflow on
`ubuntu-latest` that runs typecheck, tests and `./gradlew assembleDebug`, and report the
run result. Stop after Phase 0 and report: does mic-to-transcript work, does other-app
audio capture work, what is blocked. Continue to the full app only after the user
confirms.

## Engineering rules

- Typecheck, unit tests (Vitest for shared and pure TS services) and build must pass
  before you say a step is done. Do not weaken tests or hide errors to make them pass.
- Copy `src/shared/*.ts` into the mobile project unchanged where possible; note the
  desktop commit they came from. If a shared file must change, change the mobile copy
  only unless the user approves a desktop change.
- Keep audio off the JS bridge: record and hold the Deepgram socket in Kotlin; send
  only transcript events and state to JS.
- Secrets stay in Android Keystore; never log keys, transcripts, CV or answers.
- Transcript and audio remain in memory only.
- Keep docs in `mobile/docs/` and a `README.md` with build and install steps. Add a
  device smoke checklist like the desktop `WINDOWS-SMOKE.md`.
- Reply in simple English, short sentences. Report what you ran and what failed.

## Deliverables for the first session

1. Phase 0 probe app and the audio test result, or the CI workflow result if no SDK.
2. A short report: what works, what Android blocks, next steps and estimated work.
Wait for the user's answer before the full build.

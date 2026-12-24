# Interview Coach

Desktop overlay that listens to a video call, shows a live transcript, and streams three grounded
answer bullets when the interviewer asks a question. Your imported CV is the primary fact source for
your own experience; optional web research adds supported public company and role facts. A practice
mode records spoken answers for AI feedback. System audio is streamed to Deepgram while listening; the
panel is excluded from screen shares. Windows is the tested target; macOS code and build config are
included but still need a real Mac run before they can be called supported.

## Run

```powershell
npm install
npm run dev
```

Open Settings from the tray, paste a Deepgram key and a Groq key, import **Your CV** (PDF, DOCX, TXT
or MD) or paste it, then press the listen hotkey or use **Start listening** in Settings. **Your
background** is optional fallback context. A new install starts a 14-day trial.

## License and trial

- A new install starts with a 14-day trial. Listening, answers and practice need an active trial or
  a license.
- Buyers paste an `IC1.…` key under **License** in Settings. It is checked offline with an Ed25519
  signature; there is no account, server or device registration.
- Selling keys, pricing and the exact commands are in [LICENSING.md](LICENSING.md). Keep the private
  key out of the repository and back it up; rotating it needs a new app build.
- Clock changes can extend a trial, and one key works on any PC. Offline licensing cannot revoke a
  key or bind it to a device.

## Startup

**Open at login** under **Startup** in Settings registers the packaged app with the OS login items.
It is off by default. A login launch starts in the tray with the overlay hidden; use the show hotkey,
the tray icon or launching the app again to reveal it. Development runs never register Electron as a
login item.

- Windows adds a `--hidden` argument to the per-user Run key.
- macOS uses the app's login item and may ask for approval under System Settings > General > Login
  Items. Login-item behavior on unsigned local builds is not verified on Mac hardware here.

## Sync

**Sync** in Settings writes an encrypted `interview-coach-sync.json` into a folder you choose inside
OneDrive, Dropbox or iCloud Drive. Another device pointed at the same folder and passphrase picks it
up within five seconds.

- Only **Your CV**, **Your background**, click-through and hotkeys are copied. API keys and practice
  history never are.
- The file is AES-256-GCM encrypted with a scrypt-derived key from your passphrase. The passphrase is
  stored encrypted on each PC by the system credential store, so you do not retype it.
- If both devices changed since the last sync, the remote copy wins and this device's previous
  settings are written next to it as `interview-coach-sync.conflict-<time>-<device>.json`. Nothing is
  overwritten silently.
- There is no passphrase recovery. If you lose it, delete the sync file and turn sync on again.

## macOS

- Capture uses Chromium's macOS system-audio loopback flags plus the system screen picker, and needs
  macOS 13.2 or newer. The first start triggers the Screen & System Audio Recording permission.
- API keys, the CV, the background and practice history use Keychain through `safeStorage` instead of
  DPAPI.
- Build on macOS: `npm run package:mac` produces an unsigned DMG for local testing. For distribution,
  sign with a Developer ID and run `npm run package:mac:release` with `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` set so electron-builder notarizes it.
- Capture, screen and microphone permissions, Keychain and notarization have not been verified on
  real Mac hardware in this repository yet.
- CI: `.github/workflows/macos.yml` builds the DMG on a GitHub macOS runner (manual run or a `v*` tag).
  Set `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` as
  repository secrets for a signed, notarized build; without them the artifact is unsigned and
  Gatekeeper blocks it on other Macs.


## Listening

- Captures the audio your PC plays (WASAPI loopback), never the microphone.
- Audio is converted to 16-bit mono PCM in an audio worklet and streamed to Deepgram Nova-3.
- Deepgram has no Nigerian-English locale. Live and practice use general English plus a fixed
  vocabulary boost for AI, virtual-assistant and remote-work tools and terms (Zapier, HubSpot,
  ChatGPT, prompt engineering, Paystack, NYSC, and similar). This improves accented speech and
  jargon; it cannot remove an accent. No client-side noise filter is applied: Deepgram's guidance is
  to send unaltered audio because suppression clips quiet and accented speech, and Nova-3 already
  handles noisy, far-field calls.
- The last few transcript lines stay in memory. They are cleared when a new session starts,
  panic-hide is used, or the app quits. Nothing is written to disk.
- If the Deepgram socket drops, the app retries three times (1 s, 2 s, 4 s) without stopping the
  audio capture. Speech during the gap is held in memory for the whole retry window (about 40 s at
  48 kHz) and transcribed in order once the socket reopens. While a socket is open but backed up,
  audio waits in the same queue and a drain pump sends it in order as the socket frees room; the
  queue is bounded by the gap's own byte budget, not a chunk count, so flushing a long gap is not
  cut off. A session that stays open for 10 seconds refills the retry budget; one that keeps
  opening and closing at once, even if it transcribes, uses it up and stops capture with an error
  instead of reconnecting forever. Auth and rejected-request errors are not retried; they show a
  fix instead.
- **Test system audio** in Settings plays no sound of its own: it captures 2.5 seconds of whatever
  is playing and reports the level. Use it when capture looks broken.

## Answers

- When a final transcript line reads like a question, the app waits 900 ms for the rest of the
  sentence and sends the last few lines plus **Your CV** and **Your background** to Groq
  (`openai/gpt-oss-120b`, low reasoning effort).
- Three short first-person bullets stream into the overlay in about 1.5 s, or 3-4 s when web
  research runs. A newer question supersedes an answer still in flight. When search was used, the
  overlay and the Settings preview show up to four search-result domains under the bullets.
- **Research public facts** is on by default in Answer coach. Groq can then search the web through
  Exa for current company, product, role and industry facts the CV cannot cover. The prompt tells it
  to search only public topics and never put your name, contact details, CV or background into a
  query; turn the toggle off to keep answers strictly local-fact only. If Groq refuses the search
  request, the app retries once without it.
- Press **Answer now** (`Ctrl+Shift+Enter`) when question detection misses. It uses the latest
  transcript line, so it also works after the interviewer has finished speaking.
- The prompt treats the transcript, CV, background and search results as data. It uses the CV and
  background for your experience and the web only for supported public facts; when a fact is missing
  it gives a framework answer instead of inventing experience.
- Bullets are written to be spoken: first person, contractions, plain words, one concrete detail
  each, no resume phrases or source markers.
- Preview the whole path from Settings with **Preview an answer**.

## Practice

Settings → **Practice** records one spoken answer to a built-in question, including AI,
virtual-assistant and remote-work prompts, transcribes it with Deepgram, then asks Groq for a 1-5
score on clarity, structure, evidence and brevity plus one concrete improvement. Add your own
questions above the picker (one per line, up to 20); they sit beside the built-in sixteen and stay on
this PC. Practice uses the same accent and vocabulary settings as live listening.

- The microphone is used only while **Record answer** is active. Audio is held in memory, sent to
  Deepgram once, and never written to disk.
- The transcript, scores and improvement are stored encrypted on this PC. The newest 50 sessions are
  kept; delete one or clear all from the same card. Practice history is never synced.
- Each session records how long you spoke. While recording, a timer counts up against a two-minute
  target and turns amber when an answer runs over it. History shows the length and per-axis averages
  for the newest five sessions with the change from the five before, plus your weakest axis.
- Scores are AI feedback, not a hiring prediction, and are labelled that way in the app.
- **Suggest bullets** runs the question through the live answer coach without recording.
- Practice needs both keys and is disabled while listening so a live answer is not overwritten.

## Hotkeys

All five are editable in Settings.

| Default | Action |
|---|---|
| `Ctrl+Shift+Space` | Show / hide the overlay |
| `Ctrl+Shift+M` | Toggle click-through (default on) |
| `Ctrl+Shift+L` | Start / stop listening |
| `Ctrl+Shift+Enter` | Answer the latest question now |
| `Ctrl+Shift+X` | Panic hide: hide, stop listening, clear transcript |

Shortcuts need at least one modifier and a letter, number or F-key. If another app owns a shortcut,
Settings marks it and you can pick a different one.

## Build and check

```powershell
npm run typecheck
npm test
npm run check:keys
npm run check:sync
npm run build
npm run package
```

Installer lands in `release/`. The Windows build is unsigned, so SmartScreen will warn. macOS
artifacts must be built on macOS (`npm run package:mac`, DMG only).

Build the Windows installer on Windows. The OCR canvas library ships only the build machine's own
native binary, so `scripts/check-canvas.cjs` — an electron-builder `afterPack` hook — fails the Windows
package unless the unpacked app carries `skia.win32-x64-msvc.node`, and an install without it could not
read an image-only PDF. The app then stops with "OCR failed: the native canvas library is missing from
this build. Paste the text instead." Cross-builds also need `wine` for the NSIS wrapper.

- CI: `.github/workflows/windows.yml` runs typecheck and tests on a `windows-latest` runner and builds
  the installer (manual run or a `v*` tag), then uploads `release/*.exe`. Set `WIN_CSC_LINK` and
  `WIN_CSC_KEY_PASSWORD` as repository secrets to sign the installer (a base64 `.pfx` certificate and
  its password); without them the artifact is unsigned. The job also checks that
  `skia.win32-x64-msvc.node` is unpacked in the build.
- Run [WINDOWS-SMOKE.md](WINDOWS-SMOKE.md) on the installer you plan to share (CV import with an
  image-only PDF, reconnect, zero-pixel capture). The `SMOKE_*` hooks skip packaged builds, so these
  checks are manual.

## Troubleshooting

- **`NotReadableError` / "Windows could not open system audio"** — set the correct default playback
  device, turn off audio enhancements for it, then run **Test system audio**.
- **Audio test says no audio** — play a video or music while testing, and check the Windows volume
  mixer is not muting the app.
- **Deepgram rejected the key (401)** — paste a fresh key in Settings; check the project has credit.
- **Overlay says "Reconnecting…"** — the Deepgram socket dropped and the app is retrying without
  stopping capture. Audio from the gap is transcribed after it reconnects. If it lands on an error,
  start listening again.
- **Answer says Groq rejected the key / rate limited** — check the Groq key in Settings, or wait a
  few seconds and press Answer now. Web research uses more tokens, so a free-tier key can hit its
  per-minute limit after a couple of searched answers; turn **Research public facts** off if that
  keeps happening.
- **Answers ignore your experience** — import or paste **Your CV**; its roles, projects and numbers
  are the primary facts. **Your background** only fills gaps. If both are empty the model answers
  with a generic framework.
- **Answers miss a recent company fact** — check **Research public facts** is on. Small or private
  companies may have little public coverage; the app will not invent it.
- **Practice says no speech was found** — check the microphone is connected and allowed, then record
  again.
- **CV import says no text was found** — a scanned PDF has no text layer, so the app reads its first
  eight pages with on-device OCR using bundled English data. If OCR also finds nothing, paste the
  CV text instead.
- **Practice says Groq returned feedback the app could not read** — the model answered in an
  unexpected shape. Record the answer again to get fresh feedback; no score is invented.
- **"The trial has ended"** — paste a license key under **License**. The key is checked offline, so a
  wrong clock or an expired key shows the same message.
- **"The sync file could not be decrypted"** — the passphrase differs from the one used to create the
  file. Use the original passphrase, or delete `interview-coach-sync.json` and turn sync on again.
- **Sync stays on "Error"** — check the cloud folder still exists and the drive is signed in. Sync
  retries every five seconds and never deletes the folder copy.
- **Reporting a problem** — Settings → Support → **Copy diagnostics** copies the app version,
  platform, key presence and error codes. It never includes keys, CV, background, questions,
  transcripts, answers or folder paths.
- npm 11 may skip Electron's install script. If `node_modules\electron\dist\electron.exe` is missing:
  `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'; node node_modules/electron/install.js`
- Packaging downloads NSIS tooling from GitHub. If it stalls:
  `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'`

## Notes

- The overlay and the Settings window use `setContentProtection` (Windows
  `WDA_EXCLUDEFROMCAPTURE`, macOS sharing exclusion), so both are absent from software screen shares
  and recordings. The A/B capture test reports zero overlay pixels. This is the strongest OS-level
  protection available, but it cannot hide the panel from a camera pointed at the screen, a hardware
  capture card, a mirror-driver capture or remote-control software with kernel access. Verify once
  inside the meeting app you actually use, and run the current installed build: older installers
  predate the Settings-window protection. Panic hide (`Ctrl+Shift+X`) hides both windows, stops
  listening and clears the transcript.
- Overlay opacity, text size, width and height are under Settings → **Overlay**. Values are clamped
  (10-100%, 8-24 px, 240-600 × 200-800 px), stored on this PC and not synced. Resizing keeps the
  panel inside the current display. Drag the panel to move it. On a first run (or when the saved
  spot is off every screen) it opens at the top of the display under your mouse. **Reset position**
  moves it back there, and removing or resizing a display re-clamps it.
- There is no server, so the app cannot see an attacker's IP, ban an address, scan for malware or
  detect a screen recorder. Those need a hosted service or OS-level antivirus and are not faked.
  Local hardening is sandboxed renderers, denied navigation, encrypted keys and OS capture
  exclusion. The installer is unsigned.
- API keys, **Your CV**, **Your background** and practice history are encrypted with the system
  credential store (DPAPI on Windows, Keychain on macOS) in `%APPDATA%\interview-coach\settings.json`
  (`~/Library/Application Support/interview-coach` on macOS). A value from an older build that is not
  an encrypted blob is discarded, never read. Your CV and background are sent to Groq only when an
  answer is generated. With **Research public facts** on, Groq may send public search queries to Exa;
  the app instructs it to keep your name, contact details, CV and background out of those queries.
  With sync on, CV and background are also written to the chosen folder encrypted with your sync
  passphrase. Practice audio is never saved, and practice history never leaves this PC. Practice
  questions you add are plain settings on this PC and are not synced.
- macOS: the menu bar icon is a template image; hotkey defaults are the same `Ctrl+Shift+…` keys and
  can be rebound in Settings.
- Check your employer's and the interviewer's rules before using live assistance.
- Step-by-step setup, call and practice guidance: [GUIDE.md](GUIDE.md).
- Icons: `scripts/make-icons.ps1` regenerates `resources/icon.png`, `tray-win.png` and
  `tray-light.png`.
- Full risk list and current status: [RISKS.md](RISKS.md).

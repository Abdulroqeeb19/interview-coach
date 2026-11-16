# Interview Coach

Desktop overlay that listens to a video call, shows a live transcript, and streams three grounded
answer bullets when the interviewer asks a question. System audio is streamed to Deepgram while
listening; the panel is excluded from screen shares. Windows is the tested target; macOS code and
build config are included but still need a real Mac run before they can be called supported.

## Run

```powershell
npm install
npm run dev
```

Open Settings from the tray, paste a Deepgram key and a Groq key, fill in **Your background**, then
press the listen hotkey or use **Start listening** in Settings. A new install starts a 14-day trial.

## License and trial

- The app starts with a 14-day trial from first launch. Listening, answers and practice need an
  active trial or a license.
- Licenses are Ed25519-signed keys checked on the machine; no account or server is involved. Paste
  one under **License** in Settings.
- The public key ships in the app. The private key is not in this repository: generate it once with
  `node scripts/make-license-key.cjs <path>` and back it up, then issue keys with
  `node scripts/issue-license.cjs <email> [days|lifetime] [private-key-path]`.
- Rotating the keypair needs a new app build. Losing the private key means you cannot issue keys for
  the shipped build.
- Clock changes can extend a trial; there is no server to check against.

## Sync

**Sync** in Settings writes an encrypted `interview-coach-sync.json` into a folder you choose inside
OneDrive, Dropbox or iCloud Drive. Another device pointed at the same folder and passphrase picks it
up within five seconds.

- Only **Your background**, click-through and hotkeys are copied. API keys never are.
- The file is AES-256-GCM encrypted with a scrypt-derived key from your passphrase. The passphrase is
  stored encrypted on each PC by the system credential store, so you do not retype it.
- If both devices changed since the last sync, the remote copy wins and this device's previous
  settings are written next to it as `interview-coach-sync.conflict-<time>-<device>.json`. Nothing is
  overwritten silently.
- There is no passphrase recovery. If you lose it, delete the sync file and turn sync on again.

## macOS

- Capture uses Chromium's macOS system-audio loopback flags plus the system screen picker, and needs
  macOS 13.2 or newer. The first start triggers the Screen & System Audio Recording permission.
- API keys and the background use Keychain through `safeStorage` instead of DPAPI.
- Build on macOS: `npm run package:mac` produces an unsigned DMG/ZIP for local testing. For
  distribution, sign with a Developer ID and run `npm run package:mac:release` with
  `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` set so electron-builder notarizes it.
- Capture, permissions, Keychain and notarization have not been verified on real Mac hardware in this
  repository yet.
- CI: `.github/workflows/macos.yml` builds the DMG/ZIP on a GitHub macOS runner (manual run or a `v*`
  tag). Set `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and
  `APPLE_TEAM_ID` as repository secrets for a signed, notarized build; without them the artifact is
  unsigned and Gatekeeper blocks it on other Macs.


## Listening

- Captures the audio your PC plays (WASAPI loopback), never the microphone.
- Audio is converted to 16-bit mono PCM in an audio worklet and streamed to Deepgram Nova-3.
- The last few transcript lines stay in memory. They are cleared when a new session starts,
  panic-hide is used, or the app quits. Nothing is written to disk.
- If the Deepgram socket drops, the app retries three times (1 s, 2 s, 4 s) without stopping the
  audio capture. Speech during the gap is held in memory for the whole retry window (about 40 s at
  48 kHz) and transcribed in order once the socket reopens. Auth and rejected-request errors are not
  retried; they show a fix instead.
- **Test system audio** in Settings plays no sound of its own: it captures 2.5 seconds of whatever
  is playing and reports the level. Use it when capture looks broken.

## Answers

- When a final transcript line reads like a question, the app waits 900 ms for the rest of the
  sentence and sends the last few lines plus **Your background** to Groq
  (`openai/gpt-oss-120b`, low reasoning effort).
- Three short first-person bullets stream into the overlay in about 1.5 s. A newer question
  supersedes an answer still in flight.
- Press **Answer now** (`Ctrl+Shift+Enter`) when question detection misses. It uses the latest
  transcript line, so it also works after the interviewer has finished speaking.
- The prompt treats the transcript as data and tells the model to use only the saved background. If
  a fact is missing it gives a framework answer instead of inventing experience.
- Preview the whole path from Settings with **Preview an answer**.

## Practice

Pick a common interview question in Settings and press **Ask** to rehearse with the same grounded
bullets. It is text-only: no audio is captured or recorded, and it is disabled while listening so a
live answer is never overwritten.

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

Installer and portable exe land in `release/`. The Windows build is unsigned, so SmartScreen will
warn. macOS artifacts must be built on macOS (`npm run package:mac`).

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
  few seconds and press Answer now. Listening keeps running.
- **Answers ignore your experience** — add concrete roles, projects and numbers to **Your
  background**; an empty background makes the model answer with a generic framework.
- **"The trial has ended"** — paste a license key under **License**. The key is checked offline, so a
  wrong clock or an expired key shows the same message.
- **"The sync file could not be decrypted"** — the passphrase differs from the one used to create the
  file. Use the original passphrase, or delete `interview-coach-sync.json` and turn sync on again.
- **Sync stays on "Error"** — check the cloud folder still exists and the drive is signed in. Sync
  retries every five seconds and never deletes the folder copy.
- npm 11 may skip Electron's install script. If `node_modules\electron\dist\electron.exe` is missing:
  `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'; node node_modules/electron/install.js`
- Packaging downloads NSIS tooling from GitHub. If it stalls:
  `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'`

## Notes

- Overlay uses `setContentProtection` (Windows `WDA_EXCLUDEFROMCAPTURE`), so it is absent from
  screen shares. It is not hidden from a camera pointed at the screen.
- API keys and **Your background** are encrypted with the system credential store (DPAPI on Windows,
  Keychain on macOS) in `%APPDATA%\interview-coach\settings.json` (`~/Library/Application
  Support/interview-coach` on macOS). Background saved by an older build is re-encrypted on the next
  launch. The background is sent to Groq only when an answer is generated. With sync on, it is also
  written to the chosen folder encrypted with your sync passphrase.
- macOS: the menu bar icon is a template image; hotkey defaults are the same `Ctrl+Shift+…` keys and
  can be rebound in Settings.
- Check your employer's and the interviewer's rules before using live assistance.
- Icons: `scripts/make-icons.ps1` regenerates `resources/icon.png`, `tray-light.png` and
  `tray-dark.png`.
- Full risk list and current status: [RISKS.md](RISKS.md).

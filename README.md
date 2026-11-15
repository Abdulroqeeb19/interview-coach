# Interview Coach

Windows desktop overlay that listens to a video call and shows a live transcript on screen. System
audio is streamed to Deepgram while listening; the panel is excluded from screen shares. Answer
generation is not built yet.

## Run

```powershell
npm install
npm run dev
```

Open Settings from the tray, paste a Deepgram key, then press the listen hotkey or use
**Start listening** in Settings.

## Listening

- Captures the audio your PC plays (WASAPI loopback), never the microphone.
- Audio is converted to 16-bit mono PCM in an audio worklet and streamed to Deepgram Nova-3.
- The last few transcript lines stay in memory. They are cleared when a new session starts,
  panic-hide is used, or the app quits. Nothing is written to disk.
- **Test system audio** in Settings plays no sound of its own: it captures 2.5 seconds of whatever
  is playing and reports the level. Use it when capture looks broken.

## Hotkeys

All four are editable in Settings.

| Default | Action |
|---|---|
| `Ctrl+Shift+Space` | Show / hide the overlay |
| `Ctrl+Shift+M` | Toggle click-through (default on) |
| `Ctrl+Shift+L` | Start / stop listening |
| `Ctrl+Shift+X` | Panic hide: hide, stop listening, clear transcript |

Shortcuts need at least one modifier and a letter, number or F-key. If another app owns a shortcut,
Settings marks it and you can pick a different one.

## Build and check

```powershell
npm run typecheck
npm test
npm run check:keys
npm run build
npm run package
```

Installer and portable exe land in `release/`. The build is unsigned, so SmartScreen will warn.

## Troubleshooting

- **`NotReadableError` / "Windows could not open system audio"** — set the correct default playback
  device, turn off audio enhancements for it, then run **Test system audio**.
- **Audio test says no audio** — play a video or music while testing, and check the Windows volume
  mixer is not muting the app.
- **Deepgram rejected the key (401)** — paste a fresh key in Settings; check the project has credit.
- npm 11 may skip Electron's install script. If `node_modules\electron\dist\electron.exe` is missing:
  `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'; node node_modules/electron/install.js`
- Packaging downloads NSIS tooling from GitHub. If it stalls:
  `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'`

## Notes

- Overlay uses `setContentProtection` (Windows `WDA_EXCLUDEFROMCAPTURE`), so it is absent from
  screen shares. It is not hidden from a camera pointed at the screen.
- API keys are encrypted with Windows DPAPI in `%APPDATA%\interview-coach\settings.json`.
- Check your employer's and the interviewer's rules before using live assistance.
- Icons: `scripts/make-icons.ps1` regenerates `resources/icon.png`, `tray-light.png` and
  `tray-dark.png`.
- Full risk list and current status: [RISKS.md](RISKS.md).

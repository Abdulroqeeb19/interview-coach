# Interview Coach

Windows desktop overlay that will listen to a video call and show streamed answer bullets. Chunk 1
builds the shell only: floating overlay, screen-share exclusion, tray, hotkeys, encrypted key
storage. No audio capture yet.

## Run

```powershell
npm install
npm run dev
```

## Hotkeys

| Keys | Action |
|---|---|
| `Ctrl+Shift+Space` | Show / hide the overlay |
| `Ctrl+Shift+M` | Toggle click-through (default on) |
| `Ctrl+Shift+X` | Panic hide |

## Build

```powershell
npm run typecheck
npm run check:keys
npm run build
npm run package
```

Installer and portable exe land in `release/`.

## Troubleshooting

- npm 11 may skip Electron's install script. If `node_modules\electron\dist\electron.exe` is missing:
  `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'; node node_modules/electron/install.js`
- Packaging downloads NSIS tooling from GitHub. If it stalls:
  `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'`

## Notes

- Overlay uses `setContentProtection` (Windows `WDA_EXCLUDEFROMCAPTURE`), so it is absent from
  screen shares. It is not hidden from a camera pointed at the screen.
- API keys are encrypted with Windows DPAPI in `%APPDATA%\interview-coach\settings.json`.
- Icons: `scripts/make-icons.ps1` regenerates `resources/icon.png` and `resources/tray.png`.

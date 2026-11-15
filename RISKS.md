# Risk register

Every risk raised while building the overlay, with its current status. "Fixed" means code and a
check exist in this repo; "Mitigated" means the failure is detectable and the user gets a way out;
"Accepted" means no code can remove it.

## Audio capture

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 1 | Windows loopback fails with `NotReadableError` | No transcript at all | Fixed | `classifyCaptureError` maps it to a plain-language hint (default playback device, audio enhancements). `Test system audio` exercises the path without a Deepgram key. |
| 2 | Loopback opens but is silent (muted, wrong device) | Silent transcript, user blames the app | Mitigated | The audio test measures RMS over 2.5 s and reports `dBFS`; below -55 dBFS it says no audio was detected. Verified with a 440 Hz tone at -21.8 dBFS. |
| 3 | Deepgram key missing or rejected | Listening starts then dies | Fixed | Preflight check before capture; 401/403 becomes "key was rejected" in Settings and the overlay. |
| 4 | Network drop or Deepgram outage mid-interview | Transcript stops | Mitigated | WebSocket error/close moves the UI to an error state with a restart hint. No auto-reconnect (deliberate: avoids surprise cost and duplicate transcripts). |
| 5 | Audio before the WebSocket opens is lost | First words missing | Mitigated | Up to 50 chunks (~5 s) are queued; backlog is dropped rather than growing without bound. |
| 6 | Deepgram cost surprises the user | Bill | Mitigated | Listening is manual; the overlay and Settings show elapsed time and estimated USD at $0.0077/min. |
| 7 | Audio or transcript written to disk | Privacy leak | Fixed | Chunks exist only in memory and IPC. Transcript is memory-only, cleared on a new session, panic-hide, or quit. |
| 8 | AudioContext blocked by autoplay policy | Capture starts but no frames flow | Fixed | `autoplay-policy=no-user-gesture-required` plus an explicit `context.resume()`. |
| 9 | AudioWorklet blocked by production CSP | Works in dev, silent in the installer | Mitigated | Worklet is a same-origin file; production package is smoke-tested with the tone test. |

## Overlay and display

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 10 | Overlay visible in a screen share | Embarrassment, policy breach | Fixed | `setContentProtection` (Windows `WDA_EXCLUDEFROMCAPTURE`). A/B capture test showed 0 extra pixels with the overlay shown. |
| 11 | A camera or phone pointed at the screen sees the overlay | Same | Accepted | Content protection only covers software capture. Documented in the README. |
| 12 | Exclusive-fullscreen apps sit above the overlay | Panel hidden during a call | Mitigated | `screen-saver` topmost level, re-asserted every 5 s while visible. True exclusive fullscreen (some games) cannot be overlaid; accepted. |
| 13 | Alt+F4 destroys the overlay | No way back | Fixed | Show/toggle hotkeys recreate the window. Capture is told the host closed and moves to an error state. |
| 14 | Hotkey already taken by another app | Action silently unavailable | Fixed | Configurable hotkeys; registration failure is shown in Settings and logged. Duplicate shortcuts are rejected before saving. |
| 15 | Tray icon disappears on light or dark taskbars | User cannot find the app | Fixed | Theme-aware `tray-light.png` / `tray-dark.png`, switched on `nativeTheme` updates. |
| 16 | Overlay position off-screen after a monitor change | Invisible panel | Fixed | Saved position is validated against all work areas; falls back to top-centre. |

## Security and privacy

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 17 | API keys readable on disk | Key theft | Fixed | Windows DPAPI via async `safeStorage`; `npm run check:keys` proves no plaintext and a correct round-trip. Keys are stripped of whitespace before storage. |
| 18 | Key sent somewhere other than Deepgram/Groq | Key leak | Fixed | Only the main process reads keys; the Deepgram client is the only consumer. Groq is not called in this chunk. |
| 19 | Renderer navigates to remote content or opens windows | Code injection, data exposure | Fixed | `will-navigate` denied, `setWindowOpenHandler` denied, `sandbox` + `contextIsolation`, production CSP. |
| 20 | Renderer sends malformed audio/IPC | Crash or memory growth | Fixed | IPC sender must be the overlay; sample rate, error shape, chunk type and 1 MB cap are validated. |
| 21 | Panic hide leaves transcript in memory | Someone else sees it | Fixed | Panic hide stops listening and clears the transcript immediately. |
| 22 | Employer or call policy forbids assistance | Disciplinary risk | Accepted | Cannot be solved in code. README tells the user to check the rules before use. |
| 23 | Model hallucination in generated answers | Wrong advice in a live call | Out of scope | Answer generation is not built yet. When it lands it needs grounding and a visible "AI-generated" label. |

## Build and distribution

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 24 | Electron auto-upgrades to a version without loopback audio | Capture breaks on a fresh install | Fixed | Electron pinned to `45.3.1` (exact, no caret). |
| 25 | `ws` missing from the packaged app | Main process crashes at startup | Mitigated | `externalizeDepsPlugin` + production dependency; the asar is checked after packaging and the packaged app is launched. |
| 26 | Unsigned installer triggers SmartScreen | Users abandon setup | Accepted | Requires a code-signing certificate. README says the build is unsigned. |
| 27 | GitHub download stalls during install/package | Cannot build | Mitigated | README documents the npmmirror fallbacks for Electron and electron-builder binaries. |

## Deliberately out of scope

macOS support, billing, cloud sync, practice mode, automatic reconnection, and answer generation.
They are separate features, not unfinished parts of this chunk.

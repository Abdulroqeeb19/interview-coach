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
| 4 | Network drop or Deepgram outage mid-interview | Transcript stops | Fixed | Three bounded retries (1 s, 2 s, 4 s), only for network/close/timeout/5xx/429; auth and 4xx fail fast. Capture stays alive and the overlay shows "Reconnecting…". Verified by dropping a live socket and resuming speech after reconnect. The budget resets only after a session has stayed open for 10 s, so a socket that opens and closes at once, even if it transcribes, ends in a bounded error instead of retrying forever. |
| 5 | Audio before the WebSocket opens is lost | First words missing | Mitigated | Audio waits in one queue bounded by the reconnect-gap byte budget (`gapLimit(sampleRate)`, ~40 s at 48 kHz), not a 5 s chunk cap. A drain pump sends it oldest-first as the socket frees room, so a long gap flush is paced rather than cut off. Only audio past the whole budget is dropped, so memory stays bounded. |
| 6 | Deepgram cost surprises the user | Bill | Mitigated | Listening is manual; the overlay and Settings show elapsed time and estimated USD at $0.0077/min. |
| 7 | Audio or transcript written to disk | Privacy leak | Fixed | Chunks exist only in memory and IPC. Transcript is memory-only, cleared on a new session, panic-hide, or quit. |
| 8 | AudioContext blocked by autoplay policy | Capture starts but no frames flow | Fixed | `autoplay-policy=no-user-gesture-required` plus an explicit `context.resume()`. |
| 9 | AudioWorklet blocked by production CSP | Works in dev, silent in the installer | Mitigated | Worklet is a same-origin file; the packaged CSP allows it and the same file is exercised by a development smoke run with the tone test. |

## Overlay and display

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 10 | Overlay visible in a screen share | Embarrassment, policy breach | Fixed | `setContentProtection` on both the overlay and the Settings window (Windows `WDA_EXCLUDEFROMCAPTURE`). A/B capture test showed 0 extra pixels with the overlay shown. Limits are in #64. |
| 11 | A camera or phone pointed at the screen sees the overlay | Same | Accepted | Content protection only covers software capture. Documented in the README. |
| 12 | Exclusive-fullscreen apps sit above the overlay | Panel hidden during a call | Mitigated | `screen-saver` topmost level, re-asserted every 5 s while visible. True exclusive fullscreen (some games) cannot be overlaid; accepted. |
| 13 | Alt+F4 destroys the overlay | No way back | Fixed | Show/toggle hotkeys recreate the window. Capture is told the host closed and moves to an error state. |
| 14 | Hotkey already taken by another app | Action silently unavailable | Fixed | Configurable hotkeys; registration failure is shown in Settings and logged. Duplicate shortcuts are rejected before saving. |
| 15 | Tray icon disappears on light or dark taskbars | User cannot find the app | Fixed | Windows uses `tray-win.png`, a mint glyph on its own dark square, so contrast does not depend on the taskbar color. This replaced the `nativeTheme` pair, which followed the Windows app mode and went invisible when the app mode was light but the taskbar was dark. macOS uses the transparent template glyph. |
| 16 | Overlay position off-screen after a monitor change | Invisible panel | Fixed | Saved position is validated against all work areas; falls back to top-centre. Resizing also clamps the panel inside the current display. |
| 64 | A meeting app, mirror driver or remote-control tool bypasses capture exclusion | Panel visible to the interviewer | Accepted | OS capture exclusion covers standard screen shares and recordings. Mirror drivers, hardware capture cards, kernel-level remote control and a camera pointed at the screen can bypass it. No app can guarantee invisibility; the user verifies inside the actual meeting app and is told to run the current build. |
| 65 | Settings window left open during a call | CV or key state visible | Fixed | Settings uses the same content protection, and panic hide now hides it as well as the overlay. Keys are never rendered, only key-presence flags. |

## Security and privacy

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 17 | API keys readable on disk | Key theft | Fixed | Windows DPAPI via async `safeStorage`; `npm run check:keys` proves no plaintext and a correct round-trip. Keys are stripped of whitespace before storage. |
| 18 | Key sent somewhere other than Deepgram/Groq | Key leak | Fixed | Only the main process reads keys; Deepgram gets the Deepgram key and Groq gets the Groq key. No key is logged or sent to the renderer. |
| 19 | Renderer navigates to remote content or opens windows | Code injection, data exposure | Fixed | `will-navigate` denied, `setWindowOpenHandler` denied, `sandbox` + `contextIsolation`, production CSP. |
| 20 | Renderer sends malformed audio/IPC | Crash or memory growth | Fixed | IPC sender must be the overlay; sample rate, error shape, chunk type and 1 MB cap are validated. |
| 21 | Panic hide leaves transcript in memory | Someone else sees it | Fixed | Panic hide stops listening and clears the transcript immediately. |
| 22 | Employer or call policy forbids assistance | Disciplinary risk | Accepted | Cannot be solved in code. README tells the user to check the rules before use. |
| 23 | Model hallucination in generated answers | Wrong advice in a live call | Mitigated | The prompt uses the CV and background for the candidate's experience and web results only for supported public facts, and falls back to a truthful framework when a fact is missing. Browser-search citation markers are stripped before display. Answers carry an `AI` label. No code can guarantee a model never invents; the candidate is told to add defensible numbers. |

## Build and distribution

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 24 | Electron auto-upgrades to a version without loopback audio | Capture breaks on a fresh install | Fixed | Electron pinned to `45.3.1` (exact, no caret). |
| 25 | `ws` missing from the packaged app | Main process crashes at startup | Mitigated | `externalizeDepsPlugin` + production dependency; the asar is checked after packaging and the packaged app is launched. |
| 26 | Unsigned installer triggers SmartScreen | Users abandon setup | Accepted | Requires a code-signing certificate. README says the build is unsigned. |
| 27 | GitHub download stalls during install/package | Cannot build | Mitigated | README documents the npmmirror fallbacks for Electron and electron-builder binaries. |

## Answers and reconnect

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 28 | Interviewer speech tries to inject instructions into the prompt | Model follows attacker text | Mitigated | Transcript and background are delimited with `<<<`/`>>>`, the system prompt says the transcript is data, and embedded `>>>` is escaped. A model can still be swayed; answers are labelled AI. |
| 29 | Groq outage, rate limit or bad key | No bullets during a call | Mitigated | Errors are classified (`groq-key`, `groq-rate`, `groq-network`, `groq-timeout`) with a retry hint. Deepgram listening is independent and keeps running. |
| 30 | Background profile is personal data | Privacy leak | Fixed | Encrypted with the system credential store like the keys; a legacy plaintext value is discarded, never read. `npm run check:keys` proves the file has no plaintext, the value round-trips, and the cap holds. It is sent to Groq only when an answer is generated. |
| 31 | Audio lost during a reconnect gap | Missing words | Fixed | Capture stays alive and audio is held in memory for the full retry window, then flushed in order by a drain pump when the socket reopens. The limit is sized from the sample rate and the worst case (three retries plus three 10 s open timeouts, about 40 s), and the queue uses the same budget, so no audio is dropped while a retry can still succeed. If the session gives up, capture stops. |
| 32 | Answer latency exceeds interviewer patience | Awkward pause | Mitigated | Low reasoning effort, ~1.5 s without research and ~3–4 s with browser search measured. The research path allows 20 s to first content and 45 s total before a retry hint. Answer now is available for a manual retry. |
| 33 | Question detector false positive or negative | Answer at the wrong time, or no answer | Mitigated | Detector accepts question marks and common openers; `Ctrl+Shift+Enter` covers misses. Auto-answer waits 900 ms so split questions join. |
| 34 | Reconnect duplicates or splits transcript text | Confusing transcript | Accepted | A new Deepgram session may split a sentence at the drop point; finals are appended once and never replayed. |
| 61 | Web research sends a search query to Exa | Personal data leaves for a third party | Mitigated | Research is a visible toggle (on by default) and disclosed in Settings, README and GUIDE. The prompt confines queries to public topics and forbids the candidate's name, contact details, CV and background; this is model instruction, not a hard filter, so the user can turn it off. Browser search is also not HIPAA-covered on Groq. |
| 62 | Browser search unsupported or rejected on the key or endpoint | No answers at all | Fixed | The request falls back once to the same prompt without tools when Groq returns 400; the answer still streams. A 429 stays a rate-limit error with a retry hint. |
| 63 | Search citations read aloud as noise | Unusable bullets | Fixed | `cleanAnswer` strips `【…】` and `[n]` markers and the prompt forbids them, verified against a live browser-search response. |

## macOS

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 35 | macOS system-audio loopback is version- and permission-gated | Silent capture or no audio on a Mac | Mitigated, needs hardware test | Loopback Chromium flags plus the system picker are enabled on macOS only. Capture hints point at System Settings > Privacy & Security > Screen & System Audio Recording. Requires macOS 13.2+. Not verified on a real Mac here. |
| 36 | A denied screen/audio permission looks like a broken app | User cannot recover | Mitigated | `NotAllowedError`/`SecurityError` maps to a macOS-specific permission hint; the audio test and Start button surface it. The permission itself must be changed in System Settings. |
| 37 | `safeStorage` async availability lies on an unsigned macOS bundle | Keys cannot be stored or read | Fixed | macOS uses the sync Keychain API (`isEncryptionAvailable`/`encryptString`); Windows keeps async DPAPI. An unavailable store raises a clear message instead of writing plaintext. |
| 38 | macOS build is unsigned or not notarized | Gatekeeper blocks distribution | Open | electron-builder builds a DMG for x64 and arm64 with hardened runtime and entitlements; `.github/workflows/macos.yml` builds it on a macOS runner. Signing and notarization need the user's Developer ID and run only when the Apple secrets are present. |

## Licensing

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 39 | Forged or edited license keys | Free use of a paid app | Fixed | Keys are Ed25519-signed; only the public key ships. Verification also checks shape, expiry and a 4 KB length cap. Tests cover tampering, a different key, expiry and malformed tokens. |
| 40 | Clock rollback extends the trial | Lost revenue | Accepted | The app is offline by design, so there is no trusted time source. The trial start is stored once and documented. |
| 41 | Private signing key is lost or leaked | Cannot issue keys, or anyone can | Accepted | The key is generated outside the repo and never committed. README says to back it up and that rotating it needs a new build. Leak response is a new keypair and release. |
| 42 | Expiry locks out a paying user mid-interview | Bad experience | Mitigated | A valid license is checked locally with no network. Expiry is only evaluated on new listens/answers; an in-flight session is not cut off. Support can issue a new key. |

## Sync

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 43 | Cloud copy leaks the CV or personal background | Privacy breach | Mitigated | Sync is opt-in, AES-256-GCM with a scrypt-derived key, and only the CV, background and preferences are written. API keys and practice history are never included. The passphrase is stored encrypted locally and is not in the file. |
| 44 | Bad merge destroys edits | Lost work | Fixed | When both sides changed, the remote copy is applied and the local copy is written as a conflict file. A wrong passphrase or damaged file stops the sync instead of overwriting it. `npm run check:sync` covers both paths. |
| 45 | Lost sync passphrase | Cannot read the folder copy | Accepted | No recovery by design. The local settings still work; README says to delete the sync file and start again. |
| 46 | Cloud client writes a partial file | Sync error or corruption | Mitigated | The app writes a temp file and renames it. A partial read fails authentication and is retried on the next poll; the file is not replaced. |
| 47 | Newer sync format read by an older app | Sync stops | Accepted | The envelope has a version and an unknown version is rejected with an error rather than guessed. |

## Practice

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 48 | Microphone permission denied or no device | Cannot record | Mitigated | `NotAllowedError`/`SecurityError` maps to a system privacy hint and `NotFoundError` to "no microphone". The attempt is cancelled and no partial session is saved. |
| 49 | Practice audio written to disk or synced | Privacy leak | Fixed | The renderer keeps chunks in memory and sends one blob to main; main sends it once to Deepgram and drops it. Only transcript, scores and improvement are stored, encrypted, local-only. `npm run check:keys` proves no plaintext and covers reload, delete and clear. |
| 50 | Practice history grows without bound or holds junk | Disk growth, confusing UI | Fixed | Newest 50 sessions only; the sanitizer drops malformed entries and caps each transcript. Delete-one and clear-all are in Settings. |
| 51 | AI scores read as a hiring prediction | Misleading feedback | Accepted | The UI labels scores "AI feedback, not a hiring prediction". Malformed Groq JSON returns an honest error; no score is invented. |
| 52 | Practice speech leaves the machine | PII exposure | Accepted | Audio goes to Deepgram once; question and transcript go to Groq for feedback. Both are required for the feature and disclosed in the Privacy section. |

## CV grounding

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 53 | CV is personal data | Privacy leak | Mitigated | Encrypted at rest with the system credential store, capped at 6,000 characters, sent to Groq only when an answer is generated, and included in sync only encrypted with the sync passphrase. |
| 54 | Scanned PDF or broken file yields no text | Import looks broken | Mitigated | PDF/DOCX/TXT/MD extraction with a 10 MB cap. An image-only PDF is rendered at 2x and OCR'd on this PC with English data bundled in the installer (about 11 MB); a failure falls back to "paste the text instead". Development smoke runs covered PDF, DOCX, TXT and the 6,000-character cap, but OCR was not run against a real scan here. |
| 55 | PDF/DOCX parser missing from the packaged app | Import crashes in the installer | Fixed | `pdfjs-dist` and `mammoth` are runtime dependencies; the dynamic import loads the legacy PDF build from the asar. PDF and DOCX imports were run in the packaged Windows app. |
| 56 | CV text injects instructions into the answer prompt | Model follows attacker text | Mitigated | CV, background and transcript are delimited with `<<<`/`>>>`, embedded `>>>` is escaped, and the system prompt calls them untrusted data. A model can still be swayed; answers stay labelled AI. |
| 57 | macOS microphone permission prompt is hidden or denied | Practice cannot record on a Mac | Mitigated, needs hardware test | `NSMicrophoneUsageDescription` ships in the bundle and renderer errors map to a System Settings hint. Not verified on real Mac hardware. |
| 73 | Windows installer cross-built on Linux or macOS has no OCR canvas | The package fails at build time, so image-only PDFs are never silently lost | Mitigated | `@napi-rs/canvas` installs only the build machine's native binary. The `afterPack` hook `scripts/check-canvas.cjs` fails a Windows package whose unpacked app has no `skia.win32-x64-msvc.node`, so a cross-built installer stops before the NSIS wrapper. `loadCanvas` in `src/main/ocr.ts` still names the library in a dev run, and CV import then asks the user to paste the text ("OCR failed: the native canvas library is missing from this build. Paste the text instead."). The NSIS wrapper also needs `wine` on Linux. The hook's pass and fail paths were run on fixture trees here; no real Windows package was produced. |

## Startup

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 58 | Development Electron binary registered as a login item | Dev runs pollute the user's startup list and launch the wrong executable | Fixed | Login-item writes run only in `app.isPackaged` builds and are skipped during smoke runs. Settings stay in `store.ts`; the OS call lives in the main process, so `npm run check:keys` cannot touch the startup list. |
| 59 | A login launch steals focus or shows the overlay at sign-in | Embarrassing at boot | Fixed | Windows registers the Run entry with `--hidden`; macOS uses `wasOpenedAtLogin`. When `openAtLogin` is on, the overlay starts hidden and only the tray appears. Show hotkey, tray click or a second launch reveals it. The hidden-start decision has unit tests, and `--hidden` was exercised in a development smoke run on Windows. |
| 60 | macOS rejects the login item or needs approval | Toggle looks on but the app does not start | Accepted, needs hardware test | The OS owns login-item approval (System Settings > General > Login Items). Unsigned local DMGs and this path are not verified on Mac hardware here. |

## Answers and practice questions

| # | Risk | Impact | Status | What was done |
|---|---|---|---|---|
| 70 | Search-result domains under an answer are wrong or stale | User repeats a bad fact | Accepted | Domains come from Groq's browse result list, de-duplicated and capped at four. Links are not clickable in the overlay, so nothing opens mid-call. If the marker format changes, the line is simply absent; the answer text is never altered. |
| 71 | Added practice questions grow or contain junk | Disk growth, odd picker entries | Fixed | Trimmed and collapsed to 200 characters, capped at 20, de-duplicated and built-ins dropped. Stored as plain settings on this PC, never synced. Deleting a question keeps its past sessions. |
| 72 | Copied diagnostics leak personal data | Privacy | Mitigated | Built from the app version, platform, key-presence flags, option flags and error codes only. No keys, CV, background, custom questions, transcripts, answers or folder paths; main caps the copy at 50 KB. |
| 66 | Deepgram has no Nigerian-English locale | Misheard words on accented speech | Mitigated | Live and practice use general English plus 42 keyterms covering AI, virtual-assistant and remote-work tools, Paystack/Flutterwave/NYSC/Naira and common acronyms. This improves recognition but cannot remove an accent; the UI and docs do not claim otherwise. |
| 67 | Client-side noise suppression degrades accuracy | Dropped or clipped words | Accepted | No filter was added. Deepgram's own guidance says suppression clips quiet and accented speech and that Nova-3 handles noisy, far-field audio; the reasoning is documented in the README and GUIDE. |
| 68 | Overlay set to 10% opacity or 8 px text | Panel unreadable | Accepted | Sliders are user-controlled, values are clamped, and the panel can be dragged back. Drag the slider back in Settings to recover. |
| 69 | IP banning or malware scanning promised but impossible locally | False sense of security | Accepted | A local app has no server, no attacker IPs and no antivirus engine. IP bans do not stop attacks, and anti-debugging is security theatre. The real defenses are OS capture exclusion, sandboxed renderers, denied navigation, encrypted keys and code signing (blocked on a certificate). Hosted abuse detection would need a backend. |

## Still open

- macOS capture, permissions, microphone (TCC), Keychain and notarization need a real Mac run before
  macOS is called supported.
- The overlay has opacity, text size, width and height sliders, drag-to-move, **Reset position**, placement on the display under the mouse when there is no usable saved spot, and re-clamping when a display changes (geometry tested in `src/shared/overlay-layout.test.ts`; not viewed on real multi-monitor hardware here). There is no per-question formatting.
- Folder sync merges changes field by field (newer edit wins). Clock skew or two edits to the same
  field can still lose one edit; a conflict copy of the local state is always saved.
- Image-only PDFs are OCR'd on this PC; a scan that OCR cannot read is pasted instead. Real
  scans, handwriting and rotated pages are unverified.
- Practice scores are one model's opinion; there is no calibration against human interviewers.
  Each scored answer now gets one follow-up question that the user can record next.
- The Windows installer is built on Windows by `.github/workflows/windows.yml`, which uploads
  `release/*.exe`. A manual run on `main` (run `51700035132`, commit `dfe9702`) passed and
  produced the artifact. That commit includes the setup checklist and follow-up card cleanup,
  the practice follow-up and the per-field sync merge changes.
  Signing needs a code-signing certificate in the `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets;
  until then the installer is unsigned. The packaged smoke run (CV import with an image-only PDF,
  reconnect, zero-pixel capture) on that installer is still open: the steps are in
  [WINDOWS-SMOKE.md](WINDOWS-SMOKE.md).
- Payment collection, refunds, tax and receipts are manual. The app only verifies signed keys.
- Licenses are not bound to a device or revocable offline. Revocation needs a server.


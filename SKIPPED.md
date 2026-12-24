# Skipped features: challenges, risks and what shipped

This is the working analysis for the features that were once out of scope. The local-first versions
are built; the remaining work is hardware, payment operations and product decisions, not code that
can be faked.

## Status

| Feature | Status | What is still needed |
|---|---|---|
| Reconnect gap | Fixed | Socket queue drains in order before new audio; the reconnect gap buffer covers the whole retry window. |
| CV grounding | Shipped | OCR for image-only PDFs with bundled English data. |
| Web research | Shipped with Groq browser search, a visible toggle and source domains under the answer | Search is public-fact only and the source list is unlinked text. |
| Practice | Shipped with mic answers, AI scoring, encrypted history and your own questions | A real Mac microphone-permission run. |
| Overlay controls | Shipped opacity, text size, width and height, drag to move, Reset position, placement on the display under the mouse and re-clamp on display changes, stored locally | Per-question formatting. |
| Accent and role coverage | General English, 42 keyterms and six AI/VA/remote practice questions | Deepgram publishes no Nigerian-English locale; residual accent errors remain. |
| Screen-share hiding | Overlay and Settings use OS capture exclusion; panic hides both | Cameras, capture cards, mirror drivers and kernel remote control can still see the screen. |
| Abuse response | Local hardening only | IP bans, malware scanning, anti-debugging and revocation need a server or OS antivirus and are not faked. |
| macOS support | Code, DMG packaging and CI done | A real Mac to verify capture, screen/microphone permissions and Keychain, then Developer ID signing and notarization. |
| Billing | Offline trial and signed licenses shipped | Payment collection, refunds, receipts, tax and legal copy are manual. |
| Cloud sync | Encrypted-folder sync shipped, now including the CV | A hosted backend only if accounts, revocation or device limits are wanted. |

## macOS support

The app was Windows-shaped: WASAPI loopback through `getDisplayMedia`, DPAPI storage, a Windows
installer and Windows-first hotkeys.

**What shipped**

- `src/main/secrets.ts` selects storage per platform: async DPAPI on Windows, sync Keychain
  `safeStorage` on macOS. Store errors now say "system credential encryption", and a missing store
  refuses to write rather than falling back to plaintext.
- Chromium's macOS loopback features are enabled only on macOS, and the capture handler uses
  `useSystemPicker: true` there because ScreenCaptureKit audio needs Electron's own picker.
- Capture errors carry macOS-specific hints (Screen & System Audio Recording, output device).
- `electron-builder.yml` has a `dmg` target for x64 and arm64 (no ZIP), hardened runtime, an
  entitlements file, screen-capture and microphone usage descriptions.
- `npm run package:mac` builds the DMG locally; `npm run package:mac:release` adds notarization once
  `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` are set.
- `.github/workflows/macos.yml` builds the DMG on a `macos-latest` runner with the same optional
  signing secrets.
- The menu bar icon is a template image so it follows light/dark appearance.

**Challenges that remain**

- **System audio is version- and permission-gated.** macOS 13.2+ can capture system audio without a
  kernel extension; older versions cannot. Electron's custom picker plus `audio: "loopback"` has
  known failures (electron/electron#52738); the flags and system picker here still need a real
  hardware run. If the picker does not offer audio, the app records silence.
- **Screen Recording / System Audio Recording permission.** The first capture triggers a TCC prompt.
  A hidden overlay may not surface it clearly. If denied, capture can return silence rather than a
  useful error, and the user must fix it in System Settings.
- **Keychain.** Async availability can report true on an unsigned bundle while encryption still fails
  (electron/electron#55433), which is why macOS uses the sync API. Existing Windows DPAPI blobs
  cannot be decrypted on macOS; keys must be re-entered.
- **Hotkeys and UX.** Defaults are still `Control+Shift+…`; they work on macOS and can be rebound.
  Overlay levels, Spaces and full-screen behaviour differ and have not been reviewed on hardware.
- **Packaging.** A macOS build must be produced on macOS. It needs an `.icns`, hardened runtime,
  entitlements, Developer ID signing and notarization. An unsigned DMG is blocked by Gatekeeper. CI
  produces the DMG; the current artifact is unsigned until Apple secrets are added.

**Risks**

- Shipping a Mac build that records silence is worse than not shipping one.
- A denied TCC prompt is sticky and can look like a broken app.
- Keychain prompts or failures can block settings and key storage.
- Notarization requires an Apple Developer account and macOS CI.

**Next steps**

1. Run `npm run package:mac` on the Mac and open the unsigned app.
2. Start listening against a video call and confirm words appear; test the permission prompt and a
   denied permission.
3. Re-enter keys, confirm they survive a restart (Keychain), and check hotkeys/overlay on a second
   display and a full-screen call. Record a practice answer and test the microphone prompt and a
   denied permission.
4. Sign and notarize with `npm run package:mac:release`, then test the notarized DMG on a clean Mac.

## Billing

There was no payment, trial, entitlement or license check.

**What shipped**

- A 14-day trial starts on first launch and is stored in the settings file.
- Licenses are compact Ed25519 tokens: `IC1.<base64url payload>.<base64url signature>` with
  `{ v, email, plan, issued, expires }`. The app ships only the public key; verification checks the
  signature, shape and expiry, with a 4 KB cap.
- `scripts/make-license-key.cjs` generates the keypair outside the repo, and
  `scripts/issue-license.cjs <email> [days|lifetime]` prints a key. The private key for this build was
  generated at `~/.interview-coach-license/private.pem` and is not committed.
- Settings shows trial days left, the licensed email and expiry, and activates a pasted key.
- Listening, answers and practice are gated; a valid license works fully offline. An in-flight
  session is not cut off when a license expires.

**Challenges that remain**

- **Payment collection.** Stripe, Paddle or Lemon Squeezy need an account, checkout, receipts,
  refunds and tax/VAT handling. Until then, keys are issued manually after payment.
- **Identity and devices.** No account system exists. Licenses are not bound to a device, not
  revocable and not transferable in a controlled way; a leaked key works until it expires.
- **Compliance.** PCI scope, privacy policy, terms, refund policy and tax registration are product
  and legal work, not code.
- **Pricing.** Plan names, trial length and price are product decisions.

**Risks**

- Charging a user who then cannot unlock the app, or locking out a paying user when validation fails.
- Leaked private key or forged licences.
- Refund, chargeback and tax liability.
- Clock rollback extends the trial; offline validation cannot prevent it.

**Full path if this grows**

Provider-hosted checkout, a small webhook backend that issues the same signed tokens, a device-limit
field in the payload, and a revocation list checked when online. The app already verifies the token,
so the backend only needs to sign and deliver it.

## Cloud sync

Settings and **Your background** were local-only.

**What shipped**

- **Sync** in Settings picks a folder inside OneDrive, Dropbox or iCloud Drive and asks for a
  passphrase (8+ characters).
- The app writes `interview-coach-sync.json` with AES-256-GCM, a random salt/IV and a
  scrypt-derived key. Only the CV, background, click-through and hotkeys are included; API keys and
  practice history never are.
- The passphrase is stored encrypted by the system credential store, so it is not retyped.
- The folder is polled every five seconds. A changed file is decrypted and applied; a local change
  is written with a temp file and rename.
- If both sides changed, the app merges field by field (background, CV, click-through, hotkeys).
  The newer edit wins per field, and the local copy is still saved as
  `interview-coach-sync.conflict-<time>-<device>.json` in case the same field changed on both sides.
  A wrong passphrase or damaged file stops the sync instead of overwriting it.
- `mergeSyncPayload` is tested in `src/shared/sync.test.ts`. `npm run check:sync` covers encryption,
  remote apply, the conflict copy, per-field merge and the wrong-passphrase guard.

**Challenges that remain**

- **Timestamps decide ties.** Per-field merge compares each device's edit time, so clock skew can
  pick the wrong side for a field edited on both devices. The conflict copy still holds the loser.
- **Clock skew.** The file carries `updatedAt` for display only; change detection uses a content
  hash, so a wrong clock does not cause false writes.
- **PII.** The CV and background are personal data. They leave the machine only when the user turns
  sync on, and only encrypted. There is no server-side deletion because there is no server.
- **Offline and multi-device.** Edits made offline are marked dirty and pushed on the next launch.
  Two devices writing at the same moment produce a conflict copy on the loser, never a silent loss.
- **Trust.** Sync is opt-in and can be turned off; the folder copy is left in place so the user can
  delete it deliberately.

**Risks**

- Data loss from bad merges, a lost passphrase or a deleted cloud folder.
- A synced API key would leak every provider credential at once; keys are excluded by design.
- A cloud provider can read file metadata and the fact that the app is used, but not the contents.

**Full path if this grows**

Auth + backend + per-user keys, for accounts, revocation, device limits and a web view. The current
file format can stay as the offline cache.

## CV grounding

**What shipped**

- Settings → **Your CV** accepts PDF, DOCX, TXT or MD, or pasted text. `pdfjs-dist` (legacy build)
  extracts PDF text and `mammoth` extracts DOCX; files are capped at 10 MB and the saved CV at 6,000
  characters, with a truncation notice on import.
- The CV is encrypted in the settings file, sent to Groq only when an answer is generated, and
  included in encrypted folder sync. It never goes to Deepgram.
- The prompt uses the CV and background for the candidate's experience and web results only for
  supported public facts; if a fact is missing, the model gives a truthful framework instead of
  inventing experience.
- With **Research public facts** on, Groq's built-in `browser_search` (Exa-backed) covers current
  company, product and industry facts. Streaming, tool events, latency and citation stripping were
  verified against the live API; a 400 from the tool path retries once without tools. Up to four
  result domains are shown under the answer in the overlay and Settings.
- The answer prompt is written for speech: first person, contractions, varied sentence length, one
  concrete detail per bullet, no resume phrases or buzzwords.
- An image-only PDF is rasterized at 2x and read with Tesseract on this PC. The English language
  data ships in the app and is copied to the user data folder on first use, so OCR needs no network.
- Development smoke runs imported a PDF, a DOCX and a 6,500-character TXT (capped to 6,000),
  then generated an answer that cited the saved CV facts.

**Challenges that remain**

- **Scanned PDFs.** Image-only PDFs have no text layer, so the app renders their first eight pages
  on this PC and reads them with Tesseract using English data bundled in the installer (about 11 MB).
  If OCR also finds nothing, import returns "No text was found in that file… paste the text
  instead." Real scanned CVs, handwriting and OCR of a rotated page were not run here.
- **Packaged Windows smoke run.** The packaged build could only be attempted here, on Linux.
  `npm run package` stops at the `afterPack` check in `scripts/check-canvas.cjs` because
  `@napi-rs/canvas` installed only the Linux binary, so it never reaches the NSIS wrapper (which
  would also need `wine`). `.github/workflows/windows.yml` now builds the installer on a real
  `windows-latest` runner and uploads `release/*.exe` (signed only when the `WIN_CSC_LINK` and
  `WIN_CSC_KEY_PASSWORD` secrets are set). Running that installer through the packaged CV import,
  reconnect and zero-pixel capture checks on a Windows machine is still open. The steps are in
  [WINDOWS-SMOKE.md](WINDOWS-SMOKE.md).
- **Legacy `.doc`.** Only DOCX is supported. Users must export to PDF/DOCX/TXT.
- **Extraction quality.** Multi-column layouts can interleave lines. The user can edit the text
  before saving.
- **PII.** A CV is more identifying than a short background. Provider calls and local encryption are
  disclosed in Settings → Privacy.

**Risks**

- A wrong or stale CV produces confident but wrong answers; the user can edit or clear it.
- An import failure can look like a broken app; every failure has a plain-language hint.

## Practice mode

Shipped as a full practice loop in Settings: pick a question, record one spoken answer, get a
transcript and AI feedback, and review the encrypted local history.

**What shipped**

- The renderer records with `MediaRecorder` (`audio/webm;codecs=opus`), sends one in-memory blob to
  main, and main makes one Deepgram pre-recorded request. Audio is never written to disk.
- The transcript goes to Groq (`openai/gpt-oss-120b`) with a JSON-only rubric: clarity, structure,
  evidence and brevity at 1–5 each, plus one concrete improvement.
- Feedback is labelled "AI feedback, not a hiring prediction". Malformed Groq JSON becomes an honest
  error; no scores are invented.
- The newest 50 sessions (question, transcript, scores, improvement, timestamp, duration) are stored
  encrypted in the settings file. Delete-one and clear-all are in the same card; history is never
  synced.
- Your own practice questions can be added beside the built-in ten: up to 20 lines, 200 characters
  each, trimmed and de-duplicated. They are plain settings on this PC and are not synced.
- Practice is disabled while listening, so a live answer is not overwritten.
- `practice.test.ts` covers feedback parsing, history sanitizing, question sanitizing and transcript
  reading; `npm run check:keys` proves encryption, the 50-session cap, reload, delete, clear and
  custom-question persistence. A packaged Windows run produced a real transcript and scores.

**Challenges that remain**

- **Microphone permission.** This is a new TCC surface on macOS and has not been verified on real
  hardware. `NSMicrophoneUsageDescription` ships in the bundle.
- **Subjective scoring.** One model's opinion, uncalibrated against human interviewers. It is
  labelled as AI feedback, not a hiring prediction.
- **Question bank can now grow.** Add your own questions. Each scored answer gets one follow-up
  question, and a button starts a recording of that follow-up. There is still no full interview
  simulation.
- **Answer length.** Recordings over 25 MB are rejected with a hint; there is no streaming upload.

**Risks**

- False confidence from a toy score.
- Privacy of spoken answers; Deepgram and Groq calls are required for the feature.
- Scope creep into a full mock-interview product.

## Overlay controls

**What shipped**

- Four persisted settings: opacity 0.1-1, text 8-24 px, width 240-600 and height 200-800.
- Main applies native opacity and clamps the panel inside the current display; the overlay renderer
  receives the font size over `settings:changed`.
- Settings shows sliders. Releasing the pointer, an arrow key or blur saves; values are local and
  excluded from folder sync.
- Drag to move saves the position 400 ms after the move. **Reset position** in Settings moves the
  panel to the top of the display under the mouse. A new install, or a saved position that is off
  every screen, opens on the display under the mouse. Removing or resizing a display re-clamps the
  panel into the nearest work area. `clampToWorkArea` and `defaultOverlayPosition` are tested in
  `src/shared/overlay-layout.test.ts`; multi-monitor behaviour was not viewed on hardware.

**Residual risk**

- A very small or very transparent panel is unreadable; it is user-controlled and recoverable from
  Settings.
- Width and height are window bounds, not a reflow guarantee. Long bullets can still clip at the
  smallest sizes.

## Accent, noise and role coverage

**What shipped**

- Deepgram publishes no `en-NG` locale. Live and practice use general English (`en`) plus 42
  keyterms covering AI, virtual-assistant and remote-work tools, Nigerian terms and common acronyms.
- Six AI, virtual-assistant and remote-work questions joined the built-in practice list.
- No client-side noise suppression. Deepgram's own guidance says suppression clips quiet and accented
  speech; Nova-3 is chosen for noisy, far-field calls.

**Residual risk**

- Keyterm boosting can misfire on similar-sounding words. Terms are distinctive and unweighted.
- No accent removal is claimed or possible; transcription errors remain possible on any accent.

## Security requests not built

- **IP banning.** A local app has no server and never sees an attacker's IP. Address bans also do not
  stop the attacks that matter here. A hosted abuse service would be required.
- **Malware sniffing.** The app is not an antivirus and does not scan other processes. Windows
  Defender and SmartScreen own that surface.
- **Anti-debugging or process hiding.** Security theatre; a determined user can patch an offline
  Electron app. Code signing and server checks are the real levers, and signing is blocked on a
  certificate.
- **An undetectable guarantee.** OS capture exclusion hides the panel from standard screen shares and
  recordings, not from cameras, capture cards, mirror drivers or kernel remote control. Marketing
  must not claim otherwise.

## Reconnect gap

**What changed**

- Backpressured audio now goes into the same queue used before the socket opens (`routeChunk`).
  On recovery a drain pump sends the queue in order, oldest first, as the socket frees room; the
  old `bufferedAmount` drop path is gone.
- The queue is bounded by the reconnect-gap byte budget (`gapLimit(sampleRate)`, about 40 s at
  48 kHz), not a chunk count. A full gap flush therefore fits instead of being cut off at the old
  5 s guard; only audio past that whole budget is dropped, oldest first.
- The retry budget is reset only after a session has stayed open for 10 seconds (`afterDrop` in
  `src/shared/reconnect.ts`). A socket that opens and closes at once, even if it transcribes,
  uses up the three retries and ends in a fatal error instead of reconnecting forever.
- The reconnect gap is held separately by `pushGap` and sized from the capture rate and the
  worst-case retry window: three retries (1 s, 2 s, 4 s) plus three 10 s open timeouts, about 40 s.
  At 48 kHz mono 16-bit that is about 3.8 MB. It is flushed in order on `onOpen`.
- Both buffers are memory-only, so the privacy claim holds.

**Residual risk**

- If all three retries fail, the listener goes to `fatal` and stops capture. There is no session left
  to continue into; that is a deliberate bound, not a silent drop.
- If a connected socket stays backpressured past the whole gap budget, the oldest queued audio is
  dropped. A working socket drains well before that; the queue is the guard against unbounded
  memory.

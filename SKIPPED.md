# Skipped features: challenges, risks and what shipped

This is the working analysis for the four features that were left out of scope. Three of them are
now built in their local-first form; the remaining work is hardware, payment operations and product
decisions, not code that can be faked.

## Status

| Feature | Status | What is still needed |
|---|---|---|
| Reconnect gap | Fixed | Buffer is sized to the whole retry window, not 1 MB. No audio is dropped while a retry can still succeed. |
| Practice mode | Text-only version shipped | Decide whether microphone answers, scoring and history are wanted. |
| macOS support | Code and packaging done | A real Mac to verify capture/permissions/Keychain, then Developer ID signing and notarization. |
| Billing | Offline trial and signed licenses shipped | Payment collection, refunds, receipts, tax and legal copy are manual. |
| Cloud sync | Encrypted-folder sync shipped | A hosted backend only if accounts, revocation or device limits are wanted. |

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
- `electron-builder.yml` has `dmg`/`zip` targets for x64 and arm64, hardened runtime, an
  entitlements file and a screen-capture usage description.
- `npm run package:mac` builds locally; `npm run package:mac:release` adds notarization once
  `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` are set.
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
  entitlements, Developer ID signing and notarization. An unsigned DMG is blocked by Gatekeeper.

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
   display and a full-screen call.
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
  scrypt-derived key. Only the background, click-through and hotkeys are included; API keys never
  are.
- The passphrase is stored encrypted by the system credential store, so it is not retyped.
- The folder is polled every five seconds. A changed file is decrypted and applied; a local change
  is written with a temp file and rename.
- If both sides changed, the remote copy wins and the local copy is written as
  `interview-coach-sync.conflict-<time>-<device>.json`. A wrong passphrase or damaged file stops the
  sync instead of overwriting it.
- `npm run check:sync` covers encryption, remote apply, the conflict copy and the wrong-passphrase
  guard.

**Challenges that remain**

- **Conflict resolution is whole-file, not a merge.** The user keeps both versions but must copy
  fields across by hand. Field-level merge needs a base revision per field and is not worth it for
  three settings.
- **Clock skew.** The file carries `updatedAt` for display only; change detection uses a content
  hash, so a wrong clock does not cause false writes.
- **PII.** The background is personal data. It leaves the machine only when the user turns sync on,
  and only encrypted. There is no server-side deletion because there is no server.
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

## Practice mode

Shipped as a text-only rehearsal in Settings: pick a common question, press **Ask**, and get the same
grounded three bullets. It is disabled while listening and captures no audio.

**Remaining challenges if it grows**

- Microphone answers add a new permission and a recording/privacy surface; recordings need consent,
  encryption and deletion.
- Scoring is subjective. LLM feedback can be inconsistent or invent praise/criticism; it must be
  labelled AI and should not be presented as a hiring prediction.
- A question bank, timer, history and progress view are product scope, not a small add-on.

**Risks**

- False confidence from a toy score.
- Privacy of recorded answers.
- Scope creep into a full mock-interview product.

## Reconnect gap

**What changed**

- The gap buffer is no longer a fixed 1 MB. `gapLimit(sampleRate)` sizes it from the capture rate and
  the worst-case retry window: three retries (1 s, 2 s, 4 s) plus three 10 s open timeouts, about
  40 s. At 48 kHz mono 16-bit that is about 3.8 MB.
- Audio is flushed in order on `onOpen`, and audio that arrives during the handshake stays in the
  same queue. A retry that never opens no longer throws its gap away.
- The queue is still memory-only, so the privacy claim holds.

**Residual risk**

- If all three retries fail, the listener goes to `fatal` and stops capture. There is no session left
  to continue into; that is a deliberate bound, not a silent drop.
- The hard cap remains a guard against a stuck state machine. If it is ever reached, the oldest audio
  is dropped; with the retry budget sized correctly this should not happen in normal operation.

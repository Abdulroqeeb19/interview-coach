# Skipped features: challenges, risks and paths

This is the working analysis for the four features that were left out of scope. The reconnect-gap
risk is fixed in code; text-only practice is shipped. macOS, billing and cloud sync still need a
product or credential decision, so they are not faked here.

## Status

| Feature | Status | What is still needed |
|---|---|---|
| Reconnect gap | Fixed | Buffer is sized to the whole retry window, not 1 MB. No audio is dropped while a retry can still succeed. |
| Practice mode | Text-only version shipped | Decide whether microphone answers, scoring and history are wanted. |
| macOS support | Analysed, not built | A Mac for capture/permission testing and an Apple Developer ID for signing/notarization. |
| Billing | Analysed, blocked | Provider, price IDs, backend/webhook, signing key and legal copy. |
| Cloud sync | Analysed, blocked | Backend/auth choice, or approval of the encrypted-folder variant. |

## macOS support

The app is Windows-shaped today: WASAPI loopback through `getDisplayMedia`, DPAPI storage, a Windows
installer and Windows-first hotkeys.

**Challenges**

- **System audio is version- and permission-gated.** macOS 13.2+ can capture system audio without a
  kernel extension; older versions cannot. Electron's custom screen picker plus `audio: "loopback"`
  has known failures on current macOS (electron/electron#52738); some versions need Chromium feature
  flags, and newer versions changed the CoreAudio Tap path again.
- **Screen Recording / System Audio Recording permission.** The first capture triggers a TCC prompt.
  A hidden overlay may not surface it clearly. If denied, capture can return silence rather than a
  useful error, and the user must fix it in System Settings.
- **Keychain instead of DPAPI.** `safeStorage` uses Keychain on macOS. Async availability can report
  true on an unsigned bundle while encryption still fails (electron/electron#55433). Existing
  Windows DPAPI blobs cannot be decrypted on macOS; keys must be re-entered.
- **Hotkeys and UX.** `Control+Shift+…` defaults are wrong for Mac users; `CommandOrControl` and a
  Dock/tray review are needed. Overlay levels, Spaces and full-screen behaviour differ.
- **Packaging.** A macOS build must be produced on macOS. It needs an `.icns`, hardened runtime,
  entitlements, Developer ID signing and notarization. An unsigned DMG is blocked by Gatekeeper.
- **Testing.** There is no Mac in this environment. Capture, permission prompts, Keychain and
  notarization cannot be verified here.

**Risks**

- Shipping a Mac build that records silence is worse than not shipping one.
- A denied TCC prompt is sticky and can look like a broken app.
- Keychain prompts or failures can block settings and key storage.
- Notarization requires an Apple Developer account and macOS CI.

**Smallest complete path**

1. Gate the app to macOS 13.2+ and show a clear unsupported-version message.
2. Add a platform secrets adapter with a sync Keychain fallback and a clear "re-enter keys" migration.
3. Resolve the custom-picker/loopback issue on real hardware (system picker or supported flags).
4. Add permission preflight and macOS-specific capture hints.
5. Add `mac` build targets, entitlements and a macOS CI job; sign and notarize.
6. Verify on Intel and Apple Silicon before calling it supported.

## Billing

There is no payment, trial, entitlement or license check.

**Challenges**

- **Provider and backend.** Stripe, Paddle or Lemon Squeezy all need an account, price IDs, a
  webhook endpoint, license issuance, refunds, receipts and tax/VAT handling.
- **Secrets.** A desktop app can be unpacked. A provider secret in the app is a leak; entitlement
  checks must be server-issued and locally verifiable, not a client-side boolean.
- **Offline use.** Interviews happen on locked-down networks. A license needs a signed offline token
  with an expiry/grace period and a restore path.
- **Identity and devices.** No account system exists. Email/licence identity, device limits,
  transfer, revocation and "restore purchase" all need decisions.
- **Compliance.** PCI scope, privacy policy, terms, refund policy and tax registration are product
  and legal work, not code.
- **Pricing.** Plan names, trial length and price are product decisions.

**Risks**

- Charging a user who then cannot unlock the app, or locking out a paying user when validation fails.
- Leaked provider secrets or forged licences.
- Refund, chargeback and tax liability.
- A paywall added without a pricing decision can break existing users.

**Smallest complete path**

- Provider-hosted checkout, a small backend webhook, and an Ed25519-signed offline licence token
  (plan, expiry, device limit). The app ships only the public key.
- 14-day trial, grace period, restore purchase, and a support path for failed validation.
- Needs provider account, price IDs, webhook secret, signing key and legal copy.

## Cloud sync

Settings and **Your background** are local-only.

**Challenges**

- **Backend and auth.** Accounts, a database, per-user encryption keys, schema migrations, rate
  limits, offline queue and account recovery.
- **Conflict resolution.** Last-write-wins destroys edits. Profile and preferences need versioning
  or field-level merge, plus tombstones for deletes.
- **PII.** The background is personal data. Server-side encryption, key management, deletion and
  export are required. API keys should not sync at all: syncing them widens the blast radius.
- **Offline and multi-device.** Edits made offline must merge without loops or duplicate writes.
- **Trust.** Users may not want interview background in a cloud; sync must be opt-in and deletable.

**Risks**

- Data loss from bad merges, account takeover, PII leak and regulatory exposure.
- Sync loops and duplicate writes.
- A synced API key leaks every provider credential at once.

**Smallest complete path (no backend)**

- "Sync folder": the user picks a folder inside OneDrive, Dropbox or iCloud Drive. The app writes an
  encrypted, versioned settings blob; a passphrase-derived key (scrypt/Argon2 + AES-GCM) makes it
  portable across devices. Only profile and preferences sync; keys never do. Divergence creates a
  conflict copy instead of overwriting.
- This uses the user's existing cloud drive and needs no account or server.

**Full path**

- Auth + backend + per-user keys. Needs a provider and deployment decision.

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

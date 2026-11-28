# Licensing and selling Interview Coach

The app uses **offline Ed25519 license keys**. A key is a signed text token that the app verifies
on the machine. There is no license server, no account and no device registration.

- New install: 14-day trial (`TRIAL_DAYS` in `src/shared/license.ts`).
- Buyer activation: Settings → **License** → paste the `IC1.…` key → **Activate**.
- Key format: `IC1.<base64url payload>.<base64url signature>`.

## 1. One-time seller setup

The signing key is the whole business. Treat it like a bank password.

1. Generate the keypair once (skip if `~/.interview-coach-license/private.pem` already exists):

   ```powershell
   node scripts/make-license-key.cjs
   ```

   On Windows the default path is `%USERPROFILE%\.interview-coach-license\private.pem`.

2. Copy the printed public key into `PUBLIC_KEY` in `src/main/license.ts`, then rebuild and ship
   that build. The public key in the app must match the private key you sign with.

3. Back up the private key somewhere offline (password manager attachment or encrypted USB). Never
   commit it, upload it, or put it in the installer.

4. If you ever rotate the keypair, every previously sold key stops working in the new build unless
   you keep the old public key alongside the new one. Rotating needs an app update.

## 2. Issuing a key after payment

```powershell
# 12 months
node scripts/issue-license.cjs buyer@example.com 365

# lifetime
node scripts/issue-license.cjs buyer@example.com lifetime

# non-default private key location
node scripts/issue-license.cjs buyer@example.com 365 D:\keys\private.pem
```

The command prints one `IC1.…` line. Send exactly that to the buyer. The email is embedded in the
key, so issue one key per buyer; do not reuse a key as a generic unlock code.

Test a new key by pasting it into Settings → **License** before sending it. A wrong key shows
"That license key is not valid or has expired."

### Delivery template

```text
Thanks for buying Interview Coach.

Your license key (paste it under Settings > License > Activate):

IC1...

It works offline and does not create an account. Keep the key private; it is not tied to one PC.
Setup guide: <link to GUIDE.md or your hosted copy>
```

## 3. Suggested pricing

These are starting points, not rules. The app has no per-user inference cost: each buyer supplies
their own Deepgram and Groq keys, so your marginal cost is payment fees and support.

| Offer | Suggested price | Why |
|---|---|---|
| 14-day trial | Free | Lets the buyer confirm audio capture and answer quality before paying. |
| 12 months, one user | $29–39 / ₦35,000–50,000 | Low enough for a single job search; renews naturally. |
| Lifetime, one user | $79–99 / ₦100,000–140,000 | One payment, no subscription infrastructure to run. |
| Launch discount | 30–40% off | Time-boxed, e.g. first 50 buyers. |

Sell in NGN with **Paystack** or **Flutterwave**. For international cards use **Gumroad**,
**Lemon Squeezy** or **Paddle**; the last two act as merchant of record and handle VAT/sales tax.
Check the current fees before setting the price.

## 4. What offline licensing cannot do

Be honest with yourself and with buyers:

- **No revocation.** A refunded or leaked key keeps working. Refunds are goodwill, not enforcement.
- **No device binding.** One key works on any number of PCs. The stored `deviceId` is not sent
  anywhere and is not checked against the key.
- **No clock protection.** Moving the system clock back extends the trial and an expiring license.
- **No usage limits.** The app cannot count sessions without a server.
- **No trial reset protection.** Deleting the settings file starts a new trial.

Adding revocation, device limits or telemetry requires a hosted service and an account system. That
is deliberately outside this local-first build; see `SKIPPED.md`.

## 5. Before you sell

- **Interview rules.** Many employers and assessment platforms prohibit live assistance. Put a
  fair-use line in your listing and tell buyers to check the rules. Do not market the app as
  "undetectable": it is excluded from Windows screen capture, but a phone camera, a hardware
  capture card or remote-control software can still see the screen.
- **No outcome claims.** Do not promise interviews, offers or salary increases.
- **Support.** Buyers need their own Deepgram and Groq keys; link `GUIDE.md` and the in-app
  **Copy diagnostics** button instead of asking for screenshots that may contain personal data.
- **Refund window.** Pick one (e.g. 7 days) and state it on the listing. Since keys cannot be
  revoked, make the window short.
- **Tax and company details.** Selling software may require registration in your jurisdiction.
  Check before taking payments.

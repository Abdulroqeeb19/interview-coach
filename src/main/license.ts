import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { TRIAL_DAYS, type LicensePayload, type LicenseStatus } from "../shared/license";
import { licenseToken, saveLicenseToken, trialStartedAt } from "./store";

/**
 * Ships in the app; the matching private key lives outside the repository and is used by
 * scripts/issue-license.cjs. Rotating it requires an app update, so back the private key up.
 */
const PUBLIC_KEY = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAuhEjLyEQeFKU2wtuHasLeOjxs7OewlClmIr/y4ni9Yk=
-----END PUBLIC KEY-----`);

const DAY_MS = 86_400_000;
const MAX_TOKEN_CHARS = 4_096;

/** Verifies the Ed25519 signature and returns the payload, or null when it is unusable. */
export function verifyWithKey(
  token: string,
  publicKey: KeyObject,
  now = Date.now(),
): LicensePayload | null {
  if (token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "IC1") return null;
  const body = parts[1];
  const signature = parts[2];
  if (!body || !signature) return null;
  try {
    const signed = Buffer.from(body, "base64url");
    if (!verify(null, signed, publicKey, Buffer.from(signature, "base64url"))) return null;
    const payload = JSON.parse(signed.toString("utf8")) as Partial<LicensePayload>;
    if (
      payload.v !== 1 ||
      typeof payload.email !== "string" ||
      typeof payload.plan !== "string" ||
      typeof payload.issued !== "number" ||
      !(payload.expires === null || typeof payload.expires === "number")
    ) {
      return null;
    }
    if (payload.expires !== null && payload.expires <= now) return null;
    return {
      v: 1,
      email: payload.email.slice(0, 200),
      plan: payload.plan.slice(0, 40),
      issued: payload.issued,
      expires: payload.expires,
    };
  } catch {
    return null;
  }
}

export function verifyLicense(token: string, now = Date.now()): LicensePayload | null {
  return verifyWithKey(token, PUBLIC_KEY, now);
}

function licensed(payload: LicensePayload, now: number): LicenseStatus {
  return {
    state: "licensed",
    plan: payload.plan,
    email: payload.email,
    expiresAt: payload.expires,
    daysLeft:
      payload.expires === null
        ? Number.POSITIVE_INFINITY
        : Math.max(0, Math.ceil((payload.expires - now) / DAY_MS)),
  };
}

export function licenseStatus(now = Date.now()): LicenseStatus {
  const token = licenseToken();
  const payload = token ? verifyLicense(token, now) : null;
  if (payload) return licensed(payload, now);

  const trialEnds = trialStartedAt() + TRIAL_DAYS * DAY_MS;
  if (now < trialEnds) {
    return {
      state: "trial",
      plan: null,
      email: null,
      expiresAt: trialEnds,
      daysLeft: Math.max(1, Math.ceil((trialEnds - now) / DAY_MS)),
    };
  }
  return { state: "expired", plan: null, email: null, expiresAt: null, daysLeft: 0 };
}

export function isEntitled(now = Date.now()): boolean {
  return licenseStatus(now).state !== "expired";
}

/** Saves a verified key. Throws with a user-facing message when it is invalid. */
export function activateLicense(token: string, now = Date.now()): LicenseStatus {
  const payload = verifyLicense(token, now);
  if (!payload) {
    throw new Error("That license key is not valid or has expired.");
  }
  saveLicenseToken(token.trim());
  return licensed(payload, now);
}

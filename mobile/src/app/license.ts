import * as ed from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import { TRIAL_DAYS, type LicensePayload, type LicenseStatus } from "../shared/license";

// React Native has no Node crypto module, so give the Ed25519 check a SHA-512.
ed.hashes.sha512 = sha512;

const MAX_TOKEN_CHARS = 4_096;
const DAY_MS = 86_400_000;

/**
 * Raw 32-byte Ed25519 public key from the desktop SPKI key. The same private key, kept
 * outside the repository, signs licenses for desktop and Android.
 */
const APP_PUBLIC_KEY_BASE64 = "uhEjLyEQeFKU2wtuHasLeOjxs7OewlClmIr/y4ni9Yk=";

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decodes base64 or base64url (no padding required); returns null on bad input. */
export function decodeBase64(input: string): Uint8Array | null {
  const clean = input.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!clean || clean.length % 4 === 1) return null;
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) return null;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const value = BASE64_CHARS.indexOf(ch);
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

/** UTF-8 decode that does not depend on TextDecoder (Hermes may not have it). */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const first = bytes[i] ?? 0;
    let code = 0xfffd;
    let extra = 0;
    if (first < 0x80) {
      code = first;
    } else if ((first & 0xe0) === 0xc0) {
      code = first & 0x1f;
      extra = 1;
    } else if ((first & 0xf0) === 0xe0) {
      code = first & 0x0f;
      extra = 2;
    } else if ((first & 0xf8) === 0xf0) {
      code = first & 0x07;
      extra = 3;
    } else {
      out += "\ufffd";
      i += 1;
      continue;
    }
    if (i + extra >= bytes.length) {
      out += "\ufffd";
      break;
    }
    let valid = true;
    for (let j = 1; j <= extra; j++) {
      const next = bytes[i + j] ?? 0;
      if ((next & 0xc0) !== 0x80) {
        valid = false;
        break;
      }
      code = (code << 6) | (next & 0x3f);
    }
    if (!valid) {
      out += "\ufffd";
      i += 1;
      continue;
    }
    out += String.fromCodePoint(code);
    i += extra + 1;
  }
  return out;
}

/** Verifies the Ed25519 signature with an explicit raw 32-byte public key. */
export function verifyLicenseWithKey(
  token: string,
  publicKey: Uint8Array,
  now = Date.now(),
): LicensePayload | null {
  if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "IC1") return null;
  const body = parts[1];
  const signature = parts[2];
  if (!body || !signature) return null;
  try {
    const signed = decodeBase64(body);
    const sig = decodeBase64(signature);
    if (!signed || !sig || sig.length !== 64) return null;
    if (!ed.verify(sig, signed, publicKey)) return null;
    const payload = JSON.parse(decodeUtf8(signed)) as Partial<LicensePayload>;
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

const APP_PUBLIC_KEY = decodeBase64(APP_PUBLIC_KEY_BASE64) ?? new Uint8Array();

export function verifyLicense(token: string, now = Date.now()): LicensePayload | null {
  return verifyLicenseWithKey(token, APP_PUBLIC_KEY, now);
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

export function licenseStatus(token: string, trialStartedAt: number, now = Date.now()): LicenseStatus {
  const payload = token ? verifyLicense(token, now) : null;
  if (payload) return licensed(payload, now);

  const start = trialStartedAt > 0 ? trialStartedAt : now;
  const trialEnds = start + TRIAL_DAYS * DAY_MS;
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

export function isEntitled(token: string, trialStartedAt: number, now = Date.now()): boolean {
  return licenseStatus(token, trialStartedAt, now).state !== "expired";
}

/** Checks a typed key and returns its status. Throws a user-facing message when invalid. */
export function activateLicense(token: string, now = Date.now()): LicenseStatus {
  const payload = verifyLicense(token, now);
  if (!payload) throw new Error("That license key is not valid or has expired.");
  return licensed(payload, now);
}

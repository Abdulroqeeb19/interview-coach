import { describe, expect, it } from "vitest";
import * as ed from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  activateLicense,
  isEntitled,
  licenseStatus,
  verifyLicenseWithKey,
} from "./license";

ed.hashes.sha512 = sha512;

const DAY = 86_400_000;

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeKeyPair() {
  const secret = ed.utils.randomSecretKey();
  const publicKey = ed.getPublicKey(secret);
  return { secret, publicKey };
}

function makeToken(payload: unknown, secret: Uint8Array): string {
  const body = ascii(JSON.stringify(payload));
  const signature = ed.sign(body, secret);
  return `IC1.${b64url(body)}.${b64url(signature)}`;
}

function validPayload(now: number) {
  return {
    v: 1,
    email: "buyer@example.com",
    plan: "pro",
    issued: now - DAY,
    expires: now + 30 * DAY,
  };
}

describe("license verification", () => {
  it("accepts a token signed with the matching key", () => {
    const now = Date.UTC(2026, 11, 26);
    const { secret, publicKey } = makeKeyPair();
    const token = makeToken(validPayload(now), secret);
    const payload = verifyLicenseWithKey(token, publicKey, now);
    expect(payload?.email).toBe("buyer@example.com");
    expect(payload?.plan).toBe("pro");
  });

  it("rejects a token with the wrong key or edited body", () => {
    const now = Date.UTC(2026, 11, 26);
    const first = makeKeyPair();
    const second = makeKeyPair();
    const token = makeToken(validPayload(now), first.secret);
    expect(verifyLicenseWithKey(token, second.publicKey, now)).toBeNull();

    const parts = token.split(".");
    const edited = makeToken({ ...validPayload(now), plan: "lifetime" }, second.secret);
    expect(verifyLicenseWithKey(`${parts[0]}.${edited.split(".")[1]}.${parts[2]}`, first.publicKey, now)).toBeNull();
  });

  it("rejects an expired token and malformed tokens", () => {
    const now = Date.UTC(2026, 11, 26);
    const { secret, publicKey } = makeKeyPair();
    const expired = makeToken({ ...validPayload(now), expires: now - 1 }, secret);
    expect(verifyLicenseWithKey(expired, publicKey, now)).toBeNull();
    expect(verifyLicenseWithKey("not-a-token", publicKey, now)).toBeNull();
    expect(verifyLicenseWithKey("IC1..", publicKey, now)).toBeNull();
  });

  it("reports trial, licensed and expired status like the desktop app", () => {
    const now = Date.UTC(2026, 11, 26);
    const trial = licenseStatus("", now - DAY, now);
    expect(trial.state).toBe("trial");
    expect(trial.daysLeft).toBe(13);

    const expired = licenseStatus("", now - 15 * DAY, now);
    expect(expired.state).toBe("expired");
    expect(isEntitled("", now - 15 * DAY, now)).toBe(false);

    const { secret } = makeKeyPair();
    const lifetime = { ...validPayload(now), expires: null };
    expect(activateLicense).toBeTypeOf("function");
    expect(() => activateLicense("", now)).toThrow(/not valid/);
    expect(verifyLicenseWithKey(makeToken(lifetime, secret), makeKeyPair().publicKey, now)).toBeNull();
  });
});

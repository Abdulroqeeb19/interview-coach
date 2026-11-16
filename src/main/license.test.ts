import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { LicensePayload } from "../shared/license";
import { verifyWithKey } from "./license";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");

function issue(payload: LicensePayload): string {
  const signed = Buffer.from(JSON.stringify(payload));
  return `IC1.${signed.toString("base64url")}.${sign(null, signed, privateKey).toString("base64url")}`;
}

const base: LicensePayload = {
  v: 1,
  email: "candidate@example.com",
  plan: "pro",
  issued: 1_700_000_000_000,
  expires: null,
};

describe("license keys", () => {
  it("accepts a correctly signed lifetime key", () => {
    expect(verifyWithKey(issue(base), publicKey)).toEqual(base);
  });

  it("rejects a tampered payload and a different signing key", () => {
    const token = issue(base);
    const [prefix, signed, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...base, plan: "enterprise" })).toString("base64url");
    expect(verifyWithKey(`${prefix}.${forged}.${signature}`, publicKey)).toBeNull();

    const other = generateKeyPairSync("ed25519");
    expect(verifyWithKey(token, other.publicKey)).toBeNull();
    expect(verifyWithKey(`${prefix}.${signed}`, publicKey)).toBeNull();
  });

  it("rejects an expired key", () => {
    const token = issue({ ...base, expires: 1_700_000_000_000 });
    expect(verifyWithKey(token, publicKey, 1_700_000_000_001)).toBeNull();
  });

  it("rejects malformed payloads", () => {
    const signed = Buffer.from(JSON.stringify({ v: 2 })).toString("base64url");
    const signature = sign(null, Buffer.from(JSON.stringify({ v: 2 })), privateKey).toString("base64url");
    expect(verifyWithKey(`IC1.${signed}.${signature}`, publicKey)).toBeNull();
    expect(verifyWithKey("IC1.abc", publicKey)).toBeNull();
    expect(verifyWithKey("nonsense", publicKey)).toBeNull();
  });
});

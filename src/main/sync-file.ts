import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { MAX_CV_CHARS } from "../shared/cv";
import { HOTKEY_ACTIONS, normalizeAccelerator, type HotkeyAction } from "../shared/hotkeys";
import type { SyncFields, SyncPayload } from "../shared/sync";
import { SYNC_FIELDS } from "../shared/sync";

const FORMAT = "interview-coach-sync";
const MAX_PROFILE_CHARS = 2_000;
const MAX_HOTKEYS = 5;

type Envelope = {
  format: string;
  version: 1;
  salt: string;
  iv: string;
  tag: string;
  data: string;
};

function keyFrom(passphrase: string, salt: Buffer): Buffer {
  // scrypt's defaults (N=16384, r=8, p=1) are fine for a settings blob written a few times a day.
  return scryptSync(passphrase.normalize("NFKC"), salt, 32);
}

export function encryptSync(payload: SyncPayload, passphrase: string): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(passphrase, salt), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const envelope: Envelope = {
    format: FORMAT,
    version: 1,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
  return JSON.stringify(envelope, null, 2);
}

function sanitizeHotkeys(input: unknown): Partial<Record<HotkeyAction, string>> {
  if (!input || typeof input !== "object") return {};
  const out: Partial<Record<HotkeyAction, string>> = {};
  for (const [action, value] of Object.entries(input as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_HOTKEYS) break;
    if (!HOTKEY_ACTIONS.includes(action as HotkeyAction) || typeof value !== "string") continue;
    const normalized = normalizeAccelerator(value);
    if (normalized) out[action as HotkeyAction] = normalized;
  }
  return out;
}

function sanitizeFields(input: unknown): SyncFields | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: SyncFields = {};
  for (const field of SYNC_FIELDS) {
    const value = (input as Record<string, unknown>)[field];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      out[field] = Math.round(value);
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Returns null for a wrong passphrase, a damaged file or an unexpected shape. */
export function decryptSync(text: string, passphrase: string): SyncPayload | null {
  try {
    const envelope = JSON.parse(text) as Partial<Envelope>;
    if (
      envelope.format !== FORMAT ||
      envelope.version !== 1 ||
      typeof envelope.salt !== "string" ||
      typeof envelope.iv !== "string" ||
      typeof envelope.tag !== "string" ||
      typeof envelope.data !== "string"
    ) {
      return null;
    }
    const decipher = createDecipheriv(
      "aes-256-gcm",
      keyFrom(passphrase, Buffer.from(envelope.salt, "base64")),
      Buffer.from(envelope.iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const payload = JSON.parse(plain) as Partial<SyncPayload>;
    if (
      payload.version !== 1 ||
      typeof payload.updatedAt !== "number" ||
      typeof payload.profile !== "string" ||
      typeof payload.clickThrough !== "boolean"
    ) {
      return null;
    }
    const fields = sanitizeFields(payload.fields);
    return {
      version: 1,
      updatedAt: payload.updatedAt,
      device: typeof payload.device === "string" ? payload.device.slice(0, 32) : "",
      ...(fields ? { fields } : {}),
      profile: payload.profile.slice(0, MAX_PROFILE_CHARS),
      cv: typeof payload.cv === "string" ? payload.cv.slice(0, MAX_CV_CHARS) : "",
      clickThrough: payload.clickThrough,
      hotkeys: sanitizeHotkeys(payload.hotkeys),
    };
  } catch {
    return null;
  }
}

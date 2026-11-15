import { app, safeStorage } from "electron";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { KeyName, PublicSettings } from "../shared/types";

type Stored = {
  version: 1;
  keys: Partial<Record<KeyName, string>>;
  clickThrough: boolean;
  overlay: { x: number | null; y: number | null };
};

const DEFAULTS: Stored = {
  version: 1,
  keys: {},
  clickThrough: true,
  overlay: { x: null, y: null },
};

let state: Stored = structuredClone(DEFAULTS);
let file = "";

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;

export function initSettings(filePath?: string): void {
  file = filePath ?? path.join(app.getPath("userData"), "settings.json");
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const keys = (raw.keys ?? {}) as Record<string, unknown>;
    const overlay = (raw.overlay ?? {}) as Record<string, unknown>;
    state = {
      version: 1,
      keys: {
        deepgram: typeof keys.deepgram === "string" ? keys.deepgram : undefined,
        groq: typeof keys.groq === "string" ? keys.groq : undefined,
      },
      clickThrough: typeof raw.clickThrough === "boolean" ? raw.clickThrough : DEFAULTS.clickThrough,
      overlay: { x: asNumberOrNull(overlay.x), y: asNumberOrNull(overlay.y) },
    };
  } catch {
    if (existsSync(file)) {
      try {
        renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        // A failed backup must not stop the app from starting with defaults.
      }
    }
    state = structuredClone(DEFAULTS);
  }
}

function persist(): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
}

export async function keyFor(name: KeyName): Promise<string> {
  const encrypted = state.keys[name];
  if (!encrypted) return "";
  try {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(encrypted, "base64"));
    return result;
  } catch {
    // Wrong Windows user or a reset credential: treat as not configured.
    return "";
  }
}

async function setKey(name: KeyName, value: string | null): Promise<void> {
  if (!value) {
    delete state.keys[name];
    persist();
    return;
  }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error("Windows credential encryption is unavailable, so this key cannot be stored safely.");
  }
  state.keys[name] = (await safeStorage.encryptStringAsync(value)).toString("base64");
  persist();
}

export function setClickThrough(value: boolean): void {
  state.clickThrough = value;
  persist();
}

export function isClickThrough(): boolean {
  return state.clickThrough;
}

export async function publicSettings(): Promise<PublicSettings> {
  const [deepgram, groq] = await Promise.all([keyFor("deepgram"), keyFor("groq")]);
  return {
    hasDeepgramKey: deepgram.length > 0,
    hasGroqKey: groq.length > 0,
    clickThrough: state.clickThrough,
  };
}

export async function applyPatch(patch: unknown): Promise<void> {
  if (!patch || typeof patch !== "object") throw new Error("Invalid settings.");
  const input = patch as Record<string, unknown>;

  if ("deepgramKey" in input) {
    const value = input.deepgramKey;
    if (value !== null && typeof value !== "string") throw new Error("Invalid Deepgram key.");
    await setKey("deepgram", typeof value === "string" ? value.trim().slice(0, 512) : null);
  }

  if ("groqKey" in input) {
    const value = input.groqKey;
    if (value !== null && typeof value !== "string") throw new Error("Invalid Groq key.");
    await setKey("groq", typeof value === "string" ? value.trim().slice(0, 512) : null);
  }

  if ("clickThrough" in input) {
    if (typeof input.clickThrough !== "boolean") throw new Error("Invalid click-through value.");
    setClickThrough(input.clickThrough);
  }
}

export function overlayPosition(): { x: number | null; y: number | null } {
  return { ...state.overlay };
}

export function saveOverlayPosition(x: number, y: number): void {
  if (state.overlay.x === x && state.overlay.y === y) return;
  state.overlay = { x: Math.round(x), y: Math.round(y) };
  try {
    persist();
  } catch (error) {
    console.warn("[settings] could not save overlay position", error);
  }
}

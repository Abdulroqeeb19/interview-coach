import { app, safeStorage } from "electron";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  HOTKEY_ACTIONS,
  HOTKEY_DEFAULTS,
  normalizeAccelerator,
  type HotkeyAction,
} from "../shared/hotkeys";
import type { KeyName, PublicSettings } from "../shared/types";

type Stored = {
  version: 1;
  keys: Partial<Record<KeyName, string>>;
  clickThrough: boolean;
  overlay: { x: number | null; y: number | null };
  hotkeys: Partial<Record<HotkeyAction, string>>;
  profile: string;
};

const DEFAULTS: Stored = {
  version: 1,
  keys: {},
  clickThrough: true,
  overlay: { x: null, y: null },
  hotkeys: {},
  profile: "",
};

const MAX_PROFILE_CHARS = 2_000;

let state: Stored = structuredClone(DEFAULTS);
let file = "";
let profilePlain = "";
let profileLoaded = false;
let profileNeedsEncryption = false;

function resetProfileCache(): void {
  profilePlain = "";
  profileLoaded = false;
  profileNeedsEncryption = false;
}

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;

export function initSettings(filePath?: string): void {
  file = filePath ?? path.join(app.getPath("userData"), "settings.json");
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const keys = (raw.keys ?? {}) as Record<string, unknown>;
    const overlay = (raw.overlay ?? {}) as Record<string, unknown>;
    const savedHotkeys = (raw.hotkeys ?? {}) as Record<string, unknown>;
    const hotkeys: Partial<Record<HotkeyAction, string>> = {};
    for (const action of HOTKEY_ACTIONS) {
      const value = savedHotkeys[action];
      if (typeof value !== "string") continue;
      const normalized = normalizeAccelerator(value);
      if (normalized) hotkeys[action] = normalized;
    }
    state = {
      version: 1,
      keys: {
        deepgram: typeof keys.deepgram === "string" ? keys.deepgram : undefined,
        groq: typeof keys.groq === "string" ? keys.groq : undefined,
      },
      clickThrough: typeof raw.clickThrough === "boolean" ? raw.clickThrough : DEFAULTS.clickThrough,
      overlay: { x: asNumberOrNull(overlay.x), y: asNumberOrNull(overlay.y) },
      hotkeys,
      profile: typeof raw.profile === "string" ? raw.profile : "",
    };
    resetProfileCache();
  } catch {
    if (existsSync(file)) {
      try {
        renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        // A failed backup must not stop the app from starting with defaults.
      }
    }
    state = structuredClone(DEFAULTS);
    resetProfileCache();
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

export function hotkeyConfig(): Record<HotkeyAction, string> {
  return { ...HOTKEY_DEFAULTS, ...state.hotkeys };
}

function saveHotkeys(input: unknown): void {
  if (!input || typeof input !== "object") throw new Error("Invalid hotkeys.");
  const next = { ...state.hotkeys };
  for (const [action, value] of Object.entries(input as Record<string, unknown>)) {
    if (!HOTKEY_ACTIONS.includes(action as HotkeyAction)) throw new Error("Unknown hotkey action.");
    if (value === null || value === "") {
      delete next[action as HotkeyAction];
      continue;
    }
    if (typeof value !== "string") throw new Error("Invalid hotkey.");
    const normalized = normalizeAccelerator(value);
    if (!normalized) throw new Error(`"${value.slice(0, 40)}" is not a usable shortcut.`);
    next[action as HotkeyAction] = normalized;
  }

  const merged = { ...HOTKEY_DEFAULTS, ...next };
  const accelerators = Object.values(merged);
  if (new Set(accelerators).size !== accelerators.length) {
    throw new Error("Two actions cannot use the same shortcut.");
  }

  state.hotkeys = next;
  persist();
}

export async function publicSettings(): Promise<PublicSettings> {
  const [deepgram, groq, profile] = await Promise.all([
    keyFor("deepgram"),
    keyFor("groq"),
    profileText(),
  ]);
  return {
    hasDeepgramKey: deepgram.length > 0,
    hasGroqKey: groq.length > 0,
    clickThrough: state.clickThrough,
    profile,
  };
}

/**
 * Decrypts the saved background on first use. Files written before this field was encrypted
 * contain plaintext; that value is returned once and re-encrypted by `ensureProfileEncrypted`.
 */
export async function profileText(): Promise<string> {
  if (profileLoaded) return profilePlain;
  if (!state.profile) {
    profilePlain = "";
    profileLoaded = true;
    return "";
  }
  try {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(state.profile, "base64"));
    profilePlain = result.slice(0, MAX_PROFILE_CHARS);
    profileLoaded = true;
    return profilePlain;
  } catch {
    profilePlain = state.profile.slice(0, MAX_PROFILE_CHARS);
    profileLoaded = true;
    profileNeedsEncryption = true;
    return profilePlain;
  }
}

/** Migrates a legacy plaintext background to DPAPI on startup. */
export async function ensureProfileEncrypted(): Promise<void> {
  const value = await profileText();
  if (!profileNeedsEncryption) return;
  if (!value) {
    state.profile = "";
    profileNeedsEncryption = false;
    persist();
    return;
  }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
  state.profile = (await safeStorage.encryptStringAsync(value)).toString("base64");
  profileNeedsEncryption = false;
  persist();
}

export async function applyPatch(patch: unknown): Promise<void> {
  if (!patch || typeof patch !== "object") throw new Error("Invalid settings.");
  const input = patch as Record<string, unknown>;

  if ("deepgramKey" in input) {
    const value = input.deepgramKey;
    if (value !== null && typeof value !== "string") throw new Error("Invalid Deepgram key.");
    await setKey("deepgram", typeof value === "string" ? value.replace(/\s/g, "").slice(0, 512) : null);
  }

  if ("groqKey" in input) {
    const value = input.groqKey;
    if (value !== null && typeof value !== "string") throw new Error("Invalid Groq key.");
    await setKey("groq", typeof value === "string" ? value.replace(/\s/g, "").slice(0, 512) : null);
  }

  if ("clickThrough" in input) {
    if (typeof input.clickThrough !== "boolean") throw new Error("Invalid click-through value.");
    setClickThrough(input.clickThrough);
  }

  if ("hotkeys" in input) saveHotkeys(input.hotkeys);

  if ("profile" in input) {
    if (typeof input.profile !== "string") throw new Error("Invalid background.");
    const value = input.profile.slice(0, MAX_PROFILE_CHARS);
    if (value && !(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error(
        "Windows credential encryption is unavailable, so the background cannot be stored safely.",
      );
    }
    state.profile = value
      ? (await safeStorage.encryptStringAsync(value)).toString("base64")
      : "";
    profilePlain = value;
    profileLoaded = true;
    profileNeedsEncryption = false;
    persist();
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

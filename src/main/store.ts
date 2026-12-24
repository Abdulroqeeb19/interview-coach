import { app } from "electron";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  HOTKEY_ACTIONS,
  HOTKEY_DEFAULTS,
  normalizeAccelerator,
  type HotkeyAction,
} from "../shared/hotkeys";
import type { SyncFields, SyncField, SyncPayload } from "../shared/sync";
import { SYNC_FIELDS } from "../shared/sync";
import { MAX_CV_CHARS } from "../shared/cv";
import { sanitizeCustomQuestions, sanitizePracticeHistory } from "../shared/practice";
import type { KeyName, PracticeSession, PublicSettings, OverlaySettings } from "../shared/types";
import { decrypt, encrypt, encryptionAvailable } from "./secrets";

type Stored = {
  version: 1;
  keys: Partial<Record<KeyName, string>>;
  clickThrough: boolean;
  openAtLogin: boolean;
  webResearch: boolean;
  customQuestions: string[];
  overlay: { x: number | null; y: number | null };
  overlaySettings: OverlaySettings;
  hotkeys: Partial<Record<HotkeyAction, string>>;
  profile: string;
  cv: string;
  practice: string;
  trialStartedAt: number;
  license: string;
  deviceId: string;
  sync: { folder: string; passphrase: string } | null;
  syncDirty: boolean;
  syncFields: SyncFields;
};

const DEFAULTS: Stored = {
  version: 1,
  keys: {},
  clickThrough: true,
  openAtLogin: false,
  webResearch: true,
  customQuestions: [],
  overlay: { x: null, y: null },
  overlaySettings: { opacity: 0.95, fontSize: 13, width: 460, height: 260 },
  hotkeys: {},
  profile: "",
  cv: "",
  practice: "",
  trialStartedAt: 0,
  license: "",
  deviceId: "",
  sync: null,
  syncDirty: false,
  syncFields: {},
};

const MAX_PROFILE_CHARS = 2_000;

let state: Stored = structuredClone(DEFAULTS);
let file = "";
let profilePlain = "";
let profileLoaded = false;
let cvPlain = "";
let cvLoaded = false;
let practicePlain: PracticeSession[] | null = null;

function resetCaches(): void {
  profilePlain = "";
  profileLoaded = false;
  cvPlain = "";
  cvLoaded = false;
  practicePlain = null;
}

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;

const asOverlaySettings = (value: unknown): OverlaySettings => {
  if (!value || typeof value !== "object") return DEFAULTS.overlaySettings;
  const input = value as Record<string, unknown>;
  const opacity = typeof input.opacity === "number" && Number.isFinite(input.opacity)
    ? Math.max(0.1, Math.min(1, input.opacity))
    : DEFAULTS.overlaySettings.opacity;
  const fontSize = typeof input.fontSize === "number" && Number.isFinite(input.fontSize)
    ? Math.max(8, Math.min(24, Math.round(input.fontSize)))
    : DEFAULTS.overlaySettings.fontSize;
  const width = typeof input.width === "number" && Number.isFinite(input.width)
    ? Math.max(240, Math.min(600, Math.round(input.width)))
    : DEFAULTS.overlaySettings.width;
  const height = typeof input.height === "number" && Number.isFinite(input.height)
    ? Math.max(200, Math.min(800, Math.round(input.height)))
    : DEFAULTS.overlaySettings.height;
  return { opacity, fontSize, width, height };
};

export function initSettings(filePath?: string): void {
  file = filePath ?? path.join(app.getPath("userData"), "settings.json");
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const keys = (raw.keys ?? {}) as Record<string, unknown>;
    const overlay = (raw.overlay ?? {}) as Record<string, unknown>;
    const overlaySettings = raw.overlaySettings;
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
      openAtLogin: raw.openAtLogin === true,
      webResearch: typeof raw.webResearch === "boolean" ? raw.webResearch : DEFAULTS.webResearch,
      customQuestions: sanitizeCustomQuestions(raw.customQuestions),
      overlay: { x: asNumberOrNull(overlay.x), y: asNumberOrNull(overlay.y) },
      overlaySettings: asOverlaySettings(overlaySettings),
      hotkeys,
      profile: typeof raw.profile === "string" ? raw.profile : "",
      cv: typeof raw.cv === "string" ? raw.cv : "",
      practice: typeof raw.practice === "string" ? raw.practice : "",
      trialStartedAt:
        typeof raw.trialStartedAt === "number" && raw.trialStartedAt > 0 ? raw.trialStartedAt : 0,
      license: typeof raw.license === "string" ? raw.license : "",
      deviceId: typeof raw.deviceId === "string" ? raw.deviceId : "",
      sync: readSync(raw.sync),
      syncDirty: raw.syncDirty === true,
      syncFields: readSyncFields(raw.syncFields),
    };
    resetCaches();
  } catch {
    if (existsSync(file)) {
      try {
        renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        // A failed backup must not stop the app from starting with defaults.
      }
    }
    state = structuredClone(DEFAULTS);
    resetCaches();
  }

  // The trial starts at first launch; the device id names conflict copies.
  let changed = false;
  if (!state.trialStartedAt) {
    state.trialStartedAt = Date.now();
    changed = true;
  }
  if (!state.deviceId) {
    state.deviceId = randomBytes(4).toString("hex");
    changed = true;
  }
  if (changed) {
    try {
      persist();
    } catch (error) {
      console.warn("[settings] could not save the trial start", error);
    }
  }
}

function readSync(raw: unknown): Stored["sync"] {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.folder !== "string" || typeof input.passphrase !== "string") return null;
  return { folder: input.folder, passphrase: input.passphrase };
}

function readSyncFields(raw: unknown): SyncFields {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const out: SyncFields = {};
  for (const field of SYNC_FIELDS) {
    const value = input[field];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) out[field] = Math.round(value);
  }
  return out;
}

function markFieldChanged(field: SyncField): void {
  state.syncFields[field] = Date.now();
  state.syncDirty = true;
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
    return await decrypt(encrypted);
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
  if (!(await encryptionAvailable())) {
    throw new Error("System credential encryption is unavailable, so this key cannot be stored safely.");
  }
  state.keys[name] = await encrypt(value);
  persist();
}

export function setClickThrough(value: boolean): void {
  state.clickThrough = value;
  markFieldChanged("clickThrough");
  persist();
}

export function isClickThrough(): boolean {
  return state.clickThrough;
}

export function openAtLoginEnabled(): boolean {
  return state.openAtLogin;
}

export function webResearchEnabled(): boolean {
  return state.webResearch;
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
  const [deepgram, groq, profile, cv] = await Promise.all([
    keyFor("deepgram"),
    keyFor("groq"),
    profileText(),
    cvText(),
  ]);
  return {
    hasDeepgramKey: deepgram.length > 0,
    hasGroqKey: groq.length > 0,
    clickThrough: state.clickThrough,
    openAtLogin: state.openAtLogin,
    webResearch: state.webResearch,
    customQuestions: [...state.customQuestions],
    profile,
    cv,
    overlayOpacity: state.overlaySettings.opacity,
    overlayFontSize: state.overlaySettings.fontSize,
    overlayWidth: state.overlaySettings.width,
    overlayHeight: state.overlaySettings.height,
  };
}

/**
 * Decrypts the saved background on first use. A value that is not an encrypted
 * blob (a legacy plaintext profile) is discarded rather than read.
 */
export async function profileText(): Promise<string> {
  if (profileLoaded) return profilePlain;
  if (!state.profile) {
    profilePlain = "";
    profileLoaded = true;
    return "";
  }
  try {
    profilePlain = (await decrypt(state.profile)).slice(0, MAX_PROFILE_CHARS);
    profileLoaded = true;
    return profilePlain;
  } catch {
    state.profile = "";
    profilePlain = "";
    profileLoaded = true;
    persist();
    return "";
  }
}

/** Decrypts the saved CV. A value that is not an encrypted blob is discarded, never read. */
export async function cvText(): Promise<string> {
  if (cvLoaded) return cvPlain;
  if (!state.cv) {
    cvPlain = "";
    cvLoaded = true;
    return "";
  }
  try {
    cvPlain = (await decrypt(state.cv)).slice(0, MAX_CV_CHARS);
    cvLoaded = true;
    return cvPlain;
  } catch {
    state.cv = "";
    cvPlain = "";
    cvLoaded = true;
    persist();
    return "";
  }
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

  if ("openAtLogin" in input) {
    if (typeof input.openAtLogin !== "boolean") throw new Error("Invalid open-at-login value.");
    state.openAtLogin = input.openAtLogin;
    persist();
  }

  if ("webResearch" in input) {
    if (typeof input.webResearch !== "boolean") throw new Error("Invalid web research value.");
    state.webResearch = input.webResearch;
    persist();
  }

  if ("customQuestions" in input) {
    state.customQuestions = sanitizeCustomQuestions(input.customQuestions);
    persist();
  }

  if ("hotkeys" in input) saveHotkeys(input.hotkeys);

  if ("profile" in input) {
    if (typeof input.profile !== "string") throw new Error("Invalid background.");
    const value = input.profile.slice(0, MAX_PROFILE_CHARS);
    if (value && !(await encryptionAvailable())) {
      throw new Error(
        "System credential encryption is unavailable, so the background cannot be stored safely.",
      );
    }
    state.profile = value ? await encrypt(value) : "";
    profilePlain = value;
    profileLoaded = true;
    persist();
  }

  if ("cv" in input) {
    if (typeof input.cv !== "string") throw new Error("Invalid CV.");
    const value = input.cv.slice(0, MAX_CV_CHARS);
    if (value && !(await encryptionAvailable())) {
      throw new Error("System credential encryption is unavailable, so the CV cannot be stored safely.");
    }
    state.cv = value ? await encrypt(value) : "";
    cvPlain = value;
    cvLoaded = true;
    persist();
  }

  if (
    "overlayOpacity" in input ||
    "overlayFontSize" in input ||
    "overlayWidth" in input ||
    "overlayHeight" in input
  ) {
    const opacity = "overlayOpacity" in input ? input.overlayOpacity : state.overlaySettings.opacity;
    const fontSize = "overlayFontSize" in input ? input.overlayFontSize : state.overlaySettings.fontSize;
    const width = "overlayWidth" in input ? input.overlayWidth : state.overlaySettings.width;
    const height = "overlayHeight" in input ? input.overlayHeight : state.overlaySettings.height;

    if (typeof opacity !== "number" || !Number.isFinite(opacity)) throw new Error("Invalid overlay opacity.");
    if (typeof fontSize !== "number" || !Number.isFinite(fontSize)) throw new Error("Invalid overlay font size.");
    if (typeof width !== "number" || !Number.isFinite(width)) throw new Error("Invalid overlay width.");
    if (typeof height !== "number" || !Number.isFinite(height)) throw new Error("Invalid overlay height.");

    state.overlaySettings = {
      opacity: Math.max(0.1, Math.min(1, opacity)),
      fontSize: Math.max(8, Math.min(24, Math.round(fontSize))),
      width: Math.max(240, Math.min(600, Math.round(width))),
      height: Math.max(200, Math.min(800, Math.round(height))),
    };
    persist();
  }

  if ("hotkeys" in input || "profile" in input || "cv" in input) {
    if ("hotkeys" in input) markFieldChanged("hotkeys");
    if ("profile" in input) markFieldChanged("profile");
    if ("cv" in input) markFieldChanged("cv");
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

export function overlaySettings(): OverlaySettings {
  return { ...state.overlaySettings };
}

export function licenseToken(): string {
  return state.license;
}

export function trialStartedAt(): number {
  return state.trialStartedAt;
}

export function saveLicenseToken(token: string): void {
  state.license = token.slice(0, 4_096);
  persist();
}

export function deviceId(): string {
  return state.deviceId;
}

export function syncDirty(): boolean {
  return state.syncDirty;
}

export function syncFields(): SyncFields {
  return { ...state.syncFields };
}

/** Records a field as edited locally without changing the dirty flag. */
export function touchSyncField(field: SyncField): void {
  if (state.syncFields[field]) return;
  state.syncFields[field] = Date.now();
  persist();
}

export function setSyncDirty(value: boolean): void {
  if (state.syncDirty === value) return;
  state.syncDirty = value;
  persist();
}

/** Decrypts the stored sync passphrase, or null when sync is off or the credential is gone. */
export async function syncConfig(): Promise<{ folder: string; passphrase: string } | null> {
  if (!state.sync) return null;
  try {
    return { folder: state.sync.folder, passphrase: await decrypt(state.sync.passphrase) };
  } catch {
    return null;
  }
}

export async function setSyncConfig(folder: string | null, passphrase?: string): Promise<void> {
  if (!folder) {
    state.sync = null;
    state.syncDirty = false;
    persist();
    return;
  }
  const secret = passphrase?.trim() || (state.sync ? await decrypt(state.sync.passphrase) : "");
  if (!secret) throw new Error("Enter a sync passphrase.");
  if (!(await encryptionAvailable())) {
    throw new Error("System credential encryption is unavailable, so the sync passphrase cannot be stored.");
  }
  state.sync = { folder, passphrase: await encrypt(secret) };
  persist();
}

export function hotkeyOverrides(): Partial<Record<HotkeyAction, string>> {
  return { ...state.hotkeys };
}

/** Applies a decrypted sync payload without marking it dirty for the next push. */
export async function applySynced(payload: SyncPayload): Promise<{ hotkeysChanged: boolean }> {
  const before = JSON.stringify(hotkeyConfig());
  const profile = payload.profile.slice(0, MAX_PROFILE_CHARS);
  const cv = payload.cv.slice(0, MAX_CV_CHARS);
  if ((profile || cv) && !(await encryptionAvailable())) {
    throw new Error("System credential encryption is unavailable, so the synced facts cannot be stored.");
  }
  state.profile = profile ? await encrypt(profile) : "";
  profilePlain = profile;
  profileLoaded = true;
  state.cv = cv ? await encrypt(cv) : "";
  cvPlain = cv;
  cvLoaded = true;
  state.clickThrough = payload.clickThrough;
  state.hotkeys = { ...payload.hotkeys };
  state.syncFields = payload.fields ? { ...payload.fields } : {};
  persist();
  return { hotkeysChanged: JSON.stringify(hotkeyConfig()) !== before };
}

/** Decrypts the local practice history. A damaged blob is cleared rather than guessed at. */
export async function practiceHistory(): Promise<PracticeSession[]> {
  if (practicePlain) return practicePlain;
  if (!state.practice) {
    practicePlain = [];
    return practicePlain;
  }
  try {
    practicePlain = sanitizePracticeHistory(JSON.parse(await decrypt(state.practice)) as unknown);
    return practicePlain;
  } catch {
    state.practice = "";
    practicePlain = [];
    persist();
    return practicePlain;
  }
}

async function writePracticeHistory(sessions: PracticeSession[]): Promise<PracticeSession[]> {
  const capped = sanitizePracticeHistory(sessions);
  if (capped.length && !(await encryptionAvailable())) {
    throw new Error("System credential encryption is unavailable, so practice history cannot be stored.");
  }
  state.practice = capped.length ? await encrypt(JSON.stringify(capped)) : "";
  practicePlain = capped;
  persist();
  return capped;
}

/** Newest first; the sanitizer drops old sessions past the cap. */
export async function savePracticeSession(session: PracticeSession): Promise<PracticeSession[]> {
  const current = await practiceHistory();
  return writePracticeHistory([session, ...current.filter((item) => item.id !== session.id)]);
}

export async function deletePracticeSession(id: string): Promise<PracticeSession[]> {
  const current = await practiceHistory();
  return writePracticeHistory(current.filter((item) => item.id !== id));
}

export async function clearPracticeHistory(): Promise<PracticeSession[]> {
  return writePracticeHistory([]);
}

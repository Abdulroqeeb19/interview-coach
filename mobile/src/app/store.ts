import type { KeyValueStore } from "../native/SecureStore";
import { MAX_CV_CHARS } from "../shared/cv";
import { sanitizeCustomQuestions, sanitizePracticeHistory } from "../shared/practice";
import type { PracticeSession } from "../shared/types";

export const MAX_PROFILE_CHARS = 2_000;
const MAX_TOKEN_CHARS = 4_096;
const SETTINGS_KEY = "settings-v1";
const PRACTICE_KEY = "practice-v1";

export type AppSettings = {
  deepgramKey: string;
  groqKey: string;
  cv: string;
  profile: string;
  webResearch: boolean;
  customQuestions: string[];
  licenseToken: string;
  trialStartedAt: number;
};

export type SettingsPatch = Partial<Omit<AppSettings, "trialStartedAt">>;

export const DEFAULT_SETTINGS: AppSettings = {
  deepgramKey: "",
  groqKey: "",
  cv: "",
  profile: "",
  webResearch: true,
  customQuestions: [],
  licenseToken: "",
  trialStartedAt: 0,
};

function cleanKey(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s/g, "").slice(0, 512) : "";
}

export function sanitizeSettings(input: unknown): AppSettings {
  if (!input || typeof input !== "object") return { ...DEFAULT_SETTINGS };
  const raw = input as Record<string, unknown>;
  const trialStartedAt =
    typeof raw.trialStartedAt === "number" && Number.isFinite(raw.trialStartedAt) && raw.trialStartedAt > 0
      ? Math.round(raw.trialStartedAt)
      : 0;
  return {
    deepgramKey: cleanKey(raw.deepgramKey),
    groqKey: cleanKey(raw.groqKey),
    cv: typeof raw.cv === "string" ? raw.cv.slice(0, MAX_CV_CHARS) : "",
    profile: typeof raw.profile === "string" ? raw.profile.slice(0, MAX_PROFILE_CHARS) : "",
    webResearch: typeof raw.webResearch === "boolean" ? raw.webResearch : DEFAULT_SETTINGS.webResearch,
    customQuestions: sanitizeCustomQuestions(raw.customQuestions),
    licenseToken: typeof raw.licenseToken === "string" ? raw.licenseToken.slice(0, MAX_TOKEN_CHARS) : "",
    trialStartedAt,
  };
}

export type AppStore = {
  /** Loads saved settings and starts the 14-day trial on first launch. */
  load(): Promise<AppSettings>;
  settings(): AppSettings;
  update(patch: SettingsPatch): Promise<AppSettings>;
  history(): Promise<PracticeSession[]>;
  saveSession(session: PracticeSession): Promise<PracticeSession[]>;
  deleteSession(id: string): Promise<PracticeSession[]>;
  clearHistory(): Promise<PracticeSession[]>;
};

export function createAppStore(kv: KeyValueStore, now: () => number = Date.now): AppStore {
  let current: AppSettings = { ...DEFAULT_SETTINGS };
  let loaded = false;
  let sessions: PracticeSession[] | null = null;

  async function writeSettings(): Promise<void> {
    await kv.setItem(SETTINGS_KEY, JSON.stringify(current));
  }

  async function load(): Promise<AppSettings> {
    if (loaded) return current;
    let parsed: unknown = null;
    try {
      const raw = await kv.getItem(SETTINGS_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch {
      // A damaged or unreadable value falls back to defaults.
      parsed = null;
    }
    current = sanitizeSettings(parsed);
    if (!current.trialStartedAt) {
      current.trialStartedAt = now();
      try {
        await writeSettings();
      } catch {
        // Keep running with the in-memory trial start if storage fails.
      }
    }
    loaded = true;
    return current;
  }

  async function update(patch: SettingsPatch): Promise<AppSettings> {
    if (!loaded) await load();
    const trialStartedAt = current.trialStartedAt;
    current = sanitizeSettings({ ...current, ...patch, trialStartedAt });
    await writeSettings();
    return current;
  }

  async function history(): Promise<PracticeSession[]> {
    if (sessions) return sessions;
    let parsed: unknown = null;
    try {
      const raw = await kv.getItem(PRACTICE_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    sessions = sanitizePracticeHistory(parsed);
    return sessions;
  }

  async function writeSessions(list: PracticeSession[]): Promise<PracticeSession[]> {
    const capped = sanitizePracticeHistory(list);
    await kv.setItem(PRACTICE_KEY, JSON.stringify(capped));
    sessions = capped;
    return capped;
  }

  return {
    load,
    settings: () => current,
    update,
    history,
    async saveSession(session) {
      const list = await history();
      return writeSessions([session, ...list.filter((item) => item.id !== session.id)]);
    },
    async deleteSession(id) {
      const list = await history();
      return writeSessions(list.filter((item) => item.id !== id));
    },
    async clearHistory() {
      return writeSessions([]);
    },
  };
}

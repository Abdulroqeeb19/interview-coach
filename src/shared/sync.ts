import type { HotkeyAction } from "./hotkeys";

/** Encrypted settings blob written into the user's cloud folder. API keys are never included. */
export const SYNC_FILE = "interview-coach-sync.json";

export type SyncPayload = {
  version: 1;
  updatedAt: number;
  device: string;
  profile: string;
  cv: string;
  clickThrough: boolean;
  hotkeys: Partial<Record<HotkeyAction, string>>;
};

export type SyncState = "off" | "idle" | "syncing" | "error";

export type SyncStatus = {
  enabled: boolean;
  folder: string | null;
  state: SyncState;
  error: string | null;
  /** Local time of the last successful read or write. */
  lastSyncedAt: number | null;
  /** Name of the conflict copy written when both sides changed. */
  conflict: string | null;
};

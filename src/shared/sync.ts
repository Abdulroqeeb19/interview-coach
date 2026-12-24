import type { HotkeyAction } from "./hotkeys";

/** Encrypted settings blob written into the user's cloud folder. API keys are never included. */
export const SYNC_FILE = "interview-coach-sync.json";

export type SyncField = "profile" | "cv" | "clickThrough" | "hotkeys";

/** Local edit time per field, so devices can merge their changes field by field. */
export type SyncFields = Partial<Record<SyncField, number>>;

export const SYNC_FIELDS: readonly SyncField[] = [
  "profile",
  "cv",
  "clickThrough",
  "hotkeys",
];

export type SyncPayload = {
  version: 1;
  updatedAt: number;
  device: string;
  /** Missing in files written before per-field merge existed. */
  fields?: SyncFields;
  profile: string;
  cv: string;
  clickThrough: boolean;
  hotkeys: Partial<Record<HotkeyAction, string>>;
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Merges a local copy with a remote copy field by field. The newer edit wins per field;
 * on a tie or an older file without field times, the remote copy wins. Equal values are
 * never treated as a change.
 */
export function mergeSyncPayload(local: SyncPayload, remote: SyncPayload): SyncPayload {
  const localFields = local.fields ?? {};
  const remoteFields = remote.fields ?? {};
  const localAt = (field: SyncField): number => localFields[field] ?? 0;
  const remoteAt = (field: SyncField): number => remoteFields[field] ?? remote.updatedAt;
  const pick = <T>(field: SyncField, localValue: T, remoteValue: T): T =>
    same(localValue, remoteValue) || localAt(field) <= remoteAt(field) ? remoteValue : localValue;

  const fields: SyncFields = {};
  for (const field of SYNC_FIELDS) fields[field] = Math.max(localAt(field), remoteAt(field));

  return {
    version: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    device: local.device,
    fields,
    profile: pick("profile", local.profile, remote.profile),
    cv: pick("cv", local.cv, remote.cv),
    clickThrough: pick("clickThrough", local.clickThrough, remote.clickThrough),
    hotkeys: pick("hotkeys", local.hotkeys, remote.hotkeys),
  };
}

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

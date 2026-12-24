import { dialog } from "electron";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SYNC_FILE, mergeSyncPayload, type SyncPayload, type SyncStatus } from "../shared/sync";
import {
  applySynced,
  cvText,
  deviceId,
  hotkeyOverrides,
  isClickThrough,
  profileText,
  setSyncConfig,
  setSyncDirty,
  syncConfig,
  syncDirty,
  syncFields,
  touchSyncField,
} from "./store";
import { decryptSync, encryptSync } from "./sync-file";

const POLL_MS = 5_000;

let status: SyncStatus = {
  enabled: false,
  folder: null,
  state: "off",
  error: null,
  lastSyncedAt: null,
  conflict: null,
};
let passphrase = "";
let lastHash = "";
let timer: NodeJS.Timeout | undefined;
let running = false;
let publish: (next: SyncStatus) => void = () => {};
let applied: (hotkeysChanged: boolean) => void = () => {};

export function setSyncPublisher(fn: (next: SyncStatus) => void): void {
  publish = fn;
}

export function setSyncAppliedHandler(fn: (hotkeysChanged: boolean) => void): void {
  applied = fn;
}

export function syncStatus(): SyncStatus {
  return status;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const hash = (text: string): string => createHash("sha256").update(text).digest("hex");

async function localPayload(): Promise<SyncPayload> {
  return {
    version: 1,
    updatedAt: Date.now(),
    device: deviceId(),
    fields: syncFields(),
    profile: await profileText(),
    cv: await cvText(),
    clickThrough: isClickThrough(),
    hotkeys: hotkeyOverrides(),
  };
}

function writeConflictCopy(folder: string, payload: SyncPayload): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const name = `interview-coach-sync.conflict-${stamp}-${deviceId()}.json`;
  writeFileSync(path.join(folder, name), encryptSync(payload, passphrase), { mode: 0o600 });
  return name;
}

function startPolling(): void {
  stopPolling();
  timer = setInterval(() => void syncNow(), POLL_MS);
  timer.unref();
}

function stopPolling(): void {
  clearInterval(timer);
  timer = undefined;
}

/**
 * Reads the folder copy when it changed, then writes the local copy when this device has
 * unsynced edits. When both sides changed, the changes are merged field by field, and a
 * conflict copy of the local copy is saved in case the same field changed on both sides.
 */
export async function syncNow(): Promise<SyncStatus> {
  const folder = status.folder;
  if (!passphrase || !folder || running) return status;
  running = true;
  status = { ...status, state: "syncing", error: null, conflict: null };
  publish(status);

  try {
    const file = path.join(folder, SYNC_FILE);
    const remote = existsSync(file) ? readFileSync(file, "utf8") : "";
    const remoteHash = remote ? hash(remote) : "";
    let conflict: string | null = null;

    if (remoteHash && remoteHash !== lastHash) {
      const payload = decryptSync(remote, passphrase);
      if (!payload) {
        throw new Error(
          "The sync file could not be decrypted. Check the passphrase, or delete the file to start fresh.",
        );
      }
      let merged: SyncPayload = payload;
      let pushMerged = false;
      if (syncDirty()) {
        const local = await localPayload();
        conflict = writeConflictCopy(folder, local);
        merged = mergeSyncPayload(local, payload);
        pushMerged = true;
      }
      const result = await applySynced(merged);
      setSyncDirty(pushMerged);
      if (!pushMerged) lastHash = remoteHash;
      status = { ...status, lastSyncedAt: Date.now() };
      applied(result.hotkeysChanged);
    }

    if (syncDirty() || !existsSync(file)) {
      const payload = await localPayload();
      const text = encryptSync(payload, passphrase);
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, text, { mode: 0o600 });
      renameSync(tmp, file);
      lastHash = hash(text);
      setSyncDirty(false);
      status = { ...status, lastSyncedAt: Date.now() };
    }

    status = { ...status, state: "idle", error: null, conflict };
  } catch (error) {
    status = { ...status, state: "error", error: message(error) };
  } finally {
    running = false;
    publish(status);
  }
  return status;
}

export async function chooseSyncFolder(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: "Choose a folder inside OneDrive, Dropbox or iCloud Drive",
    buttonLabel: "Use this folder",
    properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled ? null : (result.filePaths[0] ?? null);
}

/** Waits for an in-flight pass so enabling/disabling cannot change the passphrase under it. */
async function waitForSync(): Promise<void> {
  while (running) await new Promise((resolve) => setTimeout(resolve, 50));
}

export async function enableSync(folder: string, secret: string): Promise<SyncStatus> {
  await waitForSync();
  const resolved = path.resolve(folder);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error("That folder does not exist. Choose the folder your cloud drive syncs.");
  }
  const trimmed = secret.trim();
  if (trimmed.length < 8) throw new Error("Use a sync passphrase of at least 8 characters.");

  const file = path.join(resolved, SYNC_FILE);
  if (existsSync(file) && !decryptSync(readFileSync(file, "utf8"), trimmed)) {
    throw new Error(
      "That folder already has a sync file with a different passphrase. Use its passphrase, or delete the file to start fresh.",
    );
  }

  await setSyncConfig(resolved, trimmed);
  passphrase = trimmed;
  lastHash = "";
  // Keep this device's current settings on the first run instead of silently replacing them.
  const [profile, cv] = await Promise.all([profileText(), cvText()]);
  if (profile.trim().length > 0) touchSyncField("profile");
  if (cv.trim().length > 0) touchSyncField("cv");
  setSyncDirty(profile.trim().length > 0 || cv.trim().length > 0);
  status = { enabled: true, folder: resolved, state: "idle", error: null, lastSyncedAt: null, conflict: null };
  startPolling();
  return syncNow();
}

export async function disableSync(): Promise<SyncStatus> {
  stopPolling();
  await waitForSync();
  passphrase = "";
  lastHash = "";
  await setSyncConfig(null);
  status = { enabled: false, folder: null, state: "off", error: null, lastSyncedAt: null, conflict: null };
  publish(status);
  return status;
}

/** Resumes sync after a restart; a missing or moved folder surfaces as an error on the next pass. */
export async function initSync(): Promise<void> {
  const config = await syncConfig();
  if (!config) return;
  passphrase = config.passphrase;
  status = {
    enabled: true,
    folder: config.folder,
    state: "idle",
    error: null,
    lastSyncedAt: null,
    conflict: null,
  };
  startPolling();
  await syncNow();
}

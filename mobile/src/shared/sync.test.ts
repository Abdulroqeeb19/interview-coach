import { describe, expect, it } from "vitest";
import { mergeSyncPayload, type SyncPayload } from "./sync";

const base: SyncPayload = {
  version: 1,
  updatedAt: 1_000,
  device: "local",
  fields: { profile: 100, cv: 100, clickThrough: 100, hotkeys: 100 },
  profile: "Local profile",
  cv: "Local CV",
  clickThrough: true,
  hotkeys: { listen: "Control+Shift+L" },
};

describe("mergeSyncPayload", () => {
  it("keeps each newer field and takes the remote value on a tie", () => {
    const remote: SyncPayload = {
      ...base,
      device: "remote",
      updatedAt: 2_000,
      fields: { profile: 300, cv: 50, clickThrough: 100, hotkeys: 200 },
      profile: "Remote profile",
      cv: "Remote CV",
      clickThrough: true,
      hotkeys: { answer: "Control+Shift+A" },
    };
    const merged = mergeSyncPayload(base, remote);
    expect(merged.profile).toBe("Remote profile");
    expect(merged.cv).toBe("Local CV");
    expect(merged.hotkeys).toEqual({ answer: "Control+Shift+A" });
    expect(merged.clickThrough).toBe(true);
    expect(merged.device).toBe("local");
    expect(merged.fields).toEqual({ profile: 300, cv: 100, clickThrough: 100, hotkeys: 200 });
    expect(merged.updatedAt).toBe(2_000);
  });

  it("lets remote win when both edits share a timestamp", () => {
    const remote: SyncPayload = {
      ...base,
      device: "remote",
      profile: "Remote profile",
      cv: "Remote CV",
    };
    const merged = mergeSyncPayload(base, remote);
    expect(merged.profile).toBe("Remote profile");
    expect(merged.cv).toBe("Remote CV");
  });

  it("treats an older remote file without field times as newer", () => {
    const { fields: _fields, ...older } = base;
    const remote: SyncPayload = {
      ...(older as SyncPayload),
      device: "remote",
      updatedAt: 5_000,
      profile: "Remote profile",
      cv: "Remote CV",
    };
    const merged = mergeSyncPayload(base, remote);
    expect(merged.profile).toBe("Remote profile");
    expect(merged.cv).toBe("Remote CV");
  });

  it("never rewrites equal values and keeps the local timestamp", () => {
    const remote: SyncPayload = { ...base, device: "remote", updatedAt: 2_000 };
    const merged = mergeSyncPayload(base, remote);
    expect(merged.profile).toBe(base.profile);
    expect(merged.cv).toBe(base.cv);
    expect(merged.fields).toEqual(base.fields);
  });
});

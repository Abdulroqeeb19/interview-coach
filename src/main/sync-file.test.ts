import { describe, expect, it } from "vitest";
import type { SyncPayload } from "../shared/sync";
import { decryptSync, encryptSync } from "./sync-file";

const payload: SyncPayload = {
  version: 1,
  updatedAt: 1_700_000_000_000,
  device: "ab12cd34",
  profile: "Six years as a backend engineer.",
  cv: "CV marker with a real employer.",
  clickThrough: false,
  hotkeys: { listen: "Control+Shift+K" },
};

describe("sync file", () => {
  it("round-trips the payload without exposing it", () => {
    const text = encryptSync(payload, "correct horse battery");
    expect(text).not.toContain("backend engineer");
    expect(decryptSync(text, "correct horse battery")).toEqual(payload);
  });

  it("rejects a wrong passphrase and a tampered file", () => {
    const text = encryptSync(payload, "correct horse battery");
    expect(decryptSync(text, "wrong passphrase")).toBeNull();

    const envelope = JSON.parse(text) as { data: string };
    envelope.data = Buffer.from("tampered").toString("base64");
    expect(decryptSync(JSON.stringify(envelope), "correct horse battery")).toBeNull();
    expect(decryptSync("not json", "correct horse battery")).toBeNull();
  });

  it("drops unknown actions and unusable shortcuts from a remote file", () => {
    const text = encryptSync(
      {
        ...payload,
        hotkeys: { listen: "shift+ctrl+k", bogus: "Control+Shift+Q", panic: "nope" },
      } as SyncPayload,
      "correct horse battery",
    );
    expect(decryptSync(text, "correct horse battery")?.hotkeys).toEqual({ listen: "Control+Shift+K" });
  });

  it("caps the synced background", () => {
    const text = encryptSync({ ...payload, profile: "x".repeat(5_000) }, "correct horse battery");
    expect(decryptSync(text, "correct horse battery")?.profile).toHaveLength(2_000);
  });

  it("caps the synced CV and tolerates an older file without one", () => {
    const text = encryptSync({ ...payload, cv: "y".repeat(7_000) }, "correct horse battery");
    expect(decryptSync(text, "correct horse battery")?.cv).toHaveLength(6_000);

    const { cv: _cv, ...older } = payload;
    const oldText = encryptSync(older as SyncPayload, "correct horse battery");
    expect(decryptSync(oldText, "correct horse battery")?.cv).toBe("");
  });
});

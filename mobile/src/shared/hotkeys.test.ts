import { describe, expect, it } from "vitest";
import { normalizeAccelerator } from "./hotkeys";

describe("normalizeAccelerator", () => {
  it("normalizes aliases and modifier order", () => {
    expect(normalizeAccelerator("shift+ctrl+l")).toBe("Control+Shift+L");
    expect(normalizeAccelerator("Ctrl + Alt + Space")).toBe("Control+Alt+Space");
    expect(normalizeAccelerator("Control+Shift+Space")).toBe("Control+Shift+Space");
  });

  it("accepts a function key on its own", () => {
    expect(normalizeAccelerator("f8")).toBe("F8");
  });

  it("rejects plain typing keys and malformed input", () => {
    expect(normalizeAccelerator("l")).toBeNull();
    expect(normalizeAccelerator("Ctrl+Shift")).toBeNull();
    expect(normalizeAccelerator("Ctrl+L+M")).toBeNull();
    expect(normalizeAccelerator("Ctrl+Ctrl+L")).toBeNull();
    expect(normalizeAccelerator("Ctrl+")).toBeNull();
    expect(normalizeAccelerator("")).toBeNull();
  });

  it("rejects unknown keys", () => {
    expect(normalizeAccelerator("Ctrl+Banana")).toBeNull();
    expect(normalizeAccelerator("Ctrl+F25")).toBeNull();
  });
});

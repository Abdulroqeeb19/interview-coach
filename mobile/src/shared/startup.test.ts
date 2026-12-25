import { describe, expect, it } from "vitest";
import { shouldStartHidden } from "./startup";

const base = { enabled: true, argv: ["app.exe"], platform: "win32", wasOpenedAtLogin: false };

describe("shouldStartHidden", () => {
  it("hides a Windows login launch that passes --hidden", () => {
    expect(shouldStartHidden({ ...base, argv: ["app.exe", "--hidden"] })).toBe(true);
  });

  it("hides a macOS launch the OS reports as a login item", () => {
    expect(shouldStartHidden({ ...base, platform: "darwin", wasOpenedAtLogin: true })).toBe(true);
  });

  it("shows the overlay on a normal launch", () => {
    expect(shouldStartHidden(base)).toBe(false);
    expect(shouldStartHidden({ ...base, platform: "darwin" })).toBe(false);
  });

  it("shows the overlay when open-at-login is off, even with a login flag", () => {
    expect(shouldStartHidden({ ...base, enabled: false, argv: ["app.exe", "--hidden"] })).toBe(false);
    expect(
      shouldStartHidden({
        ...base,
        enabled: false,
        platform: "darwin",
        wasOpenedAtLogin: true,
      }),
    ).toBe(false);
  });
});

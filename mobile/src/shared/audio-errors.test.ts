import { describe, expect, it } from "vitest";
import { classifyCaptureError } from "./audio-errors";

const named = (name: string, message = "capture failed") => Object.assign(new Error(message), { name });

describe("classifyCaptureError", () => {
  it("maps the Windows loopback failure to a driver hint", () => {
    const result = classifyCaptureError(named("NotReadableError"));
    expect(result.code).toBe("loopback-failed");
    expect(result.hint).toContain("default playback device");
  });

  it("maps permission and missing-device failures", () => {
    expect(classifyCaptureError(named("NotAllowedError")).code).toBe("permission-denied");
    expect(classifyCaptureError(named("NotFoundError")).code).toBe("no-device");
    expect(classifyCaptureError(named("AbortError")).code).toBe("device-busy");
  });

  it("falls back to an actionable unknown error", () => {
    const result = classifyCaptureError("boom");
    expect(result.code).toBe("unknown");
    expect(result.message).toBe("boom");
    expect(result.hint.length).toBeGreaterThan(0);
  });
});

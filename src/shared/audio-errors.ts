import type { ErrorInfo } from "./types";

/**
 * Maps browser capture failures to something the user can act on. The Windows loopback
 * path throws NotReadableError most often; that hint is the one that matters in practice.
 */
export function classifyCaptureError(error: unknown): ErrorInfo {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "System audio capture failed.";
  const message = raw.trim().slice(0, 300) || "System audio capture failed.";

  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return {
        code: "permission-denied",
        message,
        hint: "Allow screen and audio capture when Windows asks, then start again.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return {
        code: "no-device",
        message,
        hint: "Windows found no playback device. Connect or enable speakers or headphones, then start again.",
      };
    case "NotReadableError":
    case "TrackStartError":
      return {
        code: "loopback-failed",
        message,
        hint: "Windows could not open system audio. Set the correct default playback device, turn off audio enhancements, then start again.",
      };
    case "AbortError":
      return {
        code: "device-busy",
        message,
        hint: "Another app is holding the audio device. Close it and start again.",
      };
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return {
        code: "unsupported",
        message,
        hint: "This playback device cannot be captured. Try a different default output device.",
      };
    default:
      return {
        code: "unknown",
        message,
        hint: "Stop and start listening. If it keeps failing, restart the app.",
      };
  }
}

import { DEEPGRAM_USD_PER_MINUTE } from "./types";

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function deepgramCost(startedAt: number | null, now: number): number {
  if (!startedAt) return 0;
  return (Math.max(0, now - startedAt) / 60_000) * DEEPGRAM_USD_PER_MINUTE;
}

export function formatCost(usd: number): string {
  return `$${usd.toFixed(3)}`;
}

/** Groq returns "- " bullets; strip the marker so the UI can style its own. */
export function answerLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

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

/** Browser search returns content with citation markers that should not be read aloud. */
export function cleanAnswerText(raw: string): string {
  return raw
    .replace(/【[^】]*】/g, "")
    .replace(/\[\d+(?:[^\]]*)?\]/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/[ \t]+([.,!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Browser search lists results as `【id†title†host】`; the answer itself may cite them.
 * Best effort: a different marker format simply yields no hosts.
 */
export function extractSourceHosts(text: string, limit = 4): string[] {
  const hosts: string[] = [];
  for (const match of text.matchAll(/【\d+†[^】\n]*†([^】†\n]+)】/g)) {
    const host = (match[1] ?? "").trim().replace(/^www\./i, "").toLowerCase();
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) || hosts.includes(host)) continue;
    hosts.push(host);
    if (hosts.length >= limit) break;
  }
  return hosts;
}

/** Groq returns "- " bullets; strip the marker so the UI can style its own. */
export function answerLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

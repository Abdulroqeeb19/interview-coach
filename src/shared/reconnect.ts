const RECONNECTABLE = new Set([
  "deepgram-network",
  "deepgram-closed",
  "deepgram-timeout",
  "deepgram-http",
]);

/** Auth, bad requests and server-side config errors will fail again immediately. */
export function isReconnectable(code: string): boolean {
  return RECONNECTABLE.has(code);
}

/** 1 s, 2 s, 4 s, then capped at 8 s. */
export function reconnectDelay(attempt: number): number {
  return Math.min(1_000 * 2 ** Math.max(0, attempt - 1), 8_000);
}

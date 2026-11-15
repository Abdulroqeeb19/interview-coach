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

/** Audio held while the socket is down: about ten seconds of 48 kHz mono PCM. */
export const MAX_GAP_BYTES = 1_000_000;

/** Keeps the newest audio when the socket is down, dropping the oldest beyond the cap. */
export function pushGap(queue: Buffer[], chunk: Buffer): void {
  queue.push(chunk);
  let total = queue.reduce((sum, item) => sum + item.length, 0);
  while (total > MAX_GAP_BYTES && queue.length > 1) {
    total -= queue.shift()!.length;
  }
}

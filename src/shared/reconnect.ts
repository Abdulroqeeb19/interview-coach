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

/** Three retries (1 s, 2 s, 4 s) plus three 10 s open timeouts is under 40 s. */
export const MAX_GAP_SECONDS = 40;

/** Holds the whole reconnect budget at the capture rate, so no audio is dropped mid-retry. */
export function gapLimit(sampleRate: number): number {
  return Math.ceil(Math.max(8_000, sampleRate) * 2 * MAX_GAP_SECONDS);
}

/** Keeps audio for the whole retry window; the cap only guards against a stuck state machine. */
export function pushGap(queue: Buffer[], chunk: Buffer, maxBytes = gapLimit(48_000)): void {
  queue.push(chunk);
  let total = queue.reduce((sum, item) => sum + item.length, 0);
  while (total > maxBytes && queue.length > 1) {
    total -= queue.shift()!.length;
  }
}

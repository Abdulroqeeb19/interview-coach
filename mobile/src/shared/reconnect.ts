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

/** Consecutive drops without a sustained session before the listener stops. */
export const MAX_RECONNECT_ATTEMPTS = 3;

/**
 * A socket must stay open this long to count as healthy. A socket that opens
 * and closes at once, even if it transcribes, never refills the budget.
 */
export const HEALTHY_SESSION_MS = 10_000;

export type RetryOutcome = {
  /** Retry attempts spent, counting this drop. */
  attempts: number;
  /** Delay before the next open, or null when the listener must stop. */
  delayMs: number | null;
};

/**
 * Decides what a dropped socket does next. Only a session that stayed open for
 * `HEALTHY_SESSION_MS` refills the budget; without one, each drop spends a
 * retry until all three are gone and the listener stops with an error.
 */
export function afterDrop(input: {
  attempts: number;
  reconnectable: boolean;
  sampleRate: number;
  /** How long the socket that just dropped stayed open. */
  openMs: number;
}): RetryOutcome {
  const spent =
    input.openMs >= HEALTHY_SESSION_MS ? 0 : Math.max(0, Math.trunc(input.attempts));
  if (!input.reconnectable || input.sampleRate <= 0 || spent >= MAX_RECONNECT_ATTEMPTS) {
    return { attempts: spent, delayMs: null };
  }
  const attempts = spent + 1;
  return { attempts, delayMs: reconnectDelay(attempts) };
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

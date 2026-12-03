import WebSocket from "ws";
import { gapLimit } from "../shared/reconnect";
import { addDeepgramVocabulary, DEEPGRAM_LANGUAGE } from "../shared/transcription";
import type { ErrorInfo } from "../shared/types";

export type DeepgramHandlers = {
  onOpen(): void;
  onTranscript(text: string, final: boolean): void;
  onUtteranceEnd(): void;
  onError(error: ErrorInfo): void;
  onClose(): void;
};

export type DeepgramSession = {
  send(chunk: Buffer): void;
  close(): void;
  /** Test hook: kills the socket as if the network dropped, so reconnect can be exercised. */
  drop(): void;
};

const OPEN_TIMEOUT_MS = 10_000;
const KEEPALIVE_MS = 8_000;
const DRAIN_MS = 25;
export const MAX_BUFFERED_BYTES = 1_000_000;
/** Queue budget for a backed-up socket; it covers a whole reconnect gap at any capture rate. */
export const MAX_QUEUED_BYTES = gapLimit(48_000);

/**
 * Sends audio in order. A chunk that arrives while the socket is backed up, or
 * while earlier audio is still queued, waits in the queue. The queue is bounded
 * by bytes, not by a chunk count, so flushing a long reconnect gap is not cut
 * off at the socket's in-flight guard.
 */
export function routeChunk(
  chunk: Buffer,
  state: { closed: boolean; open: boolean; bufferedAmount: number },
  queue: Buffer[],
  send: (chunk: Buffer) => void,
  limitBytes = MAX_QUEUED_BYTES,
): void {
  if (state.closed) return;
  // The fast path keeps live audio flowing without touching the queue.
  if (state.open && queue.length === 0 && state.bufferedAmount < MAX_BUFFERED_BYTES) {
    send(chunk);
    return;
  }
  queue.push(chunk);
  let total = queue.reduce((sum, item) => sum + item.length, 0);
  while (total > limitBytes && queue.length > 1) {
    total -= queue.shift()!.length;
  }
  // A closed or backed-up socket keeps the queue for the drain pump.
  if (state.open) drainQueue(state, queue, send);
}

/**
 * Sends queued audio oldest-first while the socket has room, so a gap flush is
 * paced instead of dropped. Returns how many chunks are still waiting.
 */
export function drainQueue(
  state: { open: boolean; bufferedAmount: number },
  queue: Buffer[],
  send: (chunk: Buffer) => void,
): number {
  while (state.open && queue.length > 0 && state.bufferedAmount < MAX_BUFFERED_BYTES) {
    const next = queue.shift()!;
    send(next);
    state.bufferedAmount += next.length;
  }
  return queue.length;
}

export function openDeepgram(
  key: string,
  sampleRate: number,
  handlers: DeepgramHandlers,
): DeepgramSession {
  const params = new URLSearchParams({
    model: "nova-3",
    language: DEEPGRAM_LANGUAGE,
    encoding: "linear16",
    sample_rate: String(sampleRate),
    channels: "1",
    interim_results: "true",
    smart_format: "true",
    vad_events: "true",
    utterance_end_ms: "1000",
    endpointing: "300",
  });
  addDeepgramVocabulary(params);

  const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, {
    headers: { Authorization: `Token ${key}` },
  });
  const queue: Buffer[] = [];
  const queueLimit = gapLimit(sampleRate);
  let closed = false;
  let opened = false;
  let drainTimer: NodeJS.Timeout | undefined;

  /** Moves queued audio into the socket as it frees room, keeping reconnect order. */
  function pump(): void {
    if (closed || ws.readyState !== WebSocket.OPEN) return;
    const left = drainQueue(
      { open: true, bufferedAmount: ws.bufferedAmount },
      queue,
      (next) => ws.send(next),
    );
    if (left === 0) stopDrain();
  }

  function startDrain(): void {
    if (drainTimer) return;
    drainTimer = setInterval(pump, DRAIN_MS);
    drainTimer.unref();
  }

  function stopDrain(): void {
    clearInterval(drainTimer);
    drainTimer = undefined;
  }

  const openTimer = setTimeout(() => {
    fail({
      code: "deepgram-timeout",
      message: "Deepgram did not accept the connection.",
      hint: "Check your internet connection, then start again.",
    });
  }, OPEN_TIMEOUT_MS);

  const keepalive = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" }));
  }, KEEPALIVE_MS);

  function fail(error: ErrorInfo): void {
    if (closed) return;
    closed = true;
    clearTimeout(openTimer);
    clearInterval(keepalive);
    stopDrain();
    queue.length = 0;
    try {
      ws.terminate();
    } catch {
      // Already gone.
    }
    handlers.onError(error);
  }

  ws.on("open", () => {
    if (closed) return;
    opened = true;
    clearTimeout(openTimer);
    handlers.onOpen();
    // Audio queued before the socket opened waits for the pump instead of being
    // blasted at it ahead of the reconnect flush.
    if (queue.length > 0) startDrain();
  });

  ws.on("message", (data) => {
    if (closed) return;
    let message: unknown;
    try {
      const raw = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    const type = (message as { type?: unknown }).type;

    if (type === "Results") {
      const result = message as {
        is_final?: boolean;
        channel?: { alternatives?: Array<{ transcript?: string }> };
      };
      const text = result.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
      if (text) handlers.onTranscript(text, result.is_final === true);
      return;
    }

    if (type === "UtteranceEnd") {
      handlers.onUtteranceEnd();
      return;
    }

    if (type === "Error") {
      const description = (message as { description?: unknown }).description;
      fail({
        code: "deepgram-error",
        message:
          typeof description === "string" && description
            ? description.slice(0, 300)
            : "Deepgram reported an error.",
        hint: "Check the Deepgram key and account credits, then start again.",
      });
    }
  });

  ws.on("unexpected-response", (_request, response) => {
    const status = response.statusCode ?? 0;
    const rejected = status === 401 || status === 403;
    const retryable = status === 429 || status >= 500;
    fail({
      code: rejected ? "deepgram-key" : retryable ? "deepgram-http" : "deepgram-rejected",
      message: `Deepgram refused the connection (${status}).`,
      hint: rejected
        ? "The Deepgram key was rejected. Paste a valid key in Settings."
        : retryable
          ? "Deepgram is unreachable right now. Trying again shortly."
          : "Check the key's project and permissions in the Deepgram console.",
    });
  });

  ws.on("error", (error) => {
    fail({
      code: "deepgram-network",
      message: error.message || "Could not reach Deepgram.",
      hint: "Check your internet connection, then start again.",
    });
  });

  ws.on("close", () => {
    clearTimeout(openTimer);
    clearInterval(keepalive);
    if (closed) return;
    closed = true;
    stopDrain();
    queue.length = 0;
    handlers.onClose();
  });

  return {
    send(chunk) {
      // Pre-open audio and a backed-up socket share one queue bounded by the
      // reconnect-gap budget, so a long gap flush is paced by the pump instead
      // of being cut off at a chunk count.
      routeChunk(
        chunk,
        {
          closed,
          open: ws.readyState === WebSocket.OPEN,
          bufferedAmount: ws.bufferedAmount,
        },
        queue,
        (next) => ws.send(next),
        queueLimit,
      );
      if (queue.length > 0) startDrain();
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(openTimer);
      clearInterval(keepalive);
      stopDrain();
      queue.length = 0;
      if (opened && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "CloseStream" }));
        } catch {
          // Closing anyway.
        }
        setTimeout(() => {
          try {
            ws.close();
          } catch {
            // Already closed.
          }
        }, 300);
      } else {
        try {
          ws.terminate();
        } catch {
          // Already gone.
        }
      }
    },
    drop() {
      if (closed) return;
      try {
        ws.terminate();
      } catch {
        // Already gone.
      }
    },
  };
}

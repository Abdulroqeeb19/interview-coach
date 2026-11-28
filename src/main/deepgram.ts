import WebSocket from "ws";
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
export const MAX_BUFFERED_BYTES = 1_000_000;
export const MAX_QUEUED_CHUNKS = 50;

/**
 * Sends a chunk, holding it in the bounded queue when the socket cannot take
 * more yet. Backpressure never drops audio while a send can still succeed; the
 * queue drains in order as soon as `bufferedAmount` recovers.
 */
export function routeChunk(
  chunk: Buffer,
  state: { closed: boolean; open: boolean; bufferedAmount: number },
  queue: Buffer[],
  send: (chunk: Buffer) => void,
): void {
  if (state.closed) return;
  if (state.open && state.bufferedAmount < MAX_BUFFERED_BYTES) {
    for (const queued of queue.splice(0)) send(queued);
    send(chunk);
    return;
  }
  if (queue.length >= MAX_QUEUED_CHUNKS) queue.shift();
  queue.push(chunk);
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
  let closed = false;
  let opened = false;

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
    for (const chunk of queue.splice(0)) ws.send(chunk);
    handlers.onOpen();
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
    handlers.onClose();
  });

  return {
    send(chunk) {
      // Pre-open audio and a backed-up socket share one bounded queue, so the
      // first words survive and a slow socket never silently eats a chunk.
      routeChunk(
        chunk,
        {
          closed,
          open: ws.readyState === WebSocket.OPEN,
          bufferedAmount: ws.bufferedAmount,
        },
        queue,
        (next) => ws.send(next),
      );
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(openTimer);
      clearInterval(keepalive);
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

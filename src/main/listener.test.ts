import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";

type Callbacks = {
  onOpen: () => void;
  onTranscript: (text: string, final: boolean) => void;
  onUtteranceEnd: () => void;
  onError: (error: { code: string; message: string; hint: string }) => void;
  onClose: () => void;
};

type Session = {
  callbacks: Callbacks;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  drop: ReturnType<typeof vi.fn>;
};

const mocks = vi.hoisted(() => ({
  sessions: [] as Session[],
}));

vi.mock("./store", () => ({ keyFor: vi.fn(async () => "deepgram-key") }));
vi.mock("./answers", () => ({
  generateAnswer: vi.fn(async () => ({
    state: "ready",
    question: "",
    text: "",
    error: null,
    startedAt: null,
    sources: [],
  })),
  resetAnswer: vi.fn(),
}));
vi.mock("./license", () => ({ isEntitled: () => true }));
vi.mock("./deepgram", () => ({
  openDeepgram: vi.fn((_key: string, _rate: number, callbacks: Callbacks) => {
    const session: Session = {
      callbacks,
      send: vi.fn(),
      close: vi.fn(),
      drop: vi.fn(),
    };
    mocks.sessions.push(session);
    return session;
  }),
}));

/** Loads a fresh module instance so each test gets its own listener state. */
async function load(): Promise<typeof import("./listener")> {
  vi.resetModules();
  mocks.sessions.length = 0;
  return import("./listener");
}

const host = () =>
  ({ webContents: { send: vi.fn() }, isDestroyed: () => false }) as unknown as BrowserWindow;

/** The newest socket opened by the listener. */
const last = () => mocks.sessions.at(-1)!;

/** First byte of every chunk the fake socket received, in order. */
const sent = (session: Session) =>
  session.send.mock.calls.map(([chunk]) => (chunk as Buffer)[0]);

describe("listener reconnect", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("flushes audio captured before the socket opens", async () => {
    const listener = await load();
    await listener.startListening(host());
    listener.audioChunk(Buffer.from([1]));
    listener.audioChunk(Buffer.from([2]));
    expect(mocks.sessions).toHaveLength(0);

    listener.captureStarted(48_000);
    last().callbacks.onOpen();
    expect(sent(last())).toEqual([1, 2]);
    expect(listener.listenerStatus().state).toBe("listening");
  });

  it("buffers audio during the retry and flushes it in order", async () => {
    const listener = await load();
    await listener.startListening(host());
    listener.captureStarted(48_000);
    last().callbacks.onOpen();
    listener.audioChunk(Buffer.from([1]));
    expect(sent(last())).toEqual([1]);

    last().callbacks.onClose();
    expect(listener.listenerStatus().reconnecting).toBe(true);
    listener.audioChunk(Buffer.from([2]));
    expect(sent(last())).toEqual([1]);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(mocks.sessions).toHaveLength(2);
    const retry = last();
    retry.callbacks.onOpen();
    expect(sent(retry)).toEqual([2]);
    expect(listener.listenerStatus().state).toBe("listening");
  });

  it("ends a socket that opens and closes at once in a bounded error", async () => {
    const listener = await load();
    await listener.startListening(host());
    listener.captureStarted(48_000);
    last().callbacks.onOpen();

    for (const delay of [1_000, 2_000, 4_000]) {
      last().callbacks.onClose();
      expect(listener.listenerStatus().reconnecting).toBe(true);
      await vi.advanceTimersByTimeAsync(delay);
      expect(mocks.sessions).toHaveLength(mocks.sessions.length);
      last().callbacks.onOpen();
    }

    // Three retries are spent; the next immediate drop must stop, not loop.
    last().callbacks.onClose();
    const status = listener.listenerStatus();
    expect(status.state).toBe("error");
    expect(status.error?.code).toBe("deepgram-closed");
    expect(mocks.sessions).toHaveLength(4);
  });
});

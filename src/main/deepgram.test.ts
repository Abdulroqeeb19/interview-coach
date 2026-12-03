import { describe, expect, it } from "vitest";
import { gapLimit } from "../shared/reconnect";
import { drainQueue, MAX_BUFFERED_BYTES, routeChunk } from "./deepgram";

function harness(open: boolean, bufferedAmount = 0) {
  const queue: Buffer[] = [];
  const sent: Buffer[] = [];
  const state = { closed: false, open, bufferedAmount };
  const send = (chunk: Buffer) => sent.push(chunk);
  return { queue, sent, state, send };
}

/** 100 ms mono 16-bit chunks, as the capture worklet posts them at 48 kHz. */
const CHUNK_BYTES = 9_600;

describe("routeChunk", () => {
  it("queues audio that arrives before the socket opens", () => {
    const { queue, sent, state, send } = harness(false);
    routeChunk(Buffer.from([1]), state, queue, send);
    routeChunk(Buffer.from([2]), state, queue, send);
    expect(sent).toEqual([]);
    expect(queue.map((chunk) => chunk[0])).toEqual([1, 2]);
  });

  it("holds a chunk when the socket is backed up instead of dropping it", () => {
    const { queue, sent, state, send } = harness(true, 2_000_000);
    routeChunk(Buffer.from([1]), state, queue, send);
    expect(sent).toEqual([]);
    expect(queue.map((chunk) => chunk[0])).toEqual([1]);
  });

  it("drains queued audio in order before the next live chunk", () => {
    const { queue, sent, state, send } = harness(true, 2_000_000);
    routeChunk(Buffer.from([1]), state, queue, send);
    routeChunk(Buffer.from([2]), state, queue, send);
    state.bufferedAmount = 0;
    routeChunk(Buffer.from([3]), state, queue, send);
    expect(sent.map((chunk) => chunk[0])).toEqual([1, 2, 3]);
    expect(queue).toEqual([]);
  });

  it("sends live audio straight to an open, empty socket", () => {
    const { queue, sent, state, send } = harness(true);
    routeChunk(Buffer.from([1]), state, queue, send);
    expect(sent).toHaveLength(1);
    expect(queue).toEqual([]);
  });

  it("only drops audio past the byte budget, oldest first", () => {
    const { queue, sent, state, send } = harness(true, 2_000_000);
    const limit = 20_000;
    for (let i = 0; i < 12; i += 1) {
      routeChunk(Buffer.alloc(5_000, i), state, queue, send, limit);
    }
    // 60 KB queued against a 20 KB budget: the newest four chunks survive.
    expect(queue).toHaveLength(4);
    expect(queue[0]?.[0]).toBe(8);
    expect(sent).toEqual([]);
  });

  it("does nothing after the session closed", () => {
    const { queue, sent, state, send } = harness(true);
    state.closed = true;
    routeChunk(Buffer.from([1]), state, queue, send);
    expect(sent).toEqual([]);
    expect(queue).toEqual([]);
  });
});

describe("drainQueue", () => {
  it("keeps a full 40 s reconnect gap and delivers it in order", () => {
    const { queue, sent, state, send } = harness(true, MAX_BUFFERED_BYTES);
    const limit = gapLimit(48_000);
    const gap = Array.from({ length: 400 }, (_, i) => Buffer.alloc(CHUNK_BYTES, i + 1));
    for (const chunk of gap) routeChunk(chunk, state, queue, send, limit);
    // The socket is backed up for the whole flush, so nothing is sent or dropped.
    expect(queue).toHaveLength(gap.length);
    expect(sent).toEqual([]);

    // Recover the socket: each pass sends until the in-flight guard fills again.
    let passes = 0;
    while (queue.length > 0 && passes < 100) {
      state.bufferedAmount = 0;
      drainQueue(state, queue, send);
      passes += 1;
    }
    expect(passes).toBeLessThan(100);
    expect(sent).toEqual(gap);
    expect(queue).toEqual([]);
  });

  it("paces each pass to the in-flight guard", () => {
    const queue = Array.from({ length: 400 }, (_, i) => Buffer.alloc(CHUNK_BYTES, i + 1));
    const state = { open: true, bufferedAmount: 0 };
    const sent: Buffer[] = [];
    drainQueue(state, queue, (chunk) => sent.push(chunk));
    expect(sent.length).toBeGreaterThan(0);
    expect(state.bufferedAmount).toBeGreaterThanOrEqual(MAX_BUFFERED_BYTES);
    expect(state.bufferedAmount).toBeLessThan(MAX_BUFFERED_BYTES + CHUNK_BYTES);
    expect(queue.length).toBe(400 - sent.length);
  });

  it("keeps the queue while the socket is closed", () => {
    const queue = [Buffer.from([1]), Buffer.from([2])];
    const sent: Buffer[] = [];
    const left = drainQueue({ open: false, bufferedAmount: 0 }, queue, (chunk) => sent.push(chunk));
    expect(sent).toEqual([]);
    expect(left).toBe(2);
  });
});

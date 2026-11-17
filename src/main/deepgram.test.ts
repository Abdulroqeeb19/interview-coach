import { describe, expect, it } from "vitest";
import { MAX_QUEUED_CHUNKS, routeChunk } from "./deepgram";

function harness(open: boolean, bufferedAmount = 0) {
  const queue: Buffer[] = [];
  const sent: number[] = [];
  const state = { closed: false, open, bufferedAmount };
  const send = (chunk: Buffer) => sent.push(chunk[0] ?? -1);
  return { queue, sent, state, send };
}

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
    expect(sent).toEqual([1, 2, 3]);
    expect(queue).toEqual([]);
  });

  it("keeps the newest chunks when the queue is full", () => {
    const { queue, state, send } = harness(true, 2_000_000);
    for (let i = 0; i < MAX_QUEUED_CHUNKS + 2; i += 1) {
      routeChunk(Buffer.from([i]), state, queue, send);
    }
    expect(queue).toHaveLength(MAX_QUEUED_CHUNKS);
    expect(queue[0]?.[0]).toBe(2);
  });

  it("does nothing after the session closed", () => {
    const { queue, sent, state, send } = harness(true);
    state.closed = true;
    routeChunk(Buffer.from([1]), state, queue, send);
    expect(sent).toEqual([]);
    expect(queue).toEqual([]);
  });
});

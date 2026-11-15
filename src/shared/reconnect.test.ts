import { describe, expect, it } from "vitest";
import { gapLimit, isReconnectable, MAX_GAP_SECONDS, pushGap, reconnectDelay } from "./reconnect";

describe("isReconnectable", () => {
  it("retries transient transport and server failures", () => {
    expect(isReconnectable("deepgram-network")).toBe(true);
    expect(isReconnectable("deepgram-closed")).toBe(true);
    expect(isReconnectable("deepgram-timeout")).toBe(true);
    expect(isReconnectable("deepgram-http")).toBe(true);
  });

  it("does not retry auth, rejected requests or capture failures", () => {
    expect(isReconnectable("deepgram-key")).toBe(false);
    expect(isReconnectable("deepgram-rejected")).toBe(false);
    expect(isReconnectable("capture-ended")).toBe(false);
    expect(isReconnectable("no-key")).toBe(false);
  });
});

describe("reconnectDelay", () => {
  it("backs off 1 s, 2 s, 4 s and caps at 8 s", () => {
    expect(reconnectDelay(0)).toBe(1_000);
    expect(reconnectDelay(1)).toBe(1_000);
    expect(reconnectDelay(2)).toBe(2_000);
    expect(reconnectDelay(3)).toBe(4_000);
    expect(reconnectDelay(4)).toBe(8_000);
    expect(reconnectDelay(9)).toBe(8_000);
  });
});

describe("pushGap", () => {
  it("keeps the newest audio when a hard cap is hit", () => {
    const queue: Buffer[] = [];
    for (let i = 0; i < 5; i += 1) pushGap(queue, Buffer.alloc(300_000, i), 1_000_000);
    expect(queue.reduce((sum, chunk) => sum + chunk.length, 0)).toBeLessThanOrEqual(1_000_000);
    expect(queue.map((chunk) => chunk[0])).toEqual([2, 3, 4]);
  });

  it("holds every chunk from the full reconnect window", () => {
    const queue: Buffer[] = [];
    const limit = gapLimit(48_000);
    const chunks = Math.ceil((MAX_GAP_SECONDS * 48_000 * 2) / 9_600);
    for (let i = 0; i < chunks; i += 1) pushGap(queue, Buffer.alloc(9_600), limit);
    expect(queue.length).toBe(chunks);
    expect(queue.reduce((sum, chunk) => sum + chunk.length, 0)).toBeLessThanOrEqual(limit);
  });
});

describe("gapLimit", () => {
  it("covers the bounded retry window and scales with the capture rate", () => {
    expect(gapLimit(48_000)).toBeGreaterThanOrEqual(48_000 * 2 * 37);
    expect(gapLimit(96_000)).toBeGreaterThan(gapLimit(48_000));
  });
});

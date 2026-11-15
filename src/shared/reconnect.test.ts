import { describe, expect, it } from "vitest";
import { isReconnectable, MAX_GAP_BYTES, pushGap, reconnectDelay } from "./reconnect";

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
  it("keeps the newest audio and stays within the cap", () => {
    const queue: Buffer[] = [];
    for (let i = 0; i < 5; i += 1) pushGap(queue, Buffer.alloc(300_000, i));
    expect(queue.reduce((sum, chunk) => sum + chunk.length, 0)).toBeLessThanOrEqual(MAX_GAP_BYTES);
    expect(queue.map((chunk) => chunk[0])).toEqual([2, 3, 4]);
  });
});

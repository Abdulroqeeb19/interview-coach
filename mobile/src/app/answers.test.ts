import { afterEach, describe, expect, it, vi } from "vitest";
import { generateAnswer } from "./answers";

const input = {
  question: "Tell me about a launch.",
  context: "Tell me about a launch.",
  cv: "Shipped v2 in 2025.",
  groqKey: "gsk-test",
  entitled: true,
};

afterEach(() => {
  vi.useRealTimers();
});

describe("generateAnswer timeout", () => {
  it("stops waiting after 30 seconds and reports a timeout", async () => {
    vi.useFakeTimers();
    const fetchImpl = ((_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        // The app aborts the request through its signal; simulate that rejection.
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;

    let settled: Awaited<ReturnType<typeof generateAnswer>> | null = null;
    const pending = generateAnswer({ ...input, fetchImpl }).then((result) => {
      settled = result;
      return result;
    });

    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("groq-timeout");
    }
  });

  it("reports a network error, not a timeout, when the request fails early", async () => {
    const fetchImpl = (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    const result = await generateAnswer({ ...input, fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("groq-network");
    }
  });
});

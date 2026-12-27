import { describe, expect, it } from "vitest";
import { buildDeepgramUrl } from "./deepgram-url";
import { DEEPGRAM_KEYTERMS, DEEPGRAM_LANGUAGE } from "../shared/transcription";

describe("buildDeepgramUrl", () => {
  it("matches the desktop Deepgram settings and keyterms", () => {
    const url = new URL(buildDeepgramUrl(16_000));
    expect(url.protocol).toBe("wss:");
    expect(url.host).toBe("api.deepgram.com");
    expect(url.pathname).toBe("/v1/listen");
    expect(url.searchParams.get("model")).toBe("nova-3");
    expect(url.searchParams.get("language")).toBe(DEEPGRAM_LANGUAGE);
    expect(url.searchParams.get("encoding")).toBe("linear16");
    expect(url.searchParams.get("sample_rate")).toBe("16000");
    expect(url.searchParams.get("channels")).toBe("1");
    expect(url.searchParams.get("interim_results")).toBe("true");
    expect(url.searchParams.get("smart_format")).toBe("true");
    expect(url.searchParams.get("vad_events")).toBe("true");
    expect(url.searchParams.get("utterance_end_ms")).toBe("1000");
    expect(url.searchParams.get("endpointing")).toBe("300");
    expect(url.searchParams.getAll("keyterm")).toEqual([...DEEPGRAM_KEYTERMS]);
  });
});

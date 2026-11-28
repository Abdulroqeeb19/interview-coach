import { describe, expect, it } from "vitest";
import { addDeepgramVocabulary, DEEPGRAM_KEYTERMS, DEEPGRAM_LANGUAGE } from "./transcription";

describe("Deepgram vocabulary", () => {
  it("stays inside the documented keyterm limit with unique terms", () => {
    expect(DEEPGRAM_KEYTERMS.length).toBeLessThanOrEqual(100);
    expect(new Set(DEEPGRAM_KEYTERMS).size).toBe(DEEPGRAM_KEYTERMS.length);
    expect(DEEPGRAM_KEYTERMS.every((term) => term.trim() === term && term.length > 0)).toBe(true);
  });

  it("appends every keyterm without disturbing the other parameters", () => {
    const params = new URLSearchParams({ model: "nova-3", language: DEEPGRAM_LANGUAGE });
    addDeepgramVocabulary(params);
    expect(params.getAll("keyterm")).toEqual([...DEEPGRAM_KEYTERMS]);
    expect(params.get("language")).toBe("en");
  });
});

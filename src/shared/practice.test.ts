import { describe, expect, it } from "vitest";
import {
  averageScore,
  MAX_PRACTICE_ANSWER_CHARS,
  parsePracticeFeedback,
  PRACTICE_HISTORY_LIMIT,
  readTranscript,
  sanitizePracticeHistory,
} from "./practice";
import type { PracticeSession } from "./types";

const GOOD = JSON.stringify({
  clarity: 4,
  structure: 3,
  evidence: 2,
  brevity: 5,
  improvement: "Lead with the result, then the method.",
});

function session(id: string): PracticeSession {
  return {
    id,
    question: "Tell me about yourself.",
    answer: "I am a backend engineer.",
    feedback: {
      scores: { clarity: 4, structure: 4, evidence: 3, brevity: 5 },
      improvement: "Add one number.",
    },
    createdAt: 1_700_000_000_000,
  };
}

describe("parsePracticeFeedback", () => {
  it("reads the four scores and the improvement", () => {
    expect(parsePracticeFeedback(GOOD)).toEqual({
      scores: { clarity: 4, structure: 3, evidence: 2, brevity: 5 },
      improvement: "Lead with the result, then the method.",
    });
  });

  it("accepts fenced JSON and rounds fractional scores", () => {
    const fenced = `\`\`\`json\n${JSON.stringify({
      clarity: 4.4,
      structure: 2.6,
      evidence: 3,
      brevity: 5,
      improvement: "Tighten the opening.",
    })}\n\`\`\``;
    expect(parsePracticeFeedback(fenced)?.scores).toEqual({
      clarity: 4,
      structure: 3,
      evidence: 3,
      brevity: 5,
    });
  });

  it("returns null for malformed or incomplete feedback", () => {
    expect(parsePracticeFeedback("not json")).toBeNull();
    expect(parsePracticeFeedback("{}")).toBeNull();
    expect(
      parsePracticeFeedback(
        JSON.stringify({ clarity: 4, structure: 3, evidence: 2, brevity: 5 }),
      ),
    ).toBeNull();
    expect(
      parsePracticeFeedback(
        JSON.stringify({
          clarity: 4,
          structure: 3,
          evidence: 2,
          brevity: 9,
          improvement: "Too high.",
        }),
      ),
    ).toBeNull();
  });
});

describe("averageScore", () => {
  it("averages the four axes", () => {
    const feedback = parsePracticeFeedback(GOOD);
    expect(feedback && averageScore(feedback)).toBe(3.5);
  });
});

describe("sanitizePracticeHistory", () => {
  it("keeps valid sessions newest-first and caps the list", () => {
    const input = Array.from({ length: PRACTICE_HISTORY_LIMIT + 5 }, (_, index) =>
      session(`s${index}`),
    );
    const out = sanitizePracticeHistory(input);
    expect(out).toHaveLength(PRACTICE_HISTORY_LIMIT);
    expect(out[0]?.id).toBe("s0");
    expect(out.at(-1)?.id).toBe(`s${PRACTICE_HISTORY_LIMIT - 1}`);
  });

  it("drops entries with a missing transcript or invalid feedback", () => {
    const broken = { ...session("bad"), answer: "" };
    const unusable = { ...session("worse"), feedback: { scores: {}, improvement: "" } };
    expect(sanitizePracticeHistory([broken, session("ok"), unusable]).map((item) => item.id)).toEqual([
      "ok",
    ]);
  });

  it("truncates a long transcript", () => {
    const long = { ...session("long"), answer: "x".repeat(MAX_PRACTICE_ANSWER_CHARS + 50) };
    expect(sanitizePracticeHistory([long])[0]?.answer).toHaveLength(MAX_PRACTICE_ANSWER_CHARS);
  });

  it("returns an empty list for a non-array", () => {
    expect(sanitizePracticeHistory(null)).toEqual([]);
    expect(sanitizePracticeHistory({})).toEqual([]);
  });
});

describe("readTranscript", () => {
  it("reads the first channel alternative", () => {
    expect(
      readTranscript({
        results: { channels: [{ alternatives: [{ transcript: "  Hello there.  " }] }] },
      }),
    ).toBe("Hello there.");
  });

  it("returns an empty string for an unexpected shape", () => {
    expect(readTranscript(null)).toBe("");
    expect(readTranscript({ results: {} })).toBe("");
    expect(readTranscript({ results: { channels: [{ alternatives: [] }] } })).toBe("");
  });
});

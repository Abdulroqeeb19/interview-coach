import { describe, expect, it } from "vitest";
import {
  averageScore,
  isOverTarget,
  MAX_CUSTOM_QUESTIONS,
  MAX_PRACTICE_ANSWER_CHARS,
  MAX_PRACTICE_DURATION_MS,
  MAX_PRACTICE_QUESTION_CHARS,
  parsePracticeFeedback,
  PRACTICE_HISTORY_LIMIT,
  PRACTICE_QUESTIONS,
  PRACTICE_TARGET_MS,
  practiceTrend,
  readTranscript,
  sanitizeCustomQuestions,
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
      followUp: "Can you say what you measured?",
    },
    durationMs: 42_000,
    createdAt: 1_700_000_000_000,
  };
}

describe("parsePracticeFeedback", () => {
  it("reads the four scores and the improvement", () => {
    expect(parsePracticeFeedback(GOOD)).toEqual({
      scores: { clarity: 4, structure: 3, evidence: 2, brevity: 5 },
      improvement: "Lead with the result, then the method.",
      followUp: "",
    });
  });

  it("reads one follow-up question and defaults it to empty", () => {
    const withFollowUp = JSON.stringify({
      clarity: 4,
      structure: 4,
      evidence: 3,
      brevity: 4,
      improvement: "Add one number.",
      followUp: "  Can you give an example of a time you cut latency?  ",
    });
    expect(parsePracticeFeedback(withFollowUp)?.followUp).toBe(
      "Can you give an example of a time you cut latency?",
    );
    expect(parsePracticeFeedback(GOOD)?.followUp).toBe("");
    const long = JSON.stringify({
      clarity: 4,
      structure: 4,
      evidence: 3,
      brevity: 4,
      improvement: "Add one number.",
      followUp: "q".repeat(500),
    });
    expect(parsePracticeFeedback(long)?.followUp).toHaveLength(200);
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

  it("keeps a sane duration and defaults old sessions to zero", () => {
    const old = { ...session("old") } as Record<string, unknown>;
    delete old.durationMs;
    const clamped = { ...session("clamped"), durationMs: MAX_PRACTICE_DURATION_MS + 10_000 };
    const negative = { ...session("negative"), durationMs: -5 };
    expect(sanitizePracticeHistory([old, clamped, negative]).map((item) => item.durationMs)).toEqual([
      0,
      MAX_PRACTICE_DURATION_MS,
      0,
    ]);
  });

  it("returns an empty list for a non-array", () => {
    expect(sanitizePracticeHistory(null)).toEqual([]);
    expect(sanitizePracticeHistory({})).toEqual([]);
  });

  it("keeps a saved follow-up and defaults old sessions to empty", () => {
    const old = { ...session("old") } as Record<string, unknown>;
    old.feedback = { scores: { clarity: 4, structure: 4, evidence: 3, brevity: 5 }, improvement: "Add one number." };
    expect(sanitizePracticeHistory([session("new"), old])).toMatchObject([
      { id: "new", feedback: { followUp: "Can you say what you measured?" } },
      { id: "old", feedback: { followUp: "" } },
    ]);
  });
});

describe("practiceTrend", () => {
  it("averages the newest window and compares it with the previous one", () => {
    const strong = session("strong");
    const recent = Array.from({ length: 5 }, (_, index) => ({
      ...strong,
      id: `recent-${index}`,
      feedback: {
        scores: { clarity: 5, structure: 4, evidence: 4, brevity: 5 },
        improvement: "Keep it.",
        followUp: "",
      },
    }));
    const earlier = Array.from({ length: 5 }, (_, index) => ({
      ...strong,
      id: `earlier-${index}`,
      feedback: {
        scores: { clarity: 3, structure: 3, evidence: 3, brevity: 3 },
        improvement: "Add evidence.",
        followUp: "",
      },
    }));
    const trend = practiceTrend([...recent, ...earlier]);
    expect(trend?.count).toBe(5);
    expect(trend?.scores).toEqual({ clarity: 5, structure: 4, evidence: 4, brevity: 5 });
    expect(trend?.previousScores).toEqual({ clarity: 3, structure: 3, evidence: 3, brevity: 3 });
    expect(trend?.average).toBe(4.5);
    expect(trend?.previousAverage).toBe(3);
  });

  it("has no baseline when only one window exists", () => {
    const trend = practiceTrend([session("one")]);
    expect(trend?.count).toBe(1);
    expect(trend?.previousScores).toBeNull();
    expect(trend?.previousAverage).toBeNull();
    expect(practiceTrend([])).toBeNull();
  });
});

describe("sanitizeCustomQuestions", () => {
  it("trims, collapses whitespace and drops duplicates and built-ins", () => {
    expect(
      sanitizeCustomQuestions([
        "  Walk me through   a migration. ",
        "Walk me through a migration.",
        PRACTICE_QUESTIONS[0],
        "",
        42,
      ]),
    ).toEqual(["Walk me through a migration."]);
  });

  it("caps the count and each question", () => {
    const input = Array.from({ length: MAX_CUSTOM_QUESTIONS + 5 }, (_, index) => `Question ${index}`);
    const questions = sanitizeCustomQuestions(input);
    expect(questions).toHaveLength(MAX_CUSTOM_QUESTIONS);
    expect(sanitizeCustomQuestions(["x".repeat(500)])[0]).toHaveLength(MAX_PRACTICE_QUESTION_CHARS);
    expect(sanitizeCustomQuestions("not an array")).toEqual([]);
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

describe("isOverTarget", () => {
  it("is false until the answer reaches the two-minute target", () => {
    expect(PRACTICE_TARGET_MS).toBe(120_000);
    expect(isOverTarget(0)).toBe(false);
    expect(isOverTarget(PRACTICE_TARGET_MS - 1)).toBe(false);
    expect(isOverTarget(PRACTICE_TARGET_MS)).toBe(true);
    expect(isOverTarget(PRACTICE_TARGET_MS * 2)).toBe(true);
  });

  it("treats a negative time as zero", () => {
    expect(isOverTarget(-5_000)).toBe(false);
  });
});

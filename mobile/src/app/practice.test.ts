import { describe, expect, it } from "vitest";
import {
  buildPracticeSession,
  buildPracticeTranscript,
  newSessionId,
  scorePracticeAnswer,
  takeAfterScore,
} from "./practice";
import { buildAnswerMessages, buildScoreMessages } from "./prompts";
import { PRACTICE_MAX_MS, reachedPracticeLimit } from "../shared/practice";

describe("practice helpers", () => {
  it("joins final lines and the interim tail into one answer", () => {
    expect(buildPracticeTranscript(["I led a team.", " We shipped it. "], "It cut costs.")).toBe(
      "I led a team. We shipped it. It cut costs.",
    );
    expect(buildPracticeTranscript(["Same line."], "Same line.")).toBe("Same line.");
    expect(buildPracticeTranscript([], "   ")).toBe("");
  });

  it("builds a 16-character hex session id", () => {
    const id = newSessionId(0x123456789abc);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
  });

  it("creates a practice session with trimmed text and duration", () => {
    const now = Date.UTC(2026, 11, 26);
    const session = buildPracticeSession(
      " Tell me about yourself. ",
      " I build tools. ",
      {
        scores: { clarity: 4, structure: 3, evidence: 4, brevity: 5 },
        improvement: "Add one number.",
        followUp: "Which tool mattered most?",
      },
      61_000,
      now,
    );
    expect(session.question).toBe("Tell me about yourself.");
    expect(session.answer).toBe("I build tools.");
    expect(session.durationMs).toBe(61_000);
    expect(session.createdAt).toBe(now);
  });
});

describe("prompt builders", () => {
  it("puts the transcript, CV and background in the answer prompt", () => {
    const messages = buildAnswerMessages({
      transcript: "Tell me about a launch.",
      cv: "Shipped v2 in 2025.",
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]?.content).toContain("live interview coach");
    const user = messages[1]?.content ?? "";
    expect(user).toContain("Tell me about a launch.");
    expect(user).toContain("Shipped v2 in 2025.");
  });

  it("asks Groq for JSON scores for question and answer", () => {
    const messages = buildScoreMessages("Why this role?", "I like the mission.");
    expect(messages[0]?.content).toContain("Reply with JSON only");
    expect(messages[1]?.content).toContain("Why this role?");
    expect(messages[1]?.content).toContain("I like the mission.");
  });
});

describe("practice recording limit", () => {
  it("stops recording at 5 minutes", () => {
    expect(PRACTICE_MAX_MS).toBe(5 * 60 * 1_000);
    expect(reachedPracticeLimit(0)).toBe(false);
    expect(reachedPracticeLimit(PRACTICE_MAX_MS - 1)).toBe(false);
    expect(reachedPracticeLimit(PRACTICE_MAX_MS)).toBe(true);
    expect(reachedPracticeLimit(PRACTICE_MAX_MS + 1_000)).toBe(true);
    expect(reachedPracticeLimit(-1)).toBe(false);
  });
});

describe("practice retry scoring", () => {
  const take = {
    question: "Tell me about yourself.",
    transcript: "I build tools. I shipped version two.",
    durationMs: 42_000,
  };
  const feedback = {
    clarity: 4,
    structure: 4,
    evidence: 3,
    brevity: 5,
    improvement: "Add one number.",
    followUp: "Which tool mattered most?",
  };

  it("keeps the same transcript when scoring fails and resends it on retry", async () => {
    const failed = await scorePracticeAnswer({
      question: take.question,
      answer: take.transcript,
      groqKey: "gsk-test",
      entitled: true,
      fetchImpl: (() => Promise.resolve({ ok: false, status: 503 } as Response)) as unknown as typeof fetch,
    });
    expect(failed.ok).toBe(false);
    expect(takeAfterScore(failed, take)).toEqual(take);

    let sentBody = "";
    const retried = await scorePracticeAnswer({
      question: take.question,
      answer: take.transcript,
      groqKey: "gsk-test",
      entitled: true,
      fetchImpl: ((_url: unknown, init?: RequestInit) => {
        sentBody = String(init?.body ?? "");
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ choices: [{ message: { content: JSON.stringify(feedback) } }] }),
        } as Response);
      }) as unknown as typeof fetch,
    });
    expect(retried.ok).toBe(true);
    expect(takeAfterScore(retried, take)).toBeNull();
    expect(sentBody).toContain("I build tools. I shipped version two.");
    expect(sentBody).toContain("Tell me about yourself.");
  });
});

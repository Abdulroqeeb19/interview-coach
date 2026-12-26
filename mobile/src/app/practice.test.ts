import { describe, expect, it } from "vitest";
import { buildPracticeSession, buildPracticeTranscript, newSessionId } from "./practice";
import { buildAnswerMessages, buildScoreMessages } from "./prompts";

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
      profile: "Based in Lagos.",
      webResearch: false,
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]?.content).toContain("live interview coach");
    const user = messages[1]?.content ?? "";
    expect(user).toContain("Tell me about a launch.");
    expect(user).toContain("Shipped v2 in 2025.");
    expect(user).toContain("Based in Lagos.");
    expect(user).toContain("Web research: off");
  });

  it("says web research is on when the toggle is on", () => {
    const messages = buildAnswerMessages({
      transcript: "Q",
      cv: "",
      profile: "",
      webResearch: true,
    });
    expect(messages[1]?.content).toContain("Web research: on");
  });

  it("asks Groq for JSON scores for question and answer", () => {
    const messages = buildScoreMessages("Why this role?", "I like the mission.");
    expect(messages[0]?.content).toContain("Reply with JSON only");
    expect(messages[1]?.content).toContain("Why this role?");
    expect(messages[1]?.content).toContain("I like the mission.");
  });
});

import { describe, expect, it } from "vitest";
import { looksLikeQuestion, questionFromLines } from "./questions";

describe("looksLikeQuestion", () => {
  it("accepts a question mark", () => {
    expect(looksLikeQuestion("What is your notice period?")).toBe(true);
    expect(looksLikeQuestion("You led the migration?")).toBe(true);
  });

  it("accepts common interviewer openers without a question mark", () => {
    expect(looksLikeQuestion("Tell me about a time you led a team")).toBe(true);
    expect(looksLikeQuestion("Walk me through the migration")).toBe(true);
    expect(looksLikeQuestion("How would you handle a disagreement")).toBe(true);
    expect(looksLikeQuestion("Can you describe your last role")).toBe(true);
  });

  it("ignores statements and empty text", () => {
    expect(looksLikeQuestion("I worked on the payments team.")).toBe(false);
    expect(looksLikeQuestion("We shipped it last quarter.")).toBe(false);
    expect(looksLikeQuestion("")).toBe(false);
    expect(looksLikeQuestion("   ")).toBe(false);
  });
});

describe("questionFromLines", () => {
  it("joins a question split over two lines", () => {
    expect(questionFromLines(["Tell me about a time", "you led a team."])).toBe(
      "Tell me about a time you led a team.",
    );
  });

  it("starts at the most recent question-like line", () => {
    expect(
      questionFromLines([
        "How are you today?",
        "I am fine.",
        "Tell me about the migration",
        "We moved to Postgres.",
      ]),
    ).toBe("Tell me about the migration We moved to Postgres.");
  });

  it("returns the last line when no line looks like a question", () => {
    expect(questionFromLines(["We shipped it.", "It was fast."])).toBe("It was fast.");
  });

  it("uses only the last six lines and ignores blank lines", () => {
    const lines = [
      "Old question?",
      " one ",
      "Tell me about the migration",
      "two",
      "",
      "three",
      "   ",
      "four",
      "five",
      "six",
    ];
    expect(questionFromLines(lines)).toBe(
      "Tell me about the migration two three four five six",
    );
  });

  it("returns an empty string when there are no lines", () => {
    expect(questionFromLines([])).toBe("");
    expect(questionFromLines(["  ", ""])).toBe("");
  });
});

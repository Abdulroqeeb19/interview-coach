import { describe, expect, it } from "vitest";
import { looksLikeQuestion } from "./questions";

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

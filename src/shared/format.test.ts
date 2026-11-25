import { describe, expect, it } from "vitest";
import { cleanAnswerText } from "./format";

describe("cleanAnswerText", () => {
  it("strips browser-search citation markers", () => {
    const raw =
      "- I built checkout retries at scale【1†L13-L18】.\n- We cut failures 40% [2].\n- I like the team's work.";
    expect(cleanAnswerText(raw)).toBe(
      "- I built checkout retries at scale.\n- We cut failures 40%.\n- I like the team's work.",
    );
  });

  it("leaves plain bullets and ordinary brackets alone", () => {
    expect(cleanAnswerText("- I shipped the v2 API [beta].")).toBe("- I shipped the v2 API [beta].");
  });
});

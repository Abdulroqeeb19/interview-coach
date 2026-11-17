import { describe, expect, it } from "vitest";
import { cleanCvText, MAX_CV_CHARS } from "./cv";

describe("cleanCvText", () => {
  it("normalizes line endings, tabs and runs of blank lines", () => {
    expect(cleanCvText("  Jane Doe\r\n\r\n\r\nEngineer\t\t2020  \r\n  ")).toBe(
      "Jane Doe\n\nEngineer 2020",
    );
  });

  it("drops control characters that break the prompt", () => {
    expect(cleanCvText("Role\u0000 \u001fName")).toBe("Role Name");
  });

  it("keeps text longer than the cap so the caller can report truncation", () => {
    expect(cleanCvText("x".repeat(MAX_CV_CHARS + 10))).toHaveLength(MAX_CV_CHARS + 10);
  });
});

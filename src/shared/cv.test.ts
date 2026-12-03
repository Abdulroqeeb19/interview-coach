import { describe, expect, it } from "vitest";
import { cleanCvText, MAX_CV_CHARS, MIN_PDF_TEXT_CHARS, needsOcr } from "./cv";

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

describe("needsOcr", () => {
  it("flags a PDF whose text layer is empty or tiny", () => {
    expect(needsOcr("  \n ")).toBe(true);
    expect(needsOcr("x".repeat(MIN_PDF_TEXT_CHARS - 1))).toBe(true);
    expect(needsOcr("\n".repeat(5) + "Jane Doe\nEngineer\n" + "x".repeat(MIN_PDF_TEXT_CHARS))).toBe(
      false,
    );
  });
});

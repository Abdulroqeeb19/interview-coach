/** The CV budget keeps the answer prompt fast while leaving room for the background. */
export const MAX_CV_CHARS = 6_000;

/** Normalizes extracted PDF/DOCX text so line breaks stay readable but whitespace is bounded. */
export function cleanCvText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

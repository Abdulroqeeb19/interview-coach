/** The CV budget keeps the answer prompt fast while leaving room for the background. */
export const MAX_CV_CHARS = 6_000;

/** Extracted text shorter than this usually means an image-only PDF. */
export const MIN_PDF_TEXT_CHARS = 40;

/** True when a PDF's text layer is too small to be a real CV; OCR may recover it. */
export function needsOcr(text: string): boolean {
  return text.trim().length < MIN_PDF_TEXT_CHARS;
}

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

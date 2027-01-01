const QUESTION_START =
  /^(what|how|why|when|where|who|whom|whose|which|can|could|would|will|do|does|did|have|has|had|are|is|was|were|tell|walk|describe|explain|give|share|talk)\b/i;

/**
 * True when a final transcript segment reads like an interviewer question. Used to decide
 * when an answer is worth generating; the manual "Answer now" hotkey covers false negatives.
 */
export function looksLikeQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.endsWith("?")) return true;
  return QUESTION_START.test(trimmed);
}

/**
 * Rebuilds the question from recent transcript lines. A question split over two
 * lines is joined back together, starting at the most recent question-like line.
 */
export function questionFromLines(lines: readonly string[]): string {
  const tail = lines.map((line) => line.trim()).filter(Boolean).slice(-6);
  if (tail.length === 0) return "";
  let start = tail.length - 1;
  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const line = tail[i];
    if (line && looksLikeQuestion(line)) {
      start = i;
      break;
    }
  }
  return tail.slice(start).join(" ");
}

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

import type { PracticeFeedback, PracticeScores, PracticeSession } from "./types";

/** Common interview questions for rehearsal, including AI, virtual-assistant and remote roles. */
export const PRACTICE_QUESTIONS = [
  "Tell me about yourself.",
  "Why do you want this role?",
  "Walk me through a project you are proud of.",
  "Tell me about a time you disagreed with a teammate.",
  "Describe a failure and what you learned from it.",
  "How do you prioritize competing deadlines?",
  "Tell me about a time you influenced a decision.",
  "What is your biggest weakness?",
  "How do you handle ambiguous requirements?",
  "Why are you leaving your current role?",
  "How do you keep an AI assistant accurate when it does not know the answer?",
  "Walk me through how you would manage a founder's inbox and calendar.",
  "How would you test a chatbot's answers before launch?",
  "Describe how you would automate a repetitive weekly report.",
  "How do you protect client data while working remotely?",
  "Tell me about a time an automation failed during a live task.",
] as const;

/** Newest sessions are kept; older ones are dropped. */
export const PRACTICE_HISTORY_LIMIT = 50;
/** Suggested answer length: two minutes, like a short interview answer. */
export const PRACTICE_TARGET_MS = 2 * 60 * 1_000;

/** True once a spoken answer has run past the suggested length. */
export function isOverTarget(elapsedMs: number, targetMs = PRACTICE_TARGET_MS): boolean {
  return Math.max(0, elapsedMs) >= targetMs;
}
export const MAX_PRACTICE_ANSWER_CHARS = 4_000;
export const MAX_FOLLOW_UP_CHARS = 200;
export const MAX_PRACTICE_DURATION_MS = 60 * 60 * 1_000;
export const PRACTICE_TREND_WINDOW = 5;
export const MAX_CUSTOM_QUESTIONS = 20;
export const MAX_PRACTICE_QUESTION_CHARS = 200;

const BUILT_IN_QUESTIONS = new Set<string>(PRACTICE_QUESTIONS);

/** Keeps user-added questions short, unique, and clear of the built-in list. */
export function sanitizeCustomQuestions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const entry of input) {
    if (typeof entry !== "string") continue;
    const question = entry.trim().replace(/\s+/g, " ").slice(0, MAX_PRACTICE_QUESTION_CHARS);
    if (!question || out.includes(question) || BUILT_IN_QUESTIONS.has(question)) continue;
    out.push(question);
    if (out.length >= MAX_CUSTOM_QUESTIONS) break;
  }
  return out;
}

const SCORE_KEYS = ["clarity", "structure", "evidence", "brevity"] as const;

function score(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= 1 && rounded <= 5 ? rounded : null;
}

/**
 * Reads the JSON the scoring prompt asks for. Anything unexpected returns null
 * so the caller can show an honest error instead of invented scores.
 */
export function parsePracticeFeedback(raw: string): PracticeFeedback | null {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const input = parsed as Record<string, unknown>;

  const scores = {} as Record<(typeof SCORE_KEYS)[number], number>;
  for (const key of SCORE_KEYS) {
    const value = score(input[key]);
    if (value === null) return null;
    scores[key] = value;
  }

  const improvement =
    typeof input.improvement === "string" ? input.improvement.trim().slice(0, 300) : "";
  if (!improvement) return null;

  const followUp =
    typeof input.followUp === "string"
      ? input.followUp.trim().replace(/\s+/g, " ").slice(0, MAX_FOLLOW_UP_CHARS)
      : "";

  return { scores, improvement, followUp };
}

export function averageScore(feedback: PracticeFeedback): number {
  const values = SCORE_KEYS.map((key) => feedback.scores[key]);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function durationMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(MAX_PRACTICE_DURATION_MS, Math.max(0, Math.round(value)));
}

export type PracticeTrend = {
  /** Sessions included in the current window. */
  count: number;
  /** Average score per axis across the current window. */
  scores: PracticeScores;
  /** Average score per axis across the previous window, or null without one. */
  previousScores: PracticeScores | null;
  /** Mean of the four axis averages. */
  average: number;
  /** Mean of the previous window, or null when there is not one yet. */
  previousAverage: number | null;
};

/** Averages the newest sessions and the window before them so progress has a baseline. */
export function practiceTrend(
  sessions: PracticeSession[],
  window = PRACTICE_TREND_WINDOW,
): PracticeTrend | null {
  if (!sessions.length) return null;
  const size = Math.max(1, Math.floor(window));
  const current = sessions.slice(0, size);
  const previous = sessions.slice(size, size * 2);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const axis = (list: PracticeSession[], key: keyof PracticeScores) =>
    mean(list.map((session) => session.feedback.scores[key]));
  const scores: PracticeScores = {
    clarity: axis(current, "clarity"),
    structure: axis(current, "structure"),
    evidence: axis(current, "evidence"),
    brevity: axis(current, "brevity"),
  };
  const previousScores: PracticeScores | null = previous.length
    ? {
        clarity: axis(previous, "clarity"),
        structure: axis(previous, "structure"),
        evidence: axis(previous, "evidence"),
        brevity: axis(previous, "brevity"),
      }
    : null;
  return {
    count: current.length,
    scores,
    previousScores,
    average: mean(Object.values(scores)),
    previousAverage: previousScores ? mean(Object.values(previousScores)) : null,
  };
}

function sanitizeSession(input: unknown): PracticeSession | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.question !== "string" || !raw.question.trim()) return null;
  if (typeof raw.answer !== "string" || !raw.answer.trim()) return null;
  if (typeof raw.createdAt !== "number" || !Number.isFinite(raw.createdAt)) return null;
  const feedback =
    raw.feedback && typeof raw.feedback === "object"
      ? (raw.feedback as Record<string, unknown>)
      : null;
  const scores =
    feedback && feedback.scores && typeof feedback.scores === "object"
      ? (feedback.scores as Record<string, unknown>)
      : null;
  const parsed =
    scores && feedback
      ? parsePracticeFeedback(
          JSON.stringify({
            clarity: scores.clarity,
            structure: scores.structure,
            evidence: scores.evidence,
            brevity: scores.brevity,
            improvement: feedback.improvement,
            followUp: feedback.followUp,
          }),
        )
      : null;
  if (!parsed) return null;
  return {
    id: raw.id.slice(0, 64),
    question: raw.question.trim().slice(0, 500),
    answer: raw.answer.trim().slice(0, MAX_PRACTICE_ANSWER_CHARS),
    feedback: parsed,
    durationMs: durationMs(raw.durationMs),
    createdAt: raw.createdAt,
  };
}

/** Validates and caps a history array read from disk or written by a caller. */
export function sanitizePracticeHistory(input: unknown): PracticeSession[] {
  if (!Array.isArray(input)) return [];
  const out: PracticeSession[] = [];
  for (const entry of input) {
    const session = sanitizeSession(entry);
    if (session) out.push(session);
    if (out.length >= PRACTICE_HISTORY_LIMIT) break;
  }
  return out;
}

/** Pulls the transcript out of a Deepgram pre-recorded response. */
export function readTranscript(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const results = (raw as { results?: unknown }).results;
  if (!results || typeof results !== "object") return "";
  const channels = (results as { channels?: unknown }).channels;
  if (!Array.isArray(channels)) return "";
  const alternatives = (channels[0] as { alternatives?: unknown } | undefined)?.alternatives;
  if (!Array.isArray(alternatives)) return "";
  const transcript = (alternatives[0] as { transcript?: unknown } | undefined)?.transcript;
  return typeof transcript === "string" ? transcript.trim().slice(0, MAX_PRACTICE_ANSWER_CHARS) : "";
}

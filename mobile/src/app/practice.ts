import {
  MAX_PRACTICE_ANSWER_CHARS,
  MAX_PRACTICE_QUESTION_CHARS,
  parsePracticeFeedback,
} from "../shared/practice";
import type { ErrorInfo, PracticeFeedback, PracticeSession } from "../shared/types";
import { buildScoreMessages, GROQ_MODEL, GROQ_URL } from "./prompts";

const SCORE_MS = 30_000;

export type PracticeTake = {
  question: string;
  transcript: string;
  durationMs: number;
};

/**
 * Keeps the spoken take when scoring fails, so a retry sends the same transcript
 * again without recording. A successful score clears it.
 */
export function takeAfterScore(result: ScoreResult, take: PracticeTake): PracticeTake | null {
  return result.ok ? null : take;
}

export type ScoreResult =
  | { ok: true; feedback: PracticeFeedback }
  | { ok: false; error: ErrorInfo };

export type ScorePracticeInput = {
  question: string;
  answer: string;
  groqKey: string;
  entitled: boolean;
  fetchImpl?: typeof fetch;
};

/** Joins the Deepgram lines captured on the phone into one practice answer. */
export function buildPracticeTranscript(finals: readonly string[], interim = ""): string {
  const lines = finals.map((line) => line.trim()).filter(Boolean);
  const tail = interim.trim();
  if (tail && lines[lines.length - 1] !== tail) lines.push(tail);
  return lines.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_PRACTICE_ANSWER_CHARS);
}

/** Local-only session id: 16 hex characters, like the desktop id length. */
export function newSessionId(now = Date.now()): string {
  const random = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  return `${now.toString(16)}${random}`.slice(-16);
}

export function buildPracticeSession(
  question: string,
  answer: string,
  feedback: PracticeFeedback,
  durationMs: number,
  now = Date.now(),
): PracticeSession {
  return {
    id: newSessionId(now),
    question: question.trim().slice(0, MAX_PRACTICE_QUESTION_CHARS + 300),
    answer: answer.trim().slice(0, MAX_PRACTICE_ANSWER_CHARS),
    feedback,
    durationMs: Math.max(0, Math.round(durationMs)),
    createdAt: now,
  };
}

function errorForGroq(code: number): ErrorInfo {
  if (code === 401 || code === 403) {
    return {
      code: "groq-key",
      message: "Groq rejected the saved key.",
      hint: "Paste a valid Groq key in Settings, then record the answer again.",
    };
  }
  if (code === 429) {
    return {
      code: "groq-rate",
      message: "Groq is rate limiting this key.",
      hint: "Wait a few seconds, then record the answer again.",
    };
  }
  if (code === 400) {
    return {
      code: "groq-request",
      message: "Groq refused the scoring request.",
      hint: "Check that the Groq key can use the answer model, then try again.",
    };
  }
  return {
    code: "groq-http",
    message: `Groq is unavailable (${code}).`,
    hint: "Try again in a moment.",
  };
}

/**
 * Sends one transcribed answer to Groq for the same 4 scores, one improvement and one
 * follow-up question as the desktop practice mode. The transcript came from the live
 * Deepgram stream on the phone, so no audio is uploaded again.
 */
export async function scorePracticeAnswer(input: ScorePracticeInput): Promise<ScoreResult> {
  const question = input.question.trim();
  const answer = input.answer.trim();
  if (!question) {
    return {
      ok: false,
      error: {
        code: "practice-question",
        message: "Pick a practice question first.",
        hint: "Choose a question from the list, then record.",
      },
    };
  }
  if (!input.entitled) {
    return {
      ok: false,
      error: {
        code: "license-required",
        message: "The trial has ended.",
        hint: "Enter a license key in the License tab to practice.",
      },
    };
  }
  if (!answer) {
    return {
      ok: false,
      error: {
        code: "practice-no-speech",
        message: "No speech was found in the recording.",
        hint: "Check the microphone, then record the answer again.",
      },
    };
  }
  if (!input.groqKey) {
    return {
      ok: false,
      error: {
        code: "no-groq-key",
        message: "No Groq key is saved.",
        hint: "Add a Groq key in Settings to score practice answers.",
      },
    };
  }

  const doFetch = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SCORE_MS);

  try {
    const response = await doFetch(GROQ_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${input.groqKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        stream: false,
        temperature: 0.2,
        max_tokens: 400,
        reasoning_effort: "low",
        messages: buildScoreMessages(question, answer),
      }),
    });
    if (!response.ok) return { ok: false, error: errorForGroq(response.status) };
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    const feedback = typeof content === "string" ? parsePracticeFeedback(content) : null;
    if (!feedback) {
      return {
        ok: false,
        error: {
          code: "practice-format",
          message: "Groq returned feedback the app could not read.",
          hint: "Record the answer again to get fresh feedback.",
        },
      };
    }
    return { ok: true, feedback };
  } catch {
    if (timedOut) {
      return {
        ok: false,
        error: {
          code: "practice-timeout",
          message: "Groq took too long to score the answer.",
          hint: "Check your internet connection, then record the answer again.",
        },
      };
    }
    return {
      ok: false,
      error: {
        code: "practice-network",
        message: "Could not reach Groq.",
        hint: "Check your internet connection, then record the answer again.",
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

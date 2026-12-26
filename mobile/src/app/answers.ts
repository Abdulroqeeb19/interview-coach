import { answerLines, cleanAnswerText, extractSourceHosts } from "../shared/format";
import type { ErrorInfo } from "../shared/types";
import {
  buildAnswerMessages,
  GROQ_MODEL,
  GROQ_URL,
  MAX_TRANSCRIPT_CHARS,
  SAMPLE_QUESTION,
} from "./prompts";

const FIRST_TOKEN_MS = 10_000;
const TOTAL_MS = 30_000;
const RESEARCH_FIRST_TOKEN_MS = 20_000;
const RESEARCH_TOTAL_MS = 45_000;

export type AnswerResult =
  | { ok: true; question: string; text: string; bullets: string[]; sources: string[] }
  | { ok: false; question: string; error: ErrorInfo };

export type GenerateAnswerInput = {
  question: string;
  /** Recent transcript lines that give the question its context. */
  context: string;
  cv: string;
  profile: string;
  groqKey: string;
  webResearch: boolean;
  entitled: boolean;
  fetchImpl?: typeof fetch;
};

function errorForStatus(code: number): ErrorInfo {
  if (code === 401 || code === 403) {
    return {
      code: "groq-key",
      message: "Groq rejected the saved key.",
      hint: "Paste a valid Groq key in Settings, then press Answer now again.",
    };
  }
  if (code === 429) {
    return {
      code: "groq-rate",
      message: "Groq is rate limiting this key.",
      hint: "Wait a few seconds, then press Answer now again.",
    };
  }
  if (code === 400) {
    return {
      code: "groq-request",
      message: "Groq refused the request.",
      hint: "Check that the Groq key can use the answer model, then try again.",
    };
  }
  return {
    code: "groq-http",
    message: `Groq is unavailable (${code}).`,
    hint: "Try again in a moment; the transcript keeps listening.",
  };
}

/**
 * Asks Groq for three grounded bullets for one interview question. Uses the same
 * prompt, model and error messages as the desktop app. This build waits for the full
 * reply instead of streaming it word by word.
 */
export async function generateAnswer(input: GenerateAnswerInput): Promise<AnswerResult> {
  const asked = input.question.trim().slice(0, 500);
  if (!asked) {
    return {
      ok: false,
      question: "",
      error: {
        code: "no-question",
        message: "Nothing to answer yet.",
        hint: "Start listening and wait for the interviewer to ask something.",
      },
    };
  }
  if (!input.entitled) {
    return {
      ok: false,
      question: asked,
      error: {
        code: "license-required",
        message: "The trial has ended.",
        hint: "Open License and enter a license key to get answer bullets.",
      },
    };
  }
  if (!input.groqKey) {
    return {
      ok: false,
      question: asked,
      error: {
        code: "no-groq-key",
        message: "No Groq key is saved.",
        hint: "Open Settings and paste your Groq API key to get answer bullets.",
      },
    };
  }

  const base = input.context.trim();
  const transcript = (base.includes(asked) ? base : `${base} ${asked}`.trim()).slice(
    -MAX_TRANSCRIPT_CHARS,
  );
  const messages = buildAnswerMessages({
    transcript,
    cv: input.cv,
    profile: input.profile,
    webResearch: input.webResearch,
  });
  const research = input.webResearch;
  const doFetch = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const firstTimer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    research ? RESEARCH_FIRST_TOKEN_MS : FIRST_TOKEN_MS,
  );
  const totalTimer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    research ? RESEARCH_TOTAL_MS : TOTAL_MS,
  );

  try {
    const request = (search: boolean) =>
      doFetch(GROQ_URL, {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${input.groqKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GROQ_MODEL,
          stream: false,
          temperature: 0.4,
          max_tokens: 400,
          reasoning_effort: "low",
          messages,
          ...(search ? { tools: [{ type: "browser_search" }] } : {}),
        }),
      });

    let response = await request(research);
    if (research && response.status === 400) {
      response = await request(false);
    }
    if (!response.ok) {
      return { ok: false, question: asked, error: errorForStatus(response.status) };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      error?: { message?: unknown };
    };
    const content = data.choices?.[0]?.message?.content;
    const text = typeof content === "string" ? cleanAnswerText(content) : "";
    if (!text) {
      return {
        ok: false,
        question: asked,
        error: {
          code: "groq-empty",
          message: "Groq returned an empty answer.",
          hint: "Press Answer now to try again.",
        },
      };
    }
    const sources = extractSourceHosts(JSON.stringify(data));
    const bullets = answerLines(text).slice(0, 3);
    return { ok: true, question: asked, text, bullets, sources };
  } catch {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    if (timedOut) {
      return {
        ok: false,
        question: asked,
        error: {
          code: "groq-timeout",
          message: "Groq took too long to answer.",
          hint: "Press Answer now to retry; listening was not interrupted.",
        },
      };
    }
    return {
      ok: false,
      question: asked,
      error: {
        code: "groq-network",
        message: "Could not reach Groq.",
        hint: "Check your internet connection, then press Answer now again.",
      },
    };
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
  }
}

/** Text-only rehearsal: same grounded prompt with the built-in sample question. */
export function generatePreview(input: Omit<GenerateAnswerInput, "question" | "context">): Promise<AnswerResult> {
  return generateAnswer({ ...input, question: SAMPLE_QUESTION, context: SAMPLE_QUESTION });
}

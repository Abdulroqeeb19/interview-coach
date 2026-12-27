export type ErrorInfo = {
  code: string;
  message: string;
  hint: string;
};

export type PracticeScores = {
  clarity: number;
  structure: number;
  evidence: number;
  brevity: number;
};

export type PracticeFeedback = {
  scores: PracticeScores;
  improvement: string;
  /** One follow-up question for the answer; empty for sessions scored before this existed. */
  followUp: string;
};

export type PracticeSession = {
  id: string;
  question: string;
  answer: string;
  feedback: PracticeFeedback;
  /** Recording length; 0 for sessions saved before durations were tracked. */
  durationMs: number;
  createdAt: number;
};
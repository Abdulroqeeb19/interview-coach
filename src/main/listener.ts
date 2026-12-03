import type { BrowserWindow } from "electron";
import { openDeepgram, type DeepgramSession } from "./deepgram";
import { keyFor } from "./store";
import { generateAnswer, resetAnswer } from "./answers";
import { isEntitled } from "./license";
import { afterDrop, gapLimit, isReconnectable, pushGap } from "../shared/reconnect";
import { looksLikeQuestion } from "../shared/questions";
import type { AnswerStatus, AudioTestResult, ErrorInfo, ListenerStatus } from "../shared/types";

const START_TIMEOUT_MS = 15_000;
const TEST_START_TIMEOUT_MS = 10_000;
const TEST_CAPTURE_MS = 2_500;
const MAX_FINALS = 6;
const ANSWER_DEBOUNCE_MS = 900;

type TestRun = {
  sumSquares: number;
  samples: number;
  startTimer?: NodeJS.Timeout;
  measureTimer?: NodeJS.Timeout;
  finish: (result: AudioTestResult) => void;
};

const idle = (): ListenerStatus => ({
  state: "idle",
  startedAt: null,
  error: null,
  finals: [],
  interim: "",
  reconnecting: false,
});

let status = idle();
let session: DeepgramSession | null = null;
let sessionKey = "";
let startTimer: NodeJS.Timeout | undefined;
let reconnectTimer: NodeJS.Timeout | undefined;
let reconnectAttempts = 0;
let lastSampleRate = 0;
let sessionOpen = false;
/** When the current socket opened; the retry budget measures how long it stayed up. */
let openedAt = 0;
let gapAudio: Buffer[] = [];
let answerTimer: NodeJS.Timeout | undefined;
let pendingQuestion = "";
let answerReady = false;
let test: TestRun | null = null;
let host: BrowserWindow | null = null;
let publish: (next: ListenerStatus) => void = () => {};

export function setListenerPublisher(fn: (next: ListenerStatus) => void): void {
  publish = fn;
}

export function listenerStatus(): ListenerStatus {
  return status;
}

function push(next: ListenerStatus): ListenerStatus {
  status = next;
  publish(status);
  return status;
}

function sendToHost(channel: string): void {
  if (host && !host.isDestroyed()) host.webContents.send(channel);
}

function clearAnswerTimer(): void {
  clearTimeout(answerTimer);
  answerTimer = undefined;
}

function resetReconnect(): void {
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  reconnectAttempts = 0;
  lastSampleRate = 0;
  sessionOpen = false;
  openedAt = 0;
  gapAudio = [];
}

function fatal(error: ErrorInfo): ListenerStatus {
  if (status.state !== "starting" && status.state !== "listening") return status;
  clearTimeout(startTimer);
  clearAnswerTimer();
  pendingQuestion = "";
  resetReconnect();
  resetAnswer();
  if (session) {
    session.close();
    session = null;
  }
  sessionKey = "";
  sendToHost("capture:stop");
  return push({ ...status, state: "error", startedAt: null, error, reconnecting: false });
}

/** Keeps the audio capture alive and reopens only the Deepgram socket. */
function sessionLost(error: ErrorInfo): void {
  session = null;
  sessionOpen = false;
  const openMs = openedAt ? Date.now() - openedAt : 0;
  openedAt = 0;
  clearAnswerTimer();
  pendingQuestion = "";
  if (status.state !== "starting" && status.state !== "listening") return;

  // A sustained session refills the budget; a socket that only opens and
  // closes spends it, then the listener stops with this error.
  const outcome = afterDrop({
    attempts: reconnectAttempts,
    reconnectable: isReconnectable(error.code),
    sampleRate: lastSampleRate,
    openMs,
  });
  reconnectAttempts = outcome.attempts;
  if (outcome.delayMs === null) {
    fatal(error);
    return;
  }

  clearTimeout(reconnectTimer);
  push({ ...status, reconnecting: true, error: null });
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    if (status.state !== "starting" && status.state !== "listening") return;
    openSession(lastSampleRate);
  }, outcome.delayMs);
}

function openSession(sampleRate: number): void {
  if (session || !sessionKey) return;
  openedAt = 0;
  session = openDeepgram(sessionKey, sampleRate, {
    onOpen: () => {
      if (status.state !== "starting" && status.state !== "listening") return;
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      sessionOpen = true;
      openedAt = Date.now();
      // Flush in order so speech from the reconnect gap is transcribed after reconnect.
      const queued = gapAudio;
      gapAudio = [];
      for (const chunk of queued) session?.send(chunk);
      push({
        ...status,
        state: "listening",
        startedAt: status.startedAt ?? Date.now(),
        error: null,
        reconnecting: false,
      });
    },
    onTranscript: (text, final) => {
      if (final) {
        push({ ...status, finals: [...status.finals, text].slice(-MAX_FINALS), interim: "" });
        scheduleAnswer(text);
      } else {
        push({ ...status, interim: text });
      }
    },
    onUtteranceEnd: () => {
      if (!status.interim) return;
      const text = status.interim;
      push({ ...status, finals: [...status.finals, text].slice(-MAX_FINALS), interim: "" });
      scheduleAnswer(text);
    },
    onError: (error) => sessionLost(error),
    onClose: () =>
      sessionLost({
        code: "deepgram-closed",
        message: "Deepgram closed the connection.",
        hint: "Start listening again to continue.",
      }),
  });
}

function scheduleAnswer(text: string): void {
  if (!answerReady || status.reconnecting) return;
  const isQuestion = looksLikeQuestion(text);
  if (!isQuestion && !pendingQuestion) return;

  // Deepgram often splits one question across finals ("What did you do to keep" +
  // "the launch on schedule?"); join them so the displayed question reads whole.
  pendingQuestion = pendingQuestion ? `${pendingQuestion} ${text}` : text;
  clearAnswerTimer();
  answerTimer = setTimeout(() => {
    answerTimer = undefined;
    if (status.state !== "listening" || status.reconnecting) return;
    const question = pendingQuestion;
    pendingQuestion = "";
    void generateAnswer(question, status.finals.join(" "));
  }, ANSWER_DEBOUNCE_MS);
}

/** Manual path for when question detection misses: uses the latest transcript. */
export function answerNow(): Promise<AnswerStatus> {
  clearAnswerTimer();
  pendingQuestion = "";
  const question = status.interim || status.finals.at(-1) || "";
  return generateAnswer(question, status.finals.join(" "));
}

export async function refreshAnswerAvailability(): Promise<void> {
  answerReady = (await keyFor("groq")).length > 0;
}

export async function startListening(hostWindow: BrowserWindow | null): Promise<ListenerStatus> {
  if (status.state === "starting" || status.state === "listening") return status;
  if (test) return status;
  if (!isEntitled()) {
    return push({
      ...idle(),
      state: "error",
      error: {
        code: "license-required",
        message: "The trial has ended.",
        hint: "Open Settings and enter a license key to keep listening.",
      },
    });
  }

  host = hostWindow;
  resetReconnect();
  clearAnswerTimer();
  pendingQuestion = "";
  resetAnswer();
  push({ ...idle(), state: "starting" });

  const key = await keyFor("deepgram");
  if (!key) {
    return fatal({
      code: "no-key",
      message: "No Deepgram key is saved.",
      hint: "Open Settings and paste your Deepgram API key.",
    });
  }
  if (listenerStatus().state !== "starting") return listenerStatus();
  if (!host) {
    return fatal({
      code: "overlay-unavailable",
      message: "The overlay did not load, so audio capture could not start.",
      hint: "Show the overlay from the tray, then start again.",
    });
  }

  sessionKey = key;
  await refreshAnswerAvailability();
  startTimer = setTimeout(() => {
    fatal({
      code: "capture-timeout",
      message: "System audio did not start in time.",
      hint: "Try again, or use Test system audio in Settings to check the capture path.",
    });
  }, START_TIMEOUT_MS);
  host.webContents.send("capture:start");
  return status;
}

export async function stopListening(): Promise<ListenerStatus> {
  clearTimeout(startTimer);
  clearAnswerTimer();
  pendingQuestion = "";
  resetReconnect();
  resetAnswer();
  if (test) test.finish({ ok: false, levelDb: -100, message: "Test cancelled." });
  if (session) {
    session.close();
    session = null;
  }
  sessionKey = "";
  sendToHost("capture:stop");
  return push({ ...status, state: "idle", startedAt: null, error: null, interim: "", reconnecting: false });
}

export function clearTranscript(): void {
  clearAnswerTimer();
  pendingQuestion = "";
  resetAnswer();
  push({ ...status, finals: [], interim: "" });
}

export function captureStarted(sampleRate: number): void {
  if (session || !sessionKey) return;
  if (status.state !== "starting" && !status.reconnecting) return;
  lastSampleRate = sampleRate;
  clearTimeout(startTimer);
  openSession(sampleRate);
}

export function captureFailed(error: ErrorInfo): void {
  if (test) {
    test.finish({ ok: false, levelDb: -100, message: `${error.message} ${error.hint}` });
    return;
  }
  fatal(error);
}

export function captureEnded(): void {
  if (test) {
    test.finish({ ok: false, levelDb: -100, message: "System audio capture ended." });
    return;
  }
  fatal({
    code: "capture-ended",
    message: "System audio capture ended.",
    hint: "Start listening again and keep the call playing through your speakers.",
  });
}

export function audioChunk(chunk: Buffer): void {
  if (test) {
    for (let i = 0; i + 1 < chunk.length; i += 2) {
      const sample = chunk.readInt16LE(i) / 32768;
      test.sumSquares += sample * sample;
      test.samples += 1;
    }
    return;
  }
  if (session && sessionOpen) {
    session.send(chunk);
    return;
  }
  if (status.state === "starting" || status.state === "listening") {
    pushGap(gapAudio, chunk, gapLimit(lastSampleRate || 48_000));
  }
}

/** Test hook: simulates a network drop on the live socket. */
export function dropForTest(): boolean {
  if (!session) return false;
  session.drop();
  return true;
}

export async function testCapture(hostWindow: BrowserWindow | null): Promise<AudioTestResult> {
  if (status.state === "starting" || status.state === "listening") {
    return { ok: false, levelDb: -100, message: "Stop listening before testing system audio." };
  }
  if (test) return { ok: false, levelDb: -100, message: "A test is already running." };
  if (!hostWindow) {
    return { ok: false, levelDb: -100, message: "The overlay is not ready. Show it, then try again." };
  }

  host = hostWindow;
  return new Promise<AudioTestResult>((resolve) => {
    const run: TestRun = { sumSquares: 0, samples: 0, finish: () => {} };
    const finish = (result: AudioTestResult) => {
      if (test !== run) return;
      clearTimeout(run.startTimer);
      clearTimeout(run.measureTimer);
      test = null;
      sendToHost("capture:stop");
      resolve(result);
    };
    run.finish = finish;
    run.startTimer = setTimeout(() => {
      finish({
        ok: false,
        levelDb: -100,
        message: "Timed out waiting for system audio. Try again.",
      });
    }, TEST_START_TIMEOUT_MS);
    test = run;
    hostWindow.webContents.send("capture:test");
  });
}

export function testStarted(): void {
  if (!test) return;
  clearTimeout(test.startTimer);
  test.measureTimer = setTimeout(() => {
    if (!test) return;
    const { sumSquares, samples } = test;
    const rms = samples ? Math.sqrt(sumSquares / samples) : 0;
    const levelDb = samples ? Math.max(-100, 20 * Math.log10(rms)) : -100;
    const ok = levelDb > -55;
    test.finish({
      ok,
      levelDb,
      message: ok
        ? `Heard system audio (${levelDb.toFixed(0)} dBFS).`
        : "No system audio detected. Play a video or music, then test again.",
    });
  }, TEST_CAPTURE_MS);
}

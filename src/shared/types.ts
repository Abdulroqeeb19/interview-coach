import type { HotkeyAction } from "./hotkeys";
import type { LicenseStatus } from "./license";
import type { SyncStatus } from "./sync";

export type KeyName = "deepgram" | "groq";

export type OverlaySettings = {
  opacity: number;
  fontSize: number;
  width: number;
  height: number;
};

export type PublicSettings = {
  hasDeepgramKey: boolean;
  hasGroqKey: boolean;
  clickThrough: boolean;
  openAtLogin: boolean;
  webResearch: boolean;
  customQuestions: string[];
  profile: string;
  cv: string;
  overlayOpacity: number;
  overlayFontSize: number;
  overlayWidth: number;
  overlayHeight: number;
};

export type CvImport = {
  name: string;
  text: string;
  truncated: boolean;
};

export type HotkeyStatus = {
  action: HotkeyAction;
  accelerator: string;
  label: string;
  ok: boolean;
};

export type HotkeysPatch = Partial<Record<HotkeyAction, string | null>>;

export type SettingsPatch = {
  deepgramKey?: string | null;
  groqKey?: string | null;
  clickThrough?: boolean;
  openAtLogin?: boolean;
  webResearch?: boolean;
  customQuestions?: string[];
  hotkeys?: HotkeysPatch;
  profile?: string;
  cv?: string;
  overlayOpacity?: number;
  overlayFontSize?: number;
  overlayWidth?: number;
  overlayHeight?: number;
};

export type ErrorInfo = {
  code: string;
  message: string;
  hint: string;
};

export type ListenerState = "idle" | "starting" | "listening" | "error";

export type ListenerStatus = {
  state: ListenerState;
  startedAt: number | null;
  error: ErrorInfo | null;
  finals: string[];
  interim: string;
  reconnecting: boolean;
};

export type AnswerState = "idle" | "thinking" | "streaming" | "ready" | "error";

export type AnswerStatus = {
  state: AnswerState;
  question: string;
  text: string;
  error: ErrorInfo | null;
  startedAt: number | null;
  /** Hosts from web-search results, without duplicates; empty when research did not run. */
  sources: string[];
};

export type AudioTestResult = {
  ok: boolean;
  levelDb: number;
  message: string;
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

export type PracticeState =
  | "idle"
  | "recording"
  | "transcribing"
  | "scoring"
  | "done"
  | "error";

export type PracticeStatus = {
  state: PracticeState;
  question: string;
  startedAt: number | null;
  error: ErrorInfo | null;
  /** Transcript from the last recording; kept when scoring fails. */
  transcript: string;
  /** The finished session when state is "done". */
  session: PracticeSession | null;
};

export const DEEPGRAM_USD_PER_MINUTE = 0.0077;

export type SettingsView = PublicSettings & {
  hotkeys: HotkeyStatus[];
  overlayVisible: boolean;
  version: string;
  listener: ListenerStatus;
  answer: AnswerStatus;
  practice: PracticeStatus;
  license: LicenseStatus;
  sync: SyncStatus;
};

export type Api = {
  getSettings(): Promise<SettingsView>;
  saveSettings(patch: SettingsPatch): Promise<SettingsView>;
  importCv(): Promise<CvImport | null>;
  toggleOverlay(): Promise<boolean>;
  resetOverlayPosition(): Promise<boolean>;
  startListening(): Promise<ListenerStatus>;
  stopListening(): Promise<ListenerStatus>;
  toggleListening(): Promise<ListenerStatus>;
  answerNow(): Promise<AnswerStatus>;
  previewAnswer(): Promise<AnswerStatus>;
  practiceAnswer(question: string): Promise<AnswerStatus>;
  practiceStart(question: string): Promise<PracticeStatus>;
  practiceStop(audio: ArrayBuffer, mimeType: string): Promise<PracticeStatus>;
  practiceCancel(): Promise<PracticeStatus>;
  practiceHistory(): Promise<PracticeSession[]>;
  practiceDeleteSession(id: string): Promise<PracticeSession[]>;
  practiceClearHistory(): Promise<PracticeSession[]>;
  activateLicense(token: string): Promise<LicenseStatus>;
  chooseSyncFolder(): Promise<string | null>;
  enableSync(folder: string, passphrase: string): Promise<SyncStatus>;
  disableSync(): Promise<SyncStatus>;
  syncNow(): Promise<SyncStatus>;
  copyText(text: string): Promise<void>;
  testAudio(): Promise<AudioTestResult>;
  captureReady(): void;
  captureStarted(sampleRate: number): void;
  captureTestStarted(): void;
  captureFailed(error: ErrorInfo): void;
  captureEnded(): void;
  sendAudio(chunk: ArrayBuffer): void;
  onCaptureStart(callback: () => void): () => void;
  onCaptureTest(callback: () => void): () => void;
  onCaptureStop(callback: () => void): () => void;
  onListenerStatus(callback: (status: ListenerStatus) => void): () => void;
  onAnswerStatus(callback: (status: AnswerStatus) => void): () => void;
  onPracticeStatus(callback: (status: PracticeStatus) => void): () => void;
  onHotkeys(callback: (hotkeys: HotkeyStatus[]) => void): () => void;
  onSyncStatus(callback: (status: SyncStatus) => void): () => void;
  onSettingsChanged(callback: (view: SettingsView) => void): () => void;
};

declare global {
  interface Window {
    api: Api;
  }
}

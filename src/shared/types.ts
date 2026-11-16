import type { HotkeyAction } from "./hotkeys";
import type { LicenseStatus } from "./license";
import type { SyncStatus } from "./sync";

export type KeyName = "deepgram" | "groq";

export type PublicSettings = {
  hasDeepgramKey: boolean;
  hasGroqKey: boolean;
  clickThrough: boolean;
  profile: string;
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
  hotkeys?: HotkeysPatch;
  profile?: string;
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
};

export type AudioTestResult = {
  ok: boolean;
  levelDb: number;
  message: string;
};

export const DEEPGRAM_USD_PER_MINUTE = 0.0077;

export type SettingsView = PublicSettings & {
  hotkeys: HotkeyStatus[];
  overlayVisible: boolean;
  version: string;
  listener: ListenerStatus;
  answer: AnswerStatus;
  license: LicenseStatus;
  sync: SyncStatus;
};

export type Api = {
  getSettings(): Promise<SettingsView>;
  saveSettings(patch: SettingsPatch): Promise<SettingsView>;
  toggleOverlay(): Promise<boolean>;
  startListening(): Promise<ListenerStatus>;
  stopListening(): Promise<ListenerStatus>;
  toggleListening(): Promise<ListenerStatus>;
  answerNow(): Promise<AnswerStatus>;
  previewAnswer(): Promise<AnswerStatus>;
  practiceAnswer(question: string): Promise<AnswerStatus>;
  activateLicense(token: string): Promise<LicenseStatus>;
  chooseSyncFolder(): Promise<string | null>;
  enableSync(folder: string, passphrase: string): Promise<SyncStatus>;
  disableSync(): Promise<SyncStatus>;
  syncNow(): Promise<SyncStatus>;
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
  onHotkeys(callback: (hotkeys: HotkeyStatus[]) => void): () => void;
  onSyncStatus(callback: (status: SyncStatus) => void): () => void;
  onSettingsChanged(callback: (view: SettingsView) => void): () => void;
};

declare global {
  interface Window {
    api: Api;
  }
}

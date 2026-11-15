import type { HotkeyAction } from "./hotkeys";

export type KeyName = "deepgram" | "groq";

export type PublicSettings = {
  hasDeepgramKey: boolean;
  hasGroqKey: boolean;
  clickThrough: boolean;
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
};

export type Api = {
  getSettings(): Promise<SettingsView>;
  saveSettings(patch: SettingsPatch): Promise<SettingsView>;
  toggleOverlay(): Promise<boolean>;
  startListening(): Promise<ListenerStatus>;
  stopListening(): Promise<ListenerStatus>;
  toggleListening(): Promise<ListenerStatus>;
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
  onHotkeys(callback: (hotkeys: HotkeyStatus[]) => void): () => void;
};

declare global {
  interface Window {
    api: Api;
  }
}

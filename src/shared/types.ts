export type KeyName = "deepgram" | "groq";

export type PublicSettings = {
  hasDeepgramKey: boolean;
  hasGroqKey: boolean;
  clickThrough: boolean;
};

export type SettingsPatch = {
  deepgramKey?: string | null;
  groqKey?: string | null;
  clickThrough?: boolean;
};

export type HotkeyStatus = {
  accelerator: string;
  label: string;
  ok: boolean;
};

export type SettingsView = PublicSettings & {
  hotkeys: HotkeyStatus[];
  overlayVisible: boolean;
  version: string;
};

export type Api = {
  getSettings(): Promise<SettingsView>;
  saveSettings(patch: SettingsPatch): Promise<SettingsView>;
  toggleOverlay(): Promise<boolean>;
};

declare global {
  interface Window {
    api: Api;
  }
}

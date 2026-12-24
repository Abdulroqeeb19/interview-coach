import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";
import type { Api } from "../shared/types";

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: Api = {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (patch) => ipcRenderer.invoke("settings:save", patch),
  importCv: () => ipcRenderer.invoke("cv:import"),
  toggleOverlay: () => ipcRenderer.invoke("overlay:toggle"),
  resetOverlayPosition: () => ipcRenderer.invoke("overlay:reset"),
  startListening: () => ipcRenderer.invoke("listen:start"),
  stopListening: () => ipcRenderer.invoke("listen:stop"),
  toggleListening: () => ipcRenderer.invoke("listen:toggle"),
  answerNow: () => ipcRenderer.invoke("answer:now"),
  previewAnswer: () => ipcRenderer.invoke("answer:preview"),
  practiceAnswer: (question) => ipcRenderer.invoke("answer:practice", question),
  practiceStart: (question) => ipcRenderer.invoke("practice:start", question),
  practiceStop: (audio, mimeType) => ipcRenderer.invoke("practice:stop", audio, mimeType),
  practiceCancel: () => ipcRenderer.invoke("practice:cancel"),
  practiceHistory: () => ipcRenderer.invoke("practice:history"),
  practiceDeleteSession: (id) => ipcRenderer.invoke("practice:delete", id),
  practiceClearHistory: () => ipcRenderer.invoke("practice:clear"),
  activateLicense: (token) => ipcRenderer.invoke("license:activate", token),
  chooseSyncFolder: () => ipcRenderer.invoke("sync:choose-folder"),
  enableSync: (folder, passphrase) => ipcRenderer.invoke("sync:enable", folder, passphrase),
  disableSync: () => ipcRenderer.invoke("sync:disable"),
  syncNow: () => ipcRenderer.invoke("sync:now"),
  copyText: (text) => ipcRenderer.invoke("clipboard:write", text),
  testAudio: () => ipcRenderer.invoke("audio:test"),
  captureReady: () => ipcRenderer.send("capture:ready"),
  captureStarted: (sampleRate) => ipcRenderer.send("capture:started", sampleRate),
  captureTestStarted: () => ipcRenderer.send("capture:test-started"),
  captureFailed: (error) => ipcRenderer.send("capture:failed", error),
  captureEnded: () => ipcRenderer.send("capture:ended"),
  sendAudio: (chunk) => ipcRenderer.send("capture:audio", chunk),
  onCaptureStart: (callback) => subscribe("capture:start", callback),
  onCaptureTest: (callback) => subscribe("capture:test", callback),
  onCaptureStop: (callback) => subscribe("capture:stop", callback),
  onListenerStatus: (callback) => subscribe("listener:status", callback),
  onAnswerStatus: (callback) => subscribe("answer:status", callback),
  onPracticeStatus: (callback) => subscribe("practice:status", callback),
  onHotkeys: (callback) => subscribe("hotkeys:changed", callback),
  onSyncStatus: (callback) => subscribe("sync:status", callback),
  onSettingsChanged: (callback) => subscribe("settings:changed", callback),
};

contextBridge.exposeInMainWorld("api", api);

import { contextBridge, ipcRenderer } from "electron";
import type { Api } from "../shared/types";

const api: Api = {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (patch) => ipcRenderer.invoke("settings:save", patch),
  toggleOverlay: () => ipcRenderer.invoke("overlay:toggle"),
};

contextBridge.exposeInMainWorld("api", api);

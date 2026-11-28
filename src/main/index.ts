import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  Tray,
} from "electron";
import type { IpcMainEvent, NativeImage } from "electron";
import path from "node:path";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { HOTKEY_ACTIONS, HOTKEY_LABELS, type HotkeyAction } from "../shared/hotkeys";
import { shouldStartHidden } from "../shared/startup";
import type { ErrorInfo, HotkeyStatus, ListenerStatus } from "../shared/types";
import { classifyCaptureError } from "../shared/audio-errors";
import {
  audioChunk,
  answerNow,
  captureEnded,
  captureFailed,
  captureStarted,
  clearTranscript,
  dropForTest,
  listenerStatus,
  refreshAnswerAvailability,
  setListenerPublisher,
  startListening,
  stopListening,
  testCapture,
  testStarted,
} from "./listener";
import { answerStatus, practiceAnswer, previewAnswer, setAnswerPublisher } from "./answers";
import { importCv, importCvFile } from "./cv-import";
import { activateLicense, licenseStatus } from "./license";
import {
  applyPatch,
  clearPracticeHistory,
  deletePracticeSession,
  hotkeyConfig,
  initSettings,
  isClickThrough,
  openAtLoginEnabled,
  practiceHistory,
  publicSettings,
  setClickThrough as storeSetClickThrough,
} from "./store";
import {
  cancelPractice,
  practiceStatus,
  setPracticePublisher,
  startPractice,
  stopPractice,
} from "./practice";
import {
  applyClickThrough,
  applyOverlaySettings,
  createOverlayWindow,
  hideOverlay,
  hideSettings,
  onOverlayClosed,
  openSettingsWindow,
  overlayCaptureReady,
  overlayForCapture,
  overlayIsVisible,
  overlayWindow,
  showOverlay,
  toggleOverlay,
} from "./windows";
import {
  chooseSyncFolder,
  disableSync,
  enableSync,
  initSync,
  setSyncAppliedHandler,
  setSyncPublisher,
  syncNow,
  syncStatus,
} from "./sync";

let tray: Tray | null = null;
let hotkeys: HotkeyStatus[] = [];

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

// Chromium still gates macOS system-audio loopback behind these features in Electron 45.
if (process.platform === "darwin") {
  app.commandLine.appendSwitch(
    "enable-features",
    "MacLoopbackAudioForScreenShare,MacSckSystemAudioLoopbackOverride",
  );
}

const settingsView = async () => ({
  ...(await publicSettings()),
  hotkeys,
  overlayVisible: overlayIsVisible(),
  version: app.getVersion(),
  listener: listenerStatus(),
  answer: answerStatus(),
  practice: practiceStatus(),
  license: licenseStatus(),
  sync: syncStatus(),
});

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

/** Applies the saved startup preference. Smoke runs use a temp settings file and must not touch the machine. */
function applyOpenAtLogin(enabled: boolean): void {
  if (!app.isPackaged || process.env.SMOKE_SETTINGS_FILE) return;
  app.setLoginItemSettings({
    openAtLogin: enabled,
    // Windows starts the login launch in the tray instead of showing the overlay.
    ...(process.platform === "win32" ? { args: ["--hidden"] } : {}),
  });
}

function setClickThrough(value: boolean): void {
  storeSetClickThrough(value);
  applyClickThrough();
  refreshTray();
}

function trayImage(): NativeImage {
  const dir = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), "resources");
  // Windows gets an icon with its own dark square so it stays visible on any taskbar color.
  // macOS expects a transparent template glyph that follows the system appearance.
  const name = process.platform === "darwin" ? "tray-light.png" : "tray-win.png";
  const image = nativeImage.createFromPath(path.join(dir, name));
  if (process.platform === "darwin") image.setTemplateImage(true);
  if (!image.isEmpty()) return image;
  return nativeImage.createFromPath(path.join(dir, "tray-light.png"));
}

function refreshTray(): void {
  if (!tray) return;
  const listener = listenerStatus();
  tray.setToolTip(
    listener.state === "listening"
      ? "Interview Coach — listening"
      : listener.state === "error"
        ? "Interview Coach — audio error"
        : "Interview Coach",
  );
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Show overlay",
        type: "checkbox",
        checked: overlayIsVisible(),
        click: () => {
          if (overlayIsVisible()) hideOverlay();
          else showOverlay();
          refreshTray();
        },
      },
      {
        label: "Click-through",
        type: "checkbox",
        checked: isClickThrough(),
        click: (item) => setClickThrough(item.checked),
      },
      {
        label: listener.state === "listening" ? "Stop listening" : "Start listening",
        enabled: listener.state !== "starting",
        click: () => void toggleListening(),
      },
      { type: "separator" },
      { label: "Settings…", click: () => openSettingsWindow() },
      { type: "separator" },
      { label: "Quit Interview Coach", click: () => app.quit() },
    ]),
  );
}

function createTray(): void {
  tray = new Tray(trayImage());
  tray.setToolTip("Interview Coach");
  tray.on("click", () => {
    toggleOverlay();
    refreshTray();
  });
  tray.on("double-click", () => openSettingsWindow());
  refreshTray();
}

async function toggleListening(): Promise<ListenerStatus> {
  if (listenerStatus().state === "starting" || listenerStatus().state === "listening") {
    return stopListening();
  }
  return startListening(await overlayForCapture());
}

function panic(): void {
  hideOverlay();
  hideSettings();
  void stopListening();
  clearTranscript();
  refreshTray();
}

function registerHotkeys(): void {
  globalShortcut.unregisterAll();
  const config = hotkeyConfig();
  const actions: Record<HotkeyAction, () => void> = {
    toggle: () => {
      toggleOverlay();
      refreshTray();
    },
    clickThrough: () => setClickThrough(!isClickThrough()),
    listen: () => void toggleListening(),
    answer: () => {
      showOverlay();
      refreshTray();
      void answerNow();
    },
    panic,
  };

  const seen = new Set<string>();
  hotkeys = HOTKEY_ACTIONS.map((action) => {
    const accelerator = config[action];
    const label = HOTKEY_LABELS[action];
    if (seen.has(accelerator)) return { action, accelerator, label, ok: false };
    seen.add(accelerator);
    return { action, accelerator, label, ok: globalShortcut.register(accelerator, actions[action]) };
  });

  for (const hotkey of hotkeys) {
    if (!hotkey.ok) console.warn(`[hotkeys] could not register ${hotkey.accelerator}`);
  }
  broadcast("hotkeys:changed", hotkeys);
}

function configureCapture(): void {
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 0, height: 0 },
      });
      const primary = screen.getPrimaryDisplay();
      const source = sources.find((item) => item.display_id === String(primary.id)) ?? sources[0];
      if (!source) {
        callback({});
        return;
      }
      callback({ video: source, audio: "loopback" });
    },
    // macOS only starts the ScreenCaptureKit audio tap from the system picker.
    { useSystemPicker: process.platform === "darwin" },
  );

  // getDisplayMedia asks for "display-capture", not just "media".
  const allowed = (permission: string) => permission === "media" || permission === "display-capture";
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowed(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => allowed(permission));
}

function isOverlaySender(event: IpcMainEvent): boolean {
  return event.sender === overlayWindow()?.webContents;
}

function toBuffer(raw: unknown): Buffer | null {
  if (raw instanceof ArrayBuffer) return Buffer.from(raw);
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  return null;
}

function sanitizeError(raw: unknown): ErrorInfo {
  if (raw && typeof raw === "object") {
    const input = raw as Record<string, unknown>;
    const text = (value: unknown, fallback: string) =>
      typeof value === "string" && value.trim() ? value.trim().slice(0, 300) : fallback;
    return {
      code: text(input.code, "capture-failed"),
      message: text(input.message, "System audio capture failed."),
      hint: text(input.hint, "Try starting again."),
    };
  }
  return classifyCaptureError(raw, process.platform);
}

function registerIpc(): void {
  ipcMain.handle("settings:get", () => settingsView());

  // Support snapshot; the renderer builds the text and this only copies it.
  ipcMain.handle("clipboard:write", (_event, text: unknown) => {
    if (typeof text !== "string" || !text) throw new Error("Invalid clipboard text.");
    clipboard.writeText(text.slice(0, 50_000));
  });

  ipcMain.handle("cv:import", () => importCv());

  ipcMain.handle("settings:save", async (_event, patch: unknown) => {
    const before = JSON.stringify(hotkeyConfig());
    await applyPatch(patch);
    applyOpenAtLogin(openAtLoginEnabled());
    if (JSON.stringify(hotkeyConfig()) !== before) registerHotkeys();
    await refreshAnswerAvailability();
    applyClickThrough();
    applyOverlaySettings();
    refreshTray();
    void syncNow();
    const view = await settingsView();
    // The overlay is a separate renderer; it needs the new text size immediately.
    overlayWindow()?.webContents.send("settings:changed", view);
    return view;
  });

  ipcMain.handle("overlay:toggle", () => {
    const visible = toggleOverlay();
    refreshTray();
    return visible;
  });

  ipcMain.handle("listen:start", async () => startListening(await overlayForCapture()));
  ipcMain.handle("listen:stop", () => stopListening());
  ipcMain.handle("listen:toggle", () => toggleListening());
  ipcMain.handle("listen:status", () => listenerStatus());
  ipcMain.handle("answer:now", () => answerNow());
  ipcMain.handle("answer:preview", () => previewAnswer());
  ipcMain.handle("answer:practice", (_event, question: unknown) => {
    if (typeof question !== "string") throw new Error("Invalid practice question.");
    return practiceAnswer(question);
  });
  ipcMain.handle("answer:status", () => answerStatus());

  ipcMain.handle("practice:start", (_event, question: unknown) => {
    if (typeof question !== "string") throw new Error("Invalid practice question.");
    return startPractice(question);
  });
  ipcMain.handle("practice:stop", (_event, audio: unknown, mimeType: unknown) => {
    const buffer = toBuffer(audio);
    if (!buffer) throw new Error("Invalid recording.");
    return stopPractice(buffer, typeof mimeType === "string" ? mimeType : "");
  });
  ipcMain.handle("practice:cancel", () => cancelPractice());
  ipcMain.handle("practice:history", () => practiceHistory());
  ipcMain.handle("practice:delete", (_event, id: unknown) => {
    if (typeof id !== "string") throw new Error("Invalid practice session.");
    return deletePracticeSession(id);
  });
  ipcMain.handle("practice:clear", () => clearPracticeHistory());

  ipcMain.handle("license:activate", (_event, token: unknown) => {
    if (typeof token !== "string") throw new Error("Paste a license key.");
    return activateLicense(token);
  });

  ipcMain.handle("sync:choose-folder", () => chooseSyncFolder());
  ipcMain.handle("sync:enable", (_event, folder: unknown, passphrase: unknown) => {
    if (typeof folder !== "string" || typeof passphrase !== "string") {
      throw new Error("Invalid sync settings.");
    }
    return enableSync(folder, passphrase);
  });
  ipcMain.handle("sync:disable", () => disableSync());
  ipcMain.handle("sync:now", () => syncNow());

  ipcMain.handle("audio:test", async () => {
    const host = await overlayForCapture();
    return host
      ? testCapture(host)
      : { ok: false, levelDb: -100, message: "The overlay is not ready. Show it, then try again." };
  });

  ipcMain.on("capture:ready", (event) => {
    if (isOverlaySender(event)) overlayCaptureReady();
  });

  ipcMain.on("capture:started", (event, sampleRate: unknown) => {
    if (!isOverlaySender(event)) return;
    if (
      typeof sampleRate !== "number" ||
      !Number.isFinite(sampleRate) ||
      sampleRate < 8_000 ||
      sampleRate > 192_000
    ) {
      captureFailed({
        code: "bad-sample-rate",
        message: "The audio device reported an unusable sample rate.",
        hint: "Set a different default playback device, then start again.",
      });
      return;
    }
    captureStarted(sampleRate);
  });

  ipcMain.on("capture:test-started", (event) => {
    if (isOverlaySender(event)) testStarted();
  });

  ipcMain.on("capture:failed", (event, raw: unknown) => {
    if (isOverlaySender(event)) captureFailed(sanitizeError(raw));
  });

  ipcMain.on("capture:ended", (event) => {
    if (isOverlaySender(event)) captureEnded();
  });

  ipcMain.on("capture:audio", (event, raw: unknown) => {
    if (!isOverlaySender(event)) return;
    const chunk = toBuffer(raw);
    if (chunk && chunk.byteLength > 0 && chunk.byteLength <= 1_000_000) audioChunk(chunk);
  });
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showOverlay();
    refreshTray();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.interviewcoach.desktop");
    initSettings(process.env.SMOKE_SETTINGS_FILE);
    applyOpenAtLogin(openAtLoginEnabled());
    const startHidden = shouldStartHidden({
      enabled: openAtLoginEnabled(),
      argv: process.argv,
      platform: process.platform,
      wasOpenedAtLogin:
        process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin,
    });
    configureCapture();
    let lastTrayState = "";
    setListenerPublisher((status) => {
      if (process.env.SMOKE_LISTEN_LOG) {
        appendFileSync(process.env.SMOKE_LISTEN_LOG, `${JSON.stringify(status)}\n`);
      }
      broadcast("listener:status", status);
      // Rebuilding the tray menu on every interim transcript would be wasteful.
      if (status.state !== lastTrayState) {
        lastTrayState = status.state;
        refreshTray();
      }
    });
    setAnswerPublisher((status) => {
      if (process.env.SMOKE_ANSWER_LOG) {
        appendFileSync(process.env.SMOKE_ANSWER_LOG, `${JSON.stringify(status)}\n`);
      }
      broadcast("answer:status", status);
    });
    setPracticePublisher((status) => {
      if (process.env.SMOKE_PRACTICE_LOG) {
        appendFileSync(process.env.SMOKE_PRACTICE_LOG, `${JSON.stringify(status)}\n`);
      }
      broadcast("practice:status", status);
    });
    setSyncPublisher((next) => broadcast("sync:status", next));
    setSyncAppliedHandler(async (hotkeysChanged) => {
      if (hotkeysChanged) registerHotkeys();
      applyClickThrough();
      applyOverlaySettings();
      refreshTray();
      broadcast("settings:changed", await settingsView());
    });
    onOverlayClosed(() => captureEnded());
    createOverlayWindow(!startHidden);
    createTray();
    registerHotkeys();
    registerIpc();
    if (process.env.SMOKE_CAPTURE_SETTINGS) openSettingsWindow();
    void initSync();

    if (process.env.SMOKE_AUDIO_TEST) {
      setTimeout(async () => {
        const host = await overlayForCapture();
        const result = host
          ? await testCapture(host)
          : { ok: false, levelDb: -100, message: "overlay not ready" };
        if (process.env.SMOKE_AUDIO_RESULT) {
          writeFileSync(process.env.SMOKE_AUDIO_RESULT, JSON.stringify(result));
        }
        console.log(`[smoke] audio test ${JSON.stringify(result)}`);
      }, 1_500);
    }

    if (process.env.SMOKE_LISTEN_TEST) {
      setTimeout(async () => {
        const started = await startListening(await overlayForCapture());
        console.log(`[smoke] listen start ${JSON.stringify(started)}`);
        setTimeout(async () => {
          const stopped = await stopListening();
          if (process.env.SMOKE_LISTEN_RESULT) {
            writeFileSync(process.env.SMOKE_LISTEN_RESULT, JSON.stringify(stopped));
          }
          console.log(`[smoke] listen stop ${JSON.stringify(stopped)}`);
          app.quit();
        }, Number(process.env.SMOKE_LISTEN_MS ?? 12_000));
      }, 3_000);
    }

    if (process.env.SMOKE_RECONNECT_TEST) {
      setTimeout(async () => {
        const started = await startListening(await overlayForCapture());
        console.log(`[smoke] reconnect start ${JSON.stringify(started)}`);
        setTimeout(() => console.log(`[smoke] reconnect drop ${dropForTest()}`), 6_000);
        setTimeout(async () => {
          const stopped = await stopListening();
          if (process.env.SMOKE_RECONNECT_RESULT) {
            writeFileSync(process.env.SMOKE_RECONNECT_RESULT, JSON.stringify(stopped));
          }
          console.log(`[smoke] reconnect stop ${JSON.stringify(stopped)}`);
          app.quit();
        }, Number(process.env.SMOKE_RECONNECT_MS ?? 16_000));
      }, 3_000);
    }

    if (process.env.SMOKE_ANSWER_TEST) {
      setTimeout(async () => {
        const result = await previewAnswer();
        if (process.env.SMOKE_ANSWER_RESULT) {
          writeFileSync(process.env.SMOKE_ANSWER_RESULT, JSON.stringify(result));
        }
        console.log(`[smoke] answer ${JSON.stringify(result)}`);
        if (!process.env.SMOKE_CAPTURE) app.quit();
      }, 2_500);
    }

    if (process.env.SMOKE_CV_FILE) {
      setTimeout(async () => {
        try {
          const imported = await importCvFile(process.env.SMOKE_CV_FILE as string);
          if (process.env.SMOKE_CV_SAVE) await applyPatch({ cv: imported.text });
          const result = JSON.stringify({
            name: imported.name,
            chars: imported.text.length,
            text: imported.text.slice(0, 80),
            truncated: imported.truncated,
          });
          if (process.env.SMOKE_CV_RESULT) writeFileSync(process.env.SMOKE_CV_RESULT, result);
          console.log(`[smoke] cv ${result}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (process.env.SMOKE_CV_RESULT) {
            writeFileSync(process.env.SMOKE_CV_RESULT, JSON.stringify({ error: message }));
          }
          console.error(`[smoke] cv failed ${message}`);
          process.exitCode = 1;
        }
        app.quit();
      }, 1_200);
    }

    if (process.env.SMOKE_PRACTICE_FILE) {
      setTimeout(async () => {
        try {
          const started = await startPractice("Tell me about yourself.");
          if (started.state !== "recording") {
            throw new Error(started.error?.message ?? `unexpected state ${started.state}`);
          }
          const audio = readFileSync(process.env.SMOKE_PRACTICE_FILE as string);
          const result = await stopPractice(audio, "audio/wav");
          if (process.env.SMOKE_PRACTICE_RESULT) {
            writeFileSync(process.env.SMOKE_PRACTICE_RESULT, JSON.stringify(result));
          }
          console.log(`[smoke] practice ${JSON.stringify(result)}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (process.env.SMOKE_PRACTICE_RESULT) {
            writeFileSync(process.env.SMOKE_PRACTICE_RESULT, JSON.stringify({ error: message }));
          }
          console.error(`[smoke] practice failed ${message}`);
          process.exitCode = 1;
        }
        app.quit();
      }, 2_000);
    }
  });

  // Tray app: closing the settings window leaves the overlay and tray running.
  app.on("window-all-closed", () => {});

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    void stopListening();
  });
}

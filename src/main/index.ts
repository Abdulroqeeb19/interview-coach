import { app, globalShortcut, ipcMain, Menu, nativeImage, Tray } from "electron";
import {
  applyPatch,
  initSettings,
  isClickThrough,
  publicSettings,
  setClickThrough as storeSetClickThrough,
} from "./store";
import { TRAY_ICON } from "./tray-icon";
import {
  applyClickThrough,
  createOverlayWindow,
  hideOverlay,
  openSettingsWindow,
  overlayIsVisible,
  showOverlay,
  toggleOverlay,
} from "./windows";
import type { HotkeyStatus } from "../shared/types";

let tray: Tray | null = null;
let hotkeys: HotkeyStatus[] = [];

const settingsView = async () => ({
  ...(await publicSettings()),
  hotkeys,
  overlayVisible: overlayIsVisible(),
  version: app.getVersion(),
});

function setClickThrough(value: boolean): void {
  storeSetClickThrough(value);
  applyClickThrough();
  refreshTray();
}

function refreshTray(): void {
  if (!tray) return;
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
      { type: "separator" },
      { label: "Settings…", click: () => openSettingsWindow() },
      { type: "separator" },
      { label: "Quit Interview Coach", click: () => app.quit() },
    ]),
  );
}

function createTray(): void {
  const icon = nativeImage.createFromDataURL(TRAY_ICON);
  if (icon.isEmpty()) console.warn("[tray] icon failed to load");
  tray = new Tray(icon);
  tray.setToolTip("Interview Coach");
  tray.on("click", () => {
    toggleOverlay();
    refreshTray();
  });
  tray.on("double-click", () => openSettingsWindow());
  refreshTray();
}

function registerHotkeys(): void {
  const definitions = [
    {
      accelerator: "Control+Shift+Space",
      label: "Show / hide overlay",
      run: () => {
        toggleOverlay();
        refreshTray();
      },
    },
    {
      accelerator: "Control+Shift+M",
      label: "Toggle click-through",
      run: () => setClickThrough(!isClickThrough()),
    },
    {
      accelerator: "Control+Shift+X",
      label: "Panic hide",
      // shortcut: panic only hides the window; wiping transcript and answers arrives with that content in chunk 4.
      run: () => {
        hideOverlay();
        refreshTray();
      },
    },
  ];

  hotkeys = definitions.map(({ accelerator, label, run }) => ({
    accelerator,
    label,
    ok: globalShortcut.register(accelerator, run),
  }));

  for (const hotkey of hotkeys) {
    if (!hotkey.ok) console.warn(`[hotkeys] could not register ${hotkey.accelerator}`);
  }
}

function registerIpc(): void {
  ipcMain.handle("settings:get", () => settingsView());

  ipcMain.handle("settings:save", async (_event, patch: unknown) => {
    await applyPatch(patch);
    applyClickThrough();
    refreshTray();
    return settingsView();
  });

  ipcMain.handle("overlay:toggle", () => {
    const visible = toggleOverlay();
    refreshTray();
    return visible;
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

  app.whenReady().then(() => {
    app.setAppUserModelId("com.interviewcoach.desktop");
    initSettings();
    createOverlayWindow();
    if (process.env.SMOKE_CAPTURE_SETTINGS) openSettingsWindow();
    createTray();
    registerHotkeys();
    registerIpc();
  });

  // Tray app: closing the settings window leaves the overlay and tray running.
  app.on("window-all-closed", () => {});

  app.on("will-quit", () => globalShortcut.unregisterAll());
}

import { BrowserWindow, desktopCapturer, screen } from "electron";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { clampToWorkArea, defaultOverlayPosition } from "../shared/overlay-layout";
import { isClickThrough, overlayPosition, saveOverlayPosition, overlaySettings } from "./store";

let overlay: BrowserWindow | null = null;
let settings: BrowserWindow | null = null;
let moveTimer: NodeJS.Timeout | undefined;
let topmostTimer: NodeJS.Timeout | undefined;
let overlayReady = false;
const readyWaiters: Array<() => void> = [];
const closeHandlers = new Set<() => void>();

function harden(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
}

function keepOnTop(): void {
  if (topmostTimer) return;
  // Some apps grab the topmost slot for themselves; re-assert ours so the panel stays visible.
  topmostTimer = setInterval(() => {
    if (overlay?.isVisible()) overlay.setAlwaysOnTop(true, "screen-saver");
  }, 5_000);
  topmostTimer.unref();
}

function load(win: BrowserWindow, hash: string): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void win.loadURL(`${devUrl.replace(/\/$/, "")}/#${hash}`);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"), { hash });
  }
}

/** First home of the overlay: the top of the display under the mouse, so it opens on the call's screen. */
function defaultPosition(): { x: number; y: number } {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  return defaultOverlayPosition(overlaySettings(), workArea);
}

let watchingDisplays = false;

/** Re-clamps the overlay when a display is removed or its size changes. */
function watchDisplays(): void {
  if (watchingDisplays) return;
  watchingDisplays = true;
  screen.on("display-removed", applyOverlaySettings);
  screen.on("display-metrics-changed", applyOverlaySettings);
}

function savedPositionIsUsable(
  saved: { x: number | null; y: number | null },
): saved is { x: number; y: number } {
  const { x, y } = saved;
  if (x === null || y === null) return false;
  const { width, height } = overlaySettings();
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapX = Math.min(x + width, workArea.x + workArea.width) - Math.max(x, workArea.x);
    const overlapY =
      Math.min(y + height, workArea.y + workArea.height) - Math.max(y, workArea.y);
    return overlapX >= 120 && overlapY >= 80;
  });
}

async function smokeCapture(win: BrowserWindow, target: string | undefined): Promise<void> {
  if (!target) return;
  await new Promise((resolve) => setTimeout(resolve, Number(process.env.SMOKE_CAPTURE_DELAY ?? 1_200)));
  if (process.env.SMOKE_CAPTURE_SCROLL) {
    await win.webContents.executeJavaScript(
      `window.scrollTo(0, ${Number(process.env.SMOKE_CAPTURE_SCROLL)})`,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const image = await win.webContents.capturePage();
  writeFileSync(target, image.toPNG());
  console.log(
    `[smoke] visible=${win.isVisible()} alwaysOnTop=${win.isAlwaysOnTop()} bounds=${JSON.stringify(win.getBounds())} captured=${target}`,
  );

  // Compares the same screen region with the overlay shown and hidden. Equal counts mean
  // content protection is working. Pixels are inspected in memory only and never written.
  if (!process.env.SMOKE_SCREEN_TEST || win !== overlay) return;
  const bounds = win.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const countMint = async (): Promise<number> => {
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: display.size,
    });
    const source = sources.find((item) => item.display_id === String(display.id)) ?? sources[0];
    if (!source) return -1;
    const full = source.thumbnail;
    const scaleX = full.getSize().width / display.bounds.width;
    const scaleY = full.getSize().height / display.bounds.height;
    const cropped = full.crop({
      x: Math.max(0, Math.round((bounds.x - display.bounds.x) * scaleX)),
      y: Math.max(0, Math.round((bounds.y - display.bounds.y) * scaleY)),
      width: Math.round(bounds.width * scaleX),
      height: Math.round(bounds.height * scaleY),
    });
    const bitmap = cropped.toBitmap();
    let mint = 0;
    for (let i = 0; i + 3 < bitmap.length; i += 4) {
      const blue = bitmap[i] ?? 0;
      const green = bitmap[i + 1] ?? 0;
      const red = bitmap[i + 2] ?? 0;
      if (red > 90 && red < 170 && green > 220 && blue > 140 && blue < 215) mint += 1;
    }
    return mint;
  };

  const shown = await countMint();
  win.hide();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const hidden = await countMint();
  win.showInactive();
  console.log(`[smoke] overlay mint pixels shown=${shown} hidden=${hidden} delta=${shown - hidden}`);
}

export function createOverlayWindow(showOnReady = true): BrowserWindow {
  if (overlay) return overlay;
  watchDisplays();

  const saved = overlayPosition();
  const { width, height, opacity } = overlaySettings();
  const { x, y } = savedPositionIsUsable(saved) ? saved : defaultPosition();
  overlayReady = false;
  keepOnTop();

  overlay = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlay.setAlwaysOnTop(true, "screen-saver");
  overlay.setContentProtection(true);
  overlay.setSkipTaskbar(true);
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setOpacity(opacity);
  harden(overlay);

  overlay.webContents.on("did-start-loading", () => {
    const wasReady = overlayReady;
    overlayReady = false;
    // A reload drops the old MediaStream without an "ended" event, so treat it as capture lost.
    if (wasReady) for (const handler of closeHandlers) handler();
  });

  overlay.webContents.on("render-process-gone", () => {
    overlayReady = false;
    overlay?.destroy();
  });

  overlay.on("move", () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!overlay) return;
      const bounds = overlay.getBounds();
      saveOverlayPosition(bounds.x, bounds.y);
    }, 400);
  });

  overlay.on("closed", () => {
    overlay = null;
    overlayReady = false;
    for (const handler of closeHandlers) handler();
  });

  overlay.once("ready-to-show", () => {
    if (showOnReady) overlay?.showInactive();
    applyClickThrough();
    if (overlay) void smokeCapture(overlay, process.env.SMOKE_CAPTURE);
  });

  load(overlay, "overlay");
  return overlay;
}

export function openSettingsWindow(): BrowserWindow {
  if (settings) {
    settings.show();
    settings.focus();
    return settings;
  }

  settings = new BrowserWindow({
    width: 620,
    height: 740,
    minWidth: 520,
    minHeight: 560,
    title: "Interview Coach",
    backgroundColor: "#0b0d10",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settings.setMenuBarVisibility(false);
  // Settings shows the CV, background and key state; keep it out of screen shares too.
  settings.setContentProtection(true);
  harden(settings);
  settings.once("ready-to-show", () => {
    settings?.show();
    if (settings) void smokeCapture(settings, process.env.SMOKE_CAPTURE_SETTINGS);
  });
  settings.on("closed", () => {
    settings = null;
  });

  load(settings, "settings");
  return settings;
}

export function applyClickThrough(): void {
  overlay?.setIgnoreMouseEvents(isClickThrough(), { forward: true });
}

export function overlayWindow(): BrowserWindow | null {
  return overlay;
}

export function onOverlayClosed(handler: () => void): void {
  closeHandlers.add(handler);
}

export function overlayCaptureReady(): void {
  overlayReady = true;
  for (const resolve of readyWaiters.splice(0)) resolve();
}

function waitForOverlayReady(timeoutMs = 15_000): Promise<boolean> {
  if (overlay && overlayReady) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    readyWaiters.push(() => finish(true));
  });
}

/** Returns the overlay once its renderer can host audio capture, or null if it never loaded. */
export async function overlayForCapture(): Promise<BrowserWindow | null> {
  const win = overlay ?? createOverlayWindow();
  if (overlayReady) return win;
  return (await waitForOverlayReady()) ? win : null;
}

export function overlayIsVisible(): boolean {
  return overlay?.isVisible() ?? false;
}

export function showOverlay(): void {
  if (overlay) overlay.showInactive();
  else createOverlayWindow(); // shows itself on ready-to-show
}

export function hideOverlay(): void {
  overlay?.hide();
}

/** Panic hides the settings window as well when it was left open during a call. */
export function hideSettings(): void {
  settings?.hide();
}

export function toggleOverlay(): boolean {
  if (!overlay) {
    createOverlayWindow();
    return true;
  }
  if (overlay.isVisible()) overlay.hide();
  else overlay.showInactive();
  return overlay.isVisible();
}

export function applyOverlaySettings(): void {
  if (!overlay) return;
  const { opacity, width, height } = overlaySettings();
  const bounds = overlay.getBounds();
  const { workArea } = screen.getDisplayMatching(bounds);
  // Resizing near an edge must not push the panel off-screen.
  const { x, y } = clampToWorkArea(bounds, { width, height }, workArea);
  overlay.setOpacity(opacity);
  overlay.setBounds({ x, y, width, height });
}

/** Moves the overlay to the default spot on the display under the mouse, and saves it there. */
export function resetOverlayPosition(): void {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { width, height } = overlaySettings();
  const { x, y } = defaultOverlayPosition({ width, height }, workArea);
  overlay?.setBounds({ x, y, width, height });
  saveOverlayPosition(x, y);
}

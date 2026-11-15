import { useEffect, useState } from "react";
import type { HotkeyStatus, ListenerStatus } from "../../shared/types";
import { classifyCaptureError } from "../../shared/audio-errors";
import { deepgramCost, formatCost, formatElapsed } from "../../shared/format";
import { startSystemAudio, stopSystemAudio } from "./audio";

const EMPTY: ListenerStatus = {
  state: "idle",
  startedAt: null,
  error: null,
  finals: [],
  interim: "",
};

const pretty = (accelerator: string) => accelerator.replace("Control", "Ctrl");

const STATUS: Record<
  ListenerStatus["state"],
  { label: string; dot: string; text: string }
> = {
  idle: { label: "Idle", dot: "bg-zinc-500", text: "text-zinc-400" },
  starting: { label: "Starting…", dot: "bg-amber-400 animate-pulse", text: "text-amber-300" },
  listening: {
    label: "Listening",
    dot: "bg-[#7cffb2] shadow-[0_0_8px_#7cffb2]",
    text: "text-[#7cffb2]",
  },
  error: { label: "Audio error", dot: "bg-red-400", text: "text-red-300" },
};

export function Overlay() {
  const [status, setStatus] = useState<ListenerStatus>(EMPTY);
  const [hotkeys, setHotkeys] = useState<HotkeyStatus[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    window.api.captureReady();

    const start = () => {
      void (async () => {
        try {
          const sampleRate = await startSystemAudio();
          window.api.captureStarted(sampleRate);
        } catch (error) {
          window.api.captureFailed(classifyCaptureError(error));
        }
      })();
    };
    const test = () => {
      void (async () => {
        try {
          await startSystemAudio();
          window.api.captureTestStarted();
        } catch (error) {
          window.api.captureFailed(classifyCaptureError(error));
        }
      })();
    };

    const offStart = window.api.onCaptureStart(start);
    const offTest = window.api.onCaptureTest(test);
    const offStop = window.api.onCaptureStop(stopSystemAudio);
    const offStatus = window.api.onListenerStatus(setStatus);
    const offHotkeys = window.api.onHotkeys(setHotkeys);

    void window.api.getSettings().then((view) => {
      setHotkeys(view.hotkeys);
    });

    return () => {
      offStart();
      offTest();
      offStop();
      offStatus();
      offHotkeys();
      stopSystemAudio();
    };
  }, []);

  useEffect(() => {
    if (status.state !== "listening") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [status.state]);

  const view = STATUS[status.state];
  const listenKey = hotkeys.find((hotkey) => hotkey.action === "listen")?.accelerator;
  const toggleKey = hotkeys.find((hotkey) => hotkey.action === "toggle")?.accelerator;
  const elapsed = status.startedAt ? formatElapsed(now - status.startedAt) : "00:00";
  const cost = formatCost(deepgramCost(status.startedAt, now));

  return (
    <div className="h-full w-full select-none p-2">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d10]/95 text-zinc-100 shadow-[0_16px_48px_rgba(0,0,0,0.55)] [-webkit-app-region:drag]">
        <header className="flex items-center gap-2 px-4 pt-3">
          <span className={`size-2 shrink-0 rounded-full ${view.dot}`} />
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
            Interview Coach
          </span>
          <span className={`ml-auto rounded-full border border-white/10 px-2 py-0.5 text-[10px] ${view.text}`}>
            {status.state === "listening" ? `${elapsed} · ${cost}` : view.label}
          </span>
        </header>

        <div className="flex min-h-0 flex-1 flex-col px-4 pt-2 pb-1">
          {status.error ? (
            <div className="space-y-1">
              <p className="text-[13px] font-medium leading-snug text-red-200">
                {status.error.message}
              </p>
              <p className="text-[11.5px] leading-snug text-zinc-400">{status.error.hint}</p>
            </div>
          ) : status.finals.length > 0 || status.interim ? (
            <div className="flex min-h-0 flex-1 flex-col justify-end gap-1 overflow-hidden">
              {status.finals.map((line, index) => (
                <p
                  key={`${index}-${line.slice(0, 16)}`}
                  className="text-[13px] leading-snug text-zinc-300"
                >
                  {line}
                </p>
              ))}
              {status.interim && (
                <p className="text-[13px] italic leading-snug text-zinc-500">{status.interim}</p>
              )}
            </div>
          ) : (
            <p className="text-[11.5px] leading-relaxed text-zinc-500">
              {status.state === "starting"
                ? "Requesting system audio…"
                : listenKey
                  ? `Press ${pretty(listenKey)} to start listening.`
                  : "Start listening from Settings or the tray."}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-between px-4 pb-2 text-[10px] text-zinc-500">
          <span>{toggleKey ? `${pretty(toggleKey)} hide` : "Hotkeys in Settings"}</span>
          <span>{listenKey ? `${pretty(listenKey)} listen` : "Settings → Hotkeys"}</span>
        </footer>
      </div>
    </div>
  );
}

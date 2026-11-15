import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { AudioTestResult, SettingsPatch, SettingsView } from "../../shared/types";
import type { HotkeyAction } from "../../shared/hotkeys";
import { deepgramCost, formatCost, formatElapsed } from "../../shared/format";

function describe(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function prettyAccelerator(accelerator: string): string {
  return accelerator.replace("Control", "Ctrl");
}

export function Settings() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [deepgram, setDeepgram] = useState("");
  const [groq, setGroq] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AudioTestResult | null>(null);
  const [hotkeyDraft, setHotkeyDraft] = useState<Record<HotkeyAction, string> | null>(null);
  const [now, setNow] = useState(Date.now());

  const hotkeySignature = view?.hotkeys.map((hotkey) => `${hotkey.action}:${hotkey.accelerator}`).join("|") ?? "";

  useEffect(() => {
    let cancelled = false;
    window.api
      .getSettings()
      .then((next) => {
        if (!cancelled) setView(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice({ kind: "error", text: describe(error) });
      });

    const offStatus = window.api.onListenerStatus((listener) => {
      setView((current) => (current ? { ...current, listener } : current));
    });
    const offHotkeys = window.api.onHotkeys((hotkeys) => {
      setView((current) => (current ? { ...current, hotkeys } : current));
    });

    return () => {
      cancelled = true;
      offStatus();
      offHotkeys();
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    const draft = {} as Record<HotkeyAction, string>;
    for (const hotkey of view.hotkeys) draft[hotkey.action] = hotkey.accelerator;
    setHotkeyDraft(draft);
  }, [hotkeySignature]);

  useEffect(() => {
    if (view?.listener.state !== "listening") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [view?.listener.state]);

  async function update(patch: SettingsPatch, onDone?: () => void): Promise<void> {
    setBusy(true);
    setNotice(null);
    try {
      setView(await window.api.saveSettings(patch));
      onDone?.();
      setNotice({ kind: "ok", text: "Saved." });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setBusy(false);
    }
  }

  async function saveKeys(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const patch: SettingsPatch = {};
    if (deepgram.trim()) patch.deepgramKey = deepgram.trim();
    if (groq.trim()) patch.groqKey = groq.trim();
    if (!patch.deepgramKey && !patch.groqKey) {
      setNotice({
        kind: "error",
        text: "Enter at least one key, or leave the fields blank to keep the saved ones.",
      });
      return;
    }
    await update(patch, () => {
      setDeepgram("");
      setGroq("");
    });
  }

  async function toggleOverlay() {
    try {
      const visible = await window.api.toggleOverlay();
      setView((current) => (current ? { ...current, overlayVisible: visible } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function startListening() {
    try {
      const listener = await window.api.startListening();
      setView((current) => (current ? { ...current, listener } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function stopListening() {
    try {
      const listener = await window.api.stopListening();
      setView((current) => (current ? { ...current, listener } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function testAudio() {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await window.api.testAudio());
    } catch (error) {
      setTestResult({ ok: false, levelDb: -100, message: describe(error) });
    } finally {
      setTesting(false);
    }
  }

  async function saveHotkeys(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hotkeyDraft) return;
    await update({ hotkeys: hotkeyDraft });
  }

  async function resetHotkeys() {
    await update({ hotkeys: { toggle: null, clickThrough: null, listen: null, panic: null } });
  }

  if (!view) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-zinc-400">
        {notice ? notice.text : "Loading settings…"}
      </div>
    );
  }

  const listener = view.listener;
  const active = listener.state === "listening";
  const starting = listener.state === "starting";
  const elapsed = listener.startedAt ? formatElapsed(now - listener.startedAt) : "00:00";
  const cost = formatCost(deepgramCost(listener.startedAt, now));

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-8 py-8 text-zinc-200">
      <header>
        <h1 className="text-lg font-semibold text-white">Interview Coach</h1>
        <p className="mt-1 text-[13px] text-zinc-500">
          System audio capture, live transcript and configurable hotkeys.
        </p>
      </header>

      {notice && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-[12.5px] ${
            notice.kind === "ok"
              ? "border-[#7cffb2]/30 bg-[#7cffb2]/10 text-[#b9ffd6]"
              : "border-red-400/30 bg-red-400/10 text-red-200"
          }`}
        >
          {notice.text}
        </p>
      )}

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Listening</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              Captures the audio your PC plays, never your microphone.
            </p>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] ${
              active
                ? "border-[#7cffb2]/40 text-[#7cffb2]"
                : listener.state === "error"
                  ? "border-red-400/40 text-red-300"
                  : starting
                    ? "border-amber-400/40 text-amber-300"
                    : "border-white/10 text-zinc-400"
            }`}
          >
            {active ? `${elapsed} · ${cost}` : listener.state === "error" ? "Error" : starting ? "Starting…" : "Idle"}
          </span>
        </div>

        {listener.error && (
          <div role="alert" className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2">
            <p className="text-[12.5px] font-medium text-red-200">{listener.error.message}</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-red-200/70">{listener.error.hint}</p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startListening}
            disabled={busy || testing || starting || active || !view.hasDeepgramKey}
            className="rounded-lg bg-[#7cffb2] px-3.5 py-2 text-[13px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            Start listening
          </button>
          <button
            type="button"
            onClick={stopListening}
            disabled={busy || (!starting && !active)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            Stop
          </button>
          <button
            type="button"
            onClick={testAudio}
            disabled={busy || testing || starting || active}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            {testing ? "Testing…" : "Test system audio"}
          </button>
        </div>

        {!view.hasDeepgramKey && (
          <p className="mt-2 text-[11.5px] text-amber-400">Add a Deepgram key below to start listening.</p>
        )}

        {testResult && (
          <p
            role="status"
            className={`mt-3 rounded-lg border px-3 py-2 text-[12px] ${
              testResult.ok
                ? "border-[#7cffb2]/30 bg-[#7cffb2]/10 text-[#b9ffd6]"
                : "border-amber-400/30 bg-amber-400/10 text-amber-200"
            }`}
          >
            {testResult.message}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">API keys</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
          Encrypted with Windows DPAPI and stored on this PC only. Keys are sent only to Deepgram and
          Groq.
        </p>

        <form className="mt-4 space-y-4" onSubmit={saveKeys}>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="deepgram-key" className="text-[13px] font-medium">
                Deepgram key
              </label>
              <span
                className={`text-[11px] ${view.hasDeepgramKey ? "text-[#7cffb2]" : "text-amber-400"}`}
              >
                {view.hasDeepgramKey ? "saved" : "missing"}
              </span>
            </div>
            <input
              id="deepgram-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={deepgram}
              disabled={busy}
              onChange={(event) => setDeepgram(event.target.value)}
              placeholder={view.hasDeepgramKey ? "Leave blank to keep the saved key" : "Paste the key"}
              className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
            />
            {view.hasDeepgramKey && (
              <button
                type="button"
                disabled={busy}
                onClick={() => update({ deepgramKey: null })}
                className="text-[11.5px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline disabled:opacity-50"
              >
                Remove saved key
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="groq-key" className="text-[13px] font-medium">
                Groq key
              </label>
              <span
                className={`text-[11px] ${view.hasGroqKey ? "text-[#7cffb2]" : "text-amber-400"}`}
              >
                {view.hasGroqKey ? "saved" : "missing"}
              </span>
            </div>
            <input
              id="groq-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={groq}
              disabled={busy}
              onChange={(event) => setGroq(event.target.value)}
              placeholder={view.hasGroqKey ? "Leave blank to keep the saved key" : "Paste the key"}
              className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
            />
            {view.hasGroqKey && (
              <button
                type="button"
                disabled={busy}
                onClick={() => update({ groqKey: null })}
                className="text-[11.5px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline disabled:opacity-50"
              >
                Remove saved key
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#7cffb2] px-3.5 py-2 text-[13px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save keys"}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">Overlay</h2>

        <div className="mt-3 flex items-center justify-between gap-6">
          <div>
            <p className="text-[13px]">Click-through</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-zinc-500">
              Mouse clicks pass through to the call window. Toggle with the click-through hotkey.
            </p>
          </div>
          <input
            type="checkbox"
            checked={view.clickThrough}
            disabled={busy}
            onChange={(event) => update({ clickThrough: event.target.checked })}
            aria-label="Click-through"
            className="size-4 shrink-0 accent-[#7cffb2]"
          />
        </div>

        <div className="mt-4 flex items-center justify-between gap-6 border-t border-white/5 pt-4">
          <p className="text-[13px]">{view.overlayVisible ? "Overlay is visible" : "Overlay is hidden"}</p>
          <button
            type="button"
            onClick={toggleOverlay}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10"
          >
            {view.overlayVisible ? "Hide" : "Show"}
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">Hotkeys</h2>
          <button
            type="button"
            disabled={busy}
            onClick={resetHotkeys}
            className="text-[11.5px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline disabled:opacity-50"
          >
            Reset to defaults
          </button>
        </div>

        <form className="mt-3 space-y-3" onSubmit={saveHotkeys}>
          {view.hotkeys.map((hotkey) => (
            <div key={hotkey.action} className="flex items-center gap-3">
              <label htmlFor={`hotkey-${hotkey.action}`} className="w-40 shrink-0 text-[12.5px] text-zinc-400">
                {hotkey.label}
              </label>
              <input
                id={`hotkey-${hotkey.action}`}
                value={hotkeyDraft?.[hotkey.action] ?? hotkey.accelerator}
                disabled={busy}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) =>
                  setHotkeyDraft((current) =>
                    current ? { ...current, [hotkey.action]: event.target.value } : current,
                  )
                }
                className="w-52 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 font-mono text-[12px] outline-none focus:border-[#7cffb2]/60 disabled:opacity-50"
              />
              {!hotkey.ok && <span className="text-[11px] text-amber-400">taken or duplicated</span>}
            </div>
          ))}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={busy || !hotkeyDraft}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-50"
            >
              Save hotkeys
            </button>
            <p className="text-[11px] text-zinc-600">Use Ctrl, Alt or Shift plus a letter, number or F-key.</p>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">Privacy</h2>
        <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">
          While listening, the audio your PC plays is streamed to Deepgram for transcription. Nothing
          is recorded to disk. Transcripts stay in memory and are cleared when you start a new
          session, panic-hide, or quit. Answer generation is not built yet, so no audio or transcript
          is sent to Groq.
        </p>
      </section>

      <footer className="mt-auto flex items-center justify-between text-[11px] text-zinc-600">
        <span>Interview Coach v{view.version}</span>
        <span>Chunk 2 of 5</span>
      </footer>
    </div>
  );
}

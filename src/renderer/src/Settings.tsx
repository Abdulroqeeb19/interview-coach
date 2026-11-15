import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { SettingsPatch, SettingsView } from "../../shared/types";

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
    return () => {
      cancelled = true;
    };
  }, []);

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

  if (!view) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-zinc-400">
        {notice ? notice.text : "Loading settings…"}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-8 py-8 text-zinc-200">
      <header>
        <h1 className="text-lg font-semibold text-white">Interview Coach</h1>
        <p className="mt-1 text-[13px] text-zinc-500">
          Chunk 1 · overlay, hotkeys and encrypted key storage.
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
              Mouse clicks pass through to the call window. Toggle with Ctrl+Shift+M.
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
        <h2 className="text-sm font-semibold text-white">Hotkeys</h2>
        <ul className="mt-3 space-y-2">
          {view.hotkeys.map((hotkey) => (
            <li key={hotkey.accelerator} className="flex items-center gap-3 text-[13px]">
              <kbd className="rounded-md border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] text-zinc-300">
                {prettyAccelerator(hotkey.accelerator)}
              </kbd>
              <span className="text-zinc-400">{hotkey.label}</span>
              {!hotkey.ok && (
                <span className="ml-auto text-[11px] text-amber-400">taken by another app</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">Privacy</h2>
        <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">
          This build makes no network calls: no audio is captured, nothing is uploaded, and no
          transcript exists yet. The panel on screen is a static preview. Live capture and answers
          arrive in chunks 2–3.
        </p>
      </section>

      <footer className="mt-auto flex items-center justify-between text-[11px] text-zinc-600">
        <span>Interview Coach v{view.version}</span>
        <span>Chunk 1 of 5</span>
      </footer>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type {
  AudioTestResult,
  OverlaySettings,
  PracticeSession,
  SettingsPatch,
  SettingsView,
} from "../../shared/types";
import type { HotkeyAction } from "../../shared/hotkeys";
import { MAX_CV_CHARS } from "../../shared/cv";
import {
  MAX_CUSTOM_QUESTIONS,
  MAX_PRACTICE_QUESTION_CHARS,
  averageScore,
  isOverTarget,
  PRACTICE_QUESTIONS,
  PRACTICE_TARGET_MS,
  practiceTrend,
} from "../../shared/practice";
import { answerLines, deepgramCost, formatCost, formatElapsed } from "../../shared/format";

function describe(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function prettyAccelerator(accelerator: string): string {
  return accelerator.replace("Control", "Ctrl");
}

const SCORE_LABELS = ["clarity", "structure", "evidence", "brevity"] as const;

/** Formats a score change with an explicit sign so a flat axis reads "+0.0". */
const signed = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;

function describeMicError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone access was blocked. Allow the mic for Interview Coach in your system privacy settings, then record again.";
  }
  if (name === "NotFoundError") {
    return "No microphone was found. Connect one, then record again.";
  }
  return describe(error);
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
  const [profileDraft, setProfileDraft] = useState<string | null>(null);
  const [customQuestionsDraft, setCustomQuestionsDraft] = useState<string | null>(null);
  const [overlayDraft, setOverlayDraft] = useState<OverlaySettings | null>(null);
  const [cvDraft, setCvDraft] = useState<string | null>(null);
  const [cvBusy, setCvBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [practiceQuestion, setPracticeQuestion] = useState<string>(PRACTICE_QUESTIONS[0]);
  const [followUpQuestion, setFollowUpQuestion] = useState<string | null>(null);
  const [licenseDraft, setLicenseDraft] = useState("");
  const [syncFolder, setSyncFolder] = useState<string | null>(null);
  const [syncPassphrase, setSyncPassphrase] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [practiceHistory, setPracticeHistory] = useState<PracticeSession[]>([]);
  const [practiceBusy, setPracticeBusy] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const discardRef = useRef(false);

  const hotkeySignature = view?.hotkeys.map((hotkey) => `${hotkey.action}:${hotkey.accelerator}`).join("|") ?? "";

  useEffect(() => {
    let cancelled = false;
    window.api
      .getSettings()
      .then((next) => {
        if (!cancelled) {
          setView(next);
          setProfileDraft(next.profile);
          setCvDraft(next.cv);
          setCustomQuestionsDraft(next.customQuestions.join("\n"));
          setOverlayDraft({
            opacity: next.overlayOpacity,
            fontSize: next.overlayFontSize,
            width: next.overlayWidth,
            height: next.overlayHeight,
          });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice({ kind: "error", text: describe(error) });
      });

    const offStatus = window.api.onListenerStatus((listener) => {
      setView((current) => (current ? { ...current, listener } : current));
    });
    const offAnswer = window.api.onAnswerStatus((answer) => {
      setView((current) => (current ? { ...current, answer } : current));
    });
    const offHotkeys = window.api.onHotkeys((hotkeys) => {
      setView((current) => (current ? { ...current, hotkeys } : current));
    });
    const offSync = window.api.onSyncStatus((sync) => {
      setView((current) => (current ? { ...current, sync } : current));
    });
    const offSettings = window.api.onSettingsChanged((next) => {
      setView(next);
      setProfileDraft(next.profile);
      setCvDraft(next.cv);
      setCustomQuestionsDraft(next.customQuestions.join("\n"));
      setOverlayDraft({
        opacity: next.overlayOpacity,
        fontSize: next.overlayFontSize,
        width: next.overlayWidth,
        height: next.overlayHeight,
      });
    });
    const offPractice = window.api.onPracticeStatus((practice) => {
      setView((current) => (current ? { ...current, practice } : current));
      if (practice.state === "done") void refreshPracticeHistory();
    });

    window.api
      .practiceHistory()
      .then((history) => {
        if (!cancelled) setPracticeHistory(history);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      offStatus();
      offAnswer();
      offHotkeys();
      offSync();
      offSettings();
      offPractice();
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    const draft = {} as Record<HotkeyAction, string>;
    for (const hotkey of view.hotkeys) draft[hotkey.action] = hotkey.accelerator;
    setHotkeyDraft(draft);
  }, [hotkeySignature]);

  useEffect(() => {
    if (!view) return;
    if (practiceQuestion === followUpQuestion) return;
    if ([...view.customQuestions, ...PRACTICE_QUESTIONS].includes(practiceQuestion)) return;
    setFollowUpQuestion(null);
    setPracticeQuestion(view.customQuestions[0] ?? PRACTICE_QUESTIONS[0]);
  }, [view?.customQuestions, practiceQuestion, followUpQuestion]);

  useEffect(() => {
    if (view?.listener.state !== "listening" && view?.practice.state !== "recording") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [view?.listener.state, view?.practice.state]);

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

  function saveOverlay(next: OverlaySettings): void {
    void update({
      overlayOpacity: next.opacity,
      overlayFontSize: next.fontSize,
      overlayWidth: next.width,
      overlayHeight: next.height,
    });
  }

  function editOverlay(patch: Partial<OverlaySettings>): void {
    setOverlayDraft((current) => (current ? { ...current, ...patch } : current));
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

  async function resetOverlayPosition() {
    try {
      await window.api.resetOverlayPosition();
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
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
    await update({ hotkeys: { toggle: null, clickThrough: null, listen: null, answer: null, panic: null } });
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update({ profile: profileDraft ?? "" });
  }

  async function saveCv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update({ cv: cvDraft ?? "" });
  }

  async function importCv() {
    setCvBusy(true);
    setNotice(null);
    try {
      const imported = await window.api.importCv();
      if (!imported) return;
      setCvDraft(imported.text);
      setNotice({
        kind: "ok",
        text: imported.truncated
          ? `Imported ${imported.name}. Only the first ${MAX_CV_CHARS.toLocaleString()} characters are kept; review and save.`
          : `Imported ${imported.name}. Review and save.`,
      });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setCvBusy(false);
    }
  }

  async function previewAnswer() {
    setPreviewing(true);
    setNotice(null);
    try {
      const answer = await window.api.previewAnswer();
      setView((current) => (current ? { ...current, answer } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setPreviewing(false);
    }
  }

  async function copyDiagnostics() {
    if (!view) return;
    const snapshot = {
      copiedAt: new Date().toISOString(),
      app: { version: view.version, platform: navigator.platform, agent: navigator.userAgent },
      keys: { deepgram: view.hasDeepgramKey, groq: view.hasGroqKey },
      flags: {
        webResearch: view.webResearch,
        clickThrough: view.clickThrough,
        openAtLogin: view.openAtLogin,
        customQuestions: view.customQuestions.length,
      },
      overlayVisible: view.overlayVisible,
      license: view.license.state,
      sync: { enabled: view.sync.enabled, state: view.sync.state, error: Boolean(view.sync.error) },
      listener: {
        state: view.listener.state,
        reconnecting: view.listener.reconnecting,
        error: view.listener.error?.code ?? null,
      },
      answer: {
        state: view.answer.state,
        error: view.answer.error?.code ?? null,
        sources: view.answer.sources.length,
      },
      practice: { state: view.practice.state, error: view.practice.error?.code ?? null },
      hotkeys: view.hotkeys.map((hotkey) => `${hotkey.action}:${hotkey.ok ? "ok" : "unavailable"}`),
    };
    try {
      await window.api.copyText(JSON.stringify(snapshot, null, 2));
      setNotice({ kind: "ok", text: "Diagnostics copied. Paste them into your support message." });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function saveQuestions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update({ customQuestions: (customQuestionsDraft ?? "").split("\n") }, () =>
      setCustomQuestionsDraft(null),
    );
  }

  async function askPractice() {
    setPreviewing(true);
    setNotice(null);
    try {
      const answer = await window.api.practiceAnswer(practiceQuestion);
      setView((current) => (current ? { ...current, answer } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setPreviewing(false);
    }
  }

  async function refreshPracticeHistory() {
    try {
      setPracticeHistory(await window.api.practiceHistory());
    } catch {
      // A failed history read is shown by the session action that needed it.
    }
  }

  async function submitRecording(blob: Blob) {
    setPracticeBusy(true);
    setNotice(null);
    try {
      const audio = await blob.arrayBuffer();
      const practice = await window.api.practiceStop(audio, blob.type.split(";")[0] ?? "");
      setView((current) => (current ? { ...current, practice } : current));
      if (practice.state === "done") await refreshPracticeHistory();
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setPracticeBusy(false);
    }
  }

  async function startRecording() {
    setPracticeBusy(true);
    setNotice(null);
    try {
      const practice = await window.api.practiceStart(practiceQuestion);
      setView((current) => (current ? { ...current, practice } : current));
      if (practice.state !== "recording") return;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      streamRef.current = stream;
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        streamRef.current = null;
        if (discardRef.current) return;
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        void submitRecording(blob);
      };
      recorder.start();
      recorderRef.current = recorder;
    } catch (error) {
      setNotice({ kind: "error", text: describeMicError(error) });
      try {
        const practice = await window.api.practiceCancel();
        setView((current) => (current ? { ...current, practice } : current));
      } catch {
        // The recording never started, so there is nothing else to clean up.
      }
    } finally {
      setPracticeBusy(false);
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    recorderRef.current = null;
  }

  function practiceFollowUp(question: string): void {
    if (!view) return;
    if (![...view.customQuestions, ...PRACTICE_QUESTIONS].includes(question)) {
      setFollowUpQuestion(question);
    }
    setPracticeQuestion(question);
  }

  async function cancelRecording() {
    discardRef.current = true;
    recorderRef.current?.stop();
    recorderRef.current = null;
    try {
      const practice = await window.api.practiceCancel();
      setView((current) => (current ? { ...current, practice } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function deletePracticeSession(id: string) {
    try {
      setPracticeHistory(await window.api.practiceDeleteSession(id));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function clearPracticeHistory() {
    if (!window.confirm("Delete all practice history from this PC?")) return;
    try {
      setPracticeHistory(await window.api.practiceClearHistory());
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!licenseDraft.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const license = await window.api.activateLicense(licenseDraft.trim());
      setView((current) => (current ? { ...current, license } : current));
      setLicenseDraft("");
      setNotice({ kind: "ok", text: "License activated." });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setBusy(false);
    }
  }

  async function pickSyncFolder() {
    try {
      const folder = await window.api.chooseSyncFolder();
      if (folder) setSyncFolder(folder);
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    }
  }

  async function turnOnSync(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!syncFolder) return;
    setSyncBusy(true);
    setNotice(null);
    try {
      const sync = await window.api.enableSync(syncFolder, syncPassphrase);
      setView((current) => (current ? { ...current, sync } : current));
      setSyncFolder(null);
      setSyncPassphrase("");
      setNotice({ kind: "ok", text: "Sync is on." });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setSyncBusy(false);
    }
  }

  async function turnOffSync() {
    setSyncBusy(true);
    setNotice(null);
    try {
      const sync = await window.api.disableSync();
      setView((current) => (current ? { ...current, sync } : current));
      setNotice({ kind: "ok", text: "Sync is off. The folder copy was left in place." });
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setSyncBusy(false);
    }
  }

  async function runSyncNow() {
    setSyncBusy(true);
    setNotice(null);
    try {
      const sync = await window.api.syncNow();
      setView((current) => (current ? { ...current, sync } : current));
    } catch (error) {
      setNotice({ kind: "error", text: describe(error) });
    } finally {
      setSyncBusy(false);
    }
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
  const answer = view.answer;
  const practice = view.practice;
  const recording = practice.state === "recording";
  const trend = practiceTrend(practiceHistory);
  const practiceElapsedMs = recording && practice.startedAt ? Math.max(0, now - practice.startedAt) : 0;
  const practiceOverTarget = isOverTarget(practiceElapsedMs);
  const weakest = trend
    ? SCORE_LABELS.reduce(
        (low, key) => (trend.scores[key] < trend.scores[low] ? key : low),
        SCORE_LABELS[0],
      )
    : null;
  const practiceLabel =
    practice.state === "recording"
      ? "Recording…"
      : practice.state === "transcribing"
        ? "Transcribing…"
        : practice.state === "scoring"
          ? "Scoring…"
          : practice.state === "done"
            ? "Scored"
            : practice.state === "error"
              ? "Error"
              : "Idle";
  const bullets = answerLines(answer.text);
  const answerKey = view.hotkeys.find((hotkey) => hotkey.action === "answer")?.accelerator;
  const entitled = view.license.state !== "expired";
  const overlay = overlayDraft ?? {
    opacity: view.overlayOpacity,
    fontSize: view.overlayFontSize,
    width: view.overlayWidth,
    height: view.overlayHeight,
  };
  const sync = view.sync;
  const setupItems = [
    { label: "Deepgram key", done: view.hasDeepgramKey },
    { label: "Groq key", done: view.hasGroqKey },
    { label: "Audio test", done: testResult?.ok === true },
    { label: "CV import", done: view.cv.trim().length > 0 },
  ];
  const setupDone = setupItems.filter((item) => item.done).length;

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-8 py-8 text-zinc-200">
      <header>
        <h1 className="text-lg font-semibold text-white">Interview Coach</h1>
        <p className="mt-1 text-[13px] text-zinc-500">
          System audio capture, live transcript, grounded answer bullets and configurable hotkeys.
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
            <h2 className="text-sm font-semibold text-white">Setup checklist</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              Four checks before your first call. The audio test passes when you run Test system
              audio below.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              setupDone === setupItems.length
                ? "border-[#7cffb2]/40 text-[#7cffb2]"
                : "border-white/10 text-zinc-400"
            }`}
          >
            {setupDone} of {setupItems.length} done
          </span>
        </div>
        <ul className="mt-4 space-y-1.5">
          {setupItems.map((item) => (
            <li
              key={item.label}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12.5px]"
            >
              <span className="text-zinc-200">{item.label}</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] ${
                  item.done
                    ? "border-[#7cffb2]/40 text-[#7cffb2]"
                    : "border-amber-400/40 text-amber-300"
                }`}
              >
                {item.done ? "Done" : "Not done"}
              </span>
            </li>
          ))}
        </ul>
      </section>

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
              listener.reconnecting
                ? "border-amber-400/40 text-amber-300"
                : active
                  ? "border-[#7cffb2]/40 text-[#7cffb2]"
                  : listener.state === "error"
                    ? "border-red-400/40 text-red-300"
                    : starting
                      ? "border-amber-400/40 text-amber-300"
                      : "border-white/10 text-zinc-400"
            }`}
          >
            {listener.reconnecting
              ? "Reconnecting…"
              : active
                ? `${elapsed} · ${cost}`
                : listener.state === "error"
                  ? "Error"
                  : starting
                    ? "Starting…"
                    : "Idle"}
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
            disabled={busy || testing || starting || active || !view.hasDeepgramKey || !entitled}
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
        {!entitled && (
          <p className="mt-2 text-[11.5px] text-amber-400">
            The trial has ended. Enter a license key below to start listening.
          </p>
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
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Your CV</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              Answers use your CV as the primary fact source. Import a PDF, DOCX, TXT or MD, or paste
              the text. An image-only PDF is read on this PC with OCR; if that finds nothing, paste
              the text instead.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              view.cv ? "border-[#7cffb2]/40 text-[#7cffb2]" : "border-white/10 text-zinc-400"
            }`}
          >
            {view.cv ? "Saved" : "Empty"}
          </span>
        </div>

        <form className="mt-4 space-y-2" onSubmit={saveCv}>
          <label htmlFor="cv" className="text-[13px] font-medium">
            CV text
          </label>
          <textarea
            id="cv"
            rows={8}
            maxLength={MAX_CV_CHARS}
            value={cvDraft ?? ""}
            disabled={busy || cvBusy}
            spellCheck={false}
            onChange={(event) => setCvDraft(event.target.value)}
            placeholder="Paste your CV here, or use Import file below. Add the roles, dates, projects and numbers you want answers to use."
            className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] leading-relaxed outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-600">
              {cvDraft?.length ?? 0}/{MAX_CV_CHARS} · stored encrypted on this PC, sent only to Groq
              when an answer is generated
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={importCv}
                disabled={busy || cvBusy}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                {cvBusy ? "Reading…" : "Import file…"}
              </button>
              {view.cv && (
                <button
                  type="button"
                  disabled={busy || cvBusy}
                  onClick={() => update({ cv: "" }, () => setCvDraft(""))}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
                >
                  Clear
                </button>
              )}
              <button
                type="submit"
                disabled={busy || cvBusy}
                className="rounded-lg bg-[#7cffb2] px-3.5 py-2 text-[13px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save CV"}
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Answer coach</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              When the interviewer asks something, Groq turns the last few transcript lines into
              three short bullets. Your CV and background are the facts about you; public company,
              role and industry facts can come from the web.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              answer.state === "error"
                ? "border-red-400/40 text-red-300"
                : answer.state === "idle"
                  ? "border-white/10 text-zinc-400"
                  : "border-[#7cffb2]/40 text-[#7cffb2]"
            }`}
          >
            {answer.state === "idle"
              ? "Idle"
              : answer.state === "thinking"
                ? "Thinking…"
                : answer.state === "streaming"
                  ? "Writing…"
                  : answer.state === "ready"
                    ? "Ready"
                    : "Error"}
          </span>
        </div>

        <form className="mt-4 space-y-2" onSubmit={saveProfile}>
          <label htmlFor="profile" className="text-[13px] font-medium">
            Your background
          </label>
          <textarea
            id="profile"
            rows={5}
            maxLength={2000}
            value={profileDraft ?? ""}
            disabled={busy}
            spellCheck={false}
            onChange={(event) => setProfileDraft(event.target.value)}
            placeholder="Roles, years, projects, numbers you can defend. Example: Six years as a backend engineer. Led a three-person team migrating a payments service with zero downtime. Cut deploys from 40 minutes to 6."
            className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] leading-relaxed outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-600">
              {profileDraft?.length ?? 0}/2000 · stored on this PC, sent only to Groq with the
              question
            </p>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#7cffb2] px-3.5 py-2 text-[13px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save background"}
            </button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/5 pt-4">
          <button
            type="button"
            onClick={previewAnswer}
            disabled={previewing || busy || !view.hasGroqKey || !entitled}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            {previewing ? "Asking Groq…" : "Preview an answer"}
          </button>
          <p className="text-[11.5px] text-zinc-500">
            {answerKey
              ? `During a call press ${prettyAccelerator(answerKey)} to answer the latest question.`
              : "Set an Answer now hotkey below."}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-6 border-t border-white/5 pt-4">
          <div>
            <p className="text-[13px]">Research public facts</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-zinc-500">
              Let Groq search the web for current company, product and industry facts your CV cannot
              cover. Queries are told to exclude your name, contact details, CV and background. Adds
              a few seconds.
            </p>
          </div>
          <input
            type="checkbox"
            checked={view.webResearch}
            disabled={busy}
            onChange={(event) => update({ webResearch: event.target.checked })}
            aria-label="Research public facts"
            className="size-4 shrink-0 accent-[#7cffb2]"
          />
        </div>

        {!view.hasGroqKey && (
          <p className="mt-2 text-[11.5px] text-amber-400">
            Add a Groq key below to generate answers.
          </p>
        )}

        {answer.state !== "idle" && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2"
          >
            {answer.question && (
              <p className="flex items-center gap-1.5 truncate text-[11px] italic text-zinc-500">
                <span className="shrink-0 rounded border border-white/10 px-1 text-[9px] not-italic uppercase tracking-[0.08em] text-zinc-500">
                  AI
                </span>
                <span className="truncate">{answer.question}</span>
              </p>
            )}
            {answer.error ? (
              <div className="mt-1">
                <p className="text-[12.5px] font-medium text-red-200">{answer.error.message}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-red-200/70">
                  {answer.error.hint}
                </p>
              </div>
            ) : answer.state === "thinking" ? (
              <p className="mt-1 text-[12px] text-zinc-500">Thinking…</p>
            ) : (
              <>
                <ul className="mt-1 space-y-1">
                  {bullets.map((line, index) => (
                    <li key={`${index}-${line.slice(0, 16)}`} className="flex gap-2 text-[12.5px] leading-relaxed text-zinc-200">
                      <span className="shrink-0 text-[#7cffb2]">•</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                {answer.sources.length > 0 && (
                  <p className="mt-1 text-[11px] text-zinc-600">
                    Web results: {answer.sources.join(" · ")}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Practice</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              Record a spoken answer, then get the transcript and AI feedback on clarity, structure,
              evidence and brevity. Sessions stay on this PC.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              practice.state === "error"
                ? "border-red-400/40 text-red-300"
                : recording
                  ? "border-red-400/40 text-red-300"
                  : practice.state === "idle"
                    ? "border-white/10 text-zinc-400"
                    : "border-[#7cffb2]/40 text-[#7cffb2]"
            }`}
          >
            {practiceLabel}
          </span>
        </div>

        {recording && (
          <p
            className={`mt-3 font-mono text-[12px] ${practiceOverTarget ? "text-amber-300" : "text-zinc-400"}`}
          >
            {formatElapsed(practiceElapsedMs)} ·{" "}
            {practiceOverTarget
              ? `Over the ${formatElapsed(PRACTICE_TARGET_MS)} target`
              : `Target ${formatElapsed(PRACTICE_TARGET_MS)}`}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select
            id="practice-question"
            value={practiceQuestion}
            disabled={busy || previewing || practiceBusy || active || starting}
            onChange={(event) => setPracticeQuestion(event.target.value)}
            aria-label="Practice question"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[12px] outline-none focus:border-[#7cffb2]/60 disabled:opacity-50"
          >
            {followUpQuestion && (
              <optgroup label="Follow-up">
                <option value={followUpQuestion}>{followUpQuestion}</option>
              </optgroup>
            )}
            {view.customQuestions.length > 0 && (
              <optgroup label="Your questions">
                {view.customQuestions.map((question) => (
                  <option key={question} value={question}>
                    {question}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Common questions">
              {PRACTICE_QUESTIONS.map((question) => (
                <option key={question} value={question}>
                  {question}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            onClick={askPractice}
            disabled={previewing || practiceBusy || active || starting || !view.hasGroqKey || !entitled}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            {previewing ? "Asking…" : "Suggest bullets"}
          </button>
          {recording ? (
            <>
              <button
                type="button"
                onClick={stopRecording}
                disabled={practiceBusy}
                className="rounded-lg bg-[#7cffb2] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Stop &amp; score
              </button>
              <button
                type="button"
                onClick={cancelRecording}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startRecording}
              disabled={
                practiceBusy ||
                previewing ||
                busy ||
                active ||
                starting ||
                !view.hasDeepgramKey ||
                !view.hasGroqKey ||
                !entitled
              }
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
            >
              {practiceBusy ? "Starting…" : "Record answer"}
            </button>
          )}
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-zinc-600">
          The microphone is used only while recording. Audio is held in memory, sent to Deepgram
          once for transcription, and never written to disk.
        </p>

        <form className="mt-3 space-y-2 border-t border-white/5 pt-3" onSubmit={saveQuestions}>
          <label htmlFor="custom-questions" className="text-[12.5px] font-medium">
            Your questions
          </label>
          <textarea
            id="custom-questions"
            rows={3}
            value={customQuestionsDraft ?? view.customQuestions.join("\n")}
            disabled={busy}
            spellCheck={false}
            onChange={(event) => setCustomQuestionsDraft(event.target.value)}
            placeholder={"One per line. Example:\nWalk me through a payments migration you led."}
            className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[12.5px] leading-relaxed outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-600">
              Up to {MAX_CUSTOM_QUESTIONS}, {MAX_PRACTICE_QUESTION_CHARS} characters each · stored
              on this PC only
            </p>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
            >
              Save questions
            </button>
          </div>
        </form>

        {practice.state === "recording" && (
          <p className="mt-3 text-[12px] text-zinc-400">
            Recording{" "}
            {practice.startedAt ? formatElapsed(now - practice.startedAt) : ""}… speak your answer,
            then press Stop &amp; score.
          </p>
        )}
        {practice.state === "transcribing" && (
          <p className="mt-3 text-[12px] text-zinc-400">Transcribing with Deepgram…</p>
        )}
        {practice.state === "scoring" && (
          <p className="mt-3 text-[12px] text-zinc-400">Scoring with Groq…</p>
        )}

        {practice.error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2"
          >
            <p className="text-[12.5px] font-medium text-red-200">{practice.error.message}</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-red-200/70">
              {practice.error.hint}
            </p>
            {practice.transcript && (
              <p className="mt-2 whitespace-pre-wrap border-t border-red-400/20 pt-2 text-[12px] leading-relaxed text-red-100/80">
                {practice.transcript}
              </p>
            )}
          </div>
        )}

        {practice.state === "done" && practice.session && (
          <div className="mt-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
              Your answer · {formatElapsed(practice.session.durationMs)}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-zinc-200">
              {practice.session.answer}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SCORE_LABELS.map((key) => (
                <div
                  key={key}
                  className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5"
                >
                  <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500">{key}</p>
                  <p className="text-[13px] font-semibold text-[#7cffb2]">
                    {practice.session?.feedback.scores[key]}/5
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-zinc-300">
              <span className="text-zinc-500">Improve: </span>
              {practice.session.feedback.improvement}
            </p>
            {practice.session.feedback.followUp && (
              <div className="mt-3 border-t border-white/5 pt-2">
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                  Follow-up question
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-200">
                  {practice.session.feedback.followUp}
                </p>
                <button
                  type="button"
                  onClick={() => practiceFollowUp(practice.session!.feedback.followUp)}
                  disabled={practiceBusy || previewing || busy || active || starting}
                  className="mt-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
                >
                  Practice this follow-up
                </button>
              </div>
            )}
            <p className="mt-2 text-[10.5px] text-zinc-600">AI feedback, not a hiring prediction.</p>
          </div>
        )}

        {!view.hasDeepgramKey || !view.hasGroqKey ? (
          <p className="mt-2 text-[11.5px] text-amber-400">
            Practice needs both a Deepgram key (transcription) and a Groq key (feedback).
          </p>
        ) : null}

        <div className="mt-5 border-t border-white/5 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[13px] font-medium text-white">History</h3>
            {practiceHistory.length > 0 && (
              <button
                type="button"
                onClick={clearPracticeHistory}
                className="text-[11.5px] text-zinc-500 underline-offset-2 hover:text-red-300 hover:underline"
              >
                Clear all
              </button>
            )}
          </div>
          {trend ? (
            <>
            <p className="mt-1 text-[11.5px] text-zinc-500">
              Last {trend.count} {trend.count === 1 ? "session" : "sessions"}:{" "}
              <span className="text-zinc-300">{trend.average.toFixed(1)}/5</span>
              {trend.previousAverage !== null
                ? ` (${signed(trend.average - trend.previousAverage)} vs earlier)`
                : ""}{" "}
              · weakest {weakest}
            </p>
            {trend.previousScores ? (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-500">
                {SCORE_LABELS.map((key) => (
                  <span key={key}>
                    {key} <span className="text-zinc-300">{trend.scores[key].toFixed(1)}</span>{" "}
                    ({signed(trend.scores[key] - trend.previousScores![key])})
                  </span>
                ))}
              </p>
            ) : null}
            </>
          ) : null}
          {practiceHistory.length === 0 ? (
            <p className="mt-2 text-[11.5px] text-zinc-600">No sessions yet.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {practiceHistory.map((session) => (
                <li
                  key={session.id}
                  className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-zinc-200">{session.question}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {new Date(session.createdAt).toLocaleString()}
                        {session.durationMs > 0
                          ? ` · ${formatElapsed(session.durationMs)}`
                          : ""} · avg {averageScore(session.feedback).toFixed(1)}/5
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deletePracticeSession(session.id)}
                      className="shrink-0 text-[11px] text-zinc-500 underline-offset-2 hover:text-red-300 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-[11px] text-zinc-500">
                      Transcript &amp; feedback
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-zinc-300">
                      {session.answer}
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                      Improve: {session.feedback.improvement}
                    </p>
                    {session.feedback.followUp && (
                      <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                        Follow-up: {session.feedback.followUp}
                      </p>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-zinc-600">
            Stored encrypted on this PC, never synced. Up to 50 sessions.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">API keys</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
          Encrypted with your system credential store (DPAPI on Windows, Keychain on macOS) and
          stored on this PC only. Keys are sent only to Deepgram and Groq.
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
        <h2 className="text-sm font-semibold text-white">Startup</h2>

        <div className="mt-3 flex items-center justify-between gap-6">
          <div>
            <p className="text-[13px]">Open at login</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-zinc-500">
              Start in the tray when you sign in. The overlay stays hidden until you show it.
            </p>
          </div>
          <input
            type="checkbox"
            checked={view.openAtLogin}
            disabled={busy}
            onChange={(event) => update({ openAtLogin: event.target.checked })}
            aria-label="Open at login"
            className="size-4 shrink-0 accent-[#7cffb2]"
          />
        </div>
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
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={resetOverlayPosition}
              disabled={busy}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
            >
              Reset position
            </button>
            <button
              type="button"
              onClick={toggleOverlay}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10"
            >
              {view.overlayVisible ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-3 border-t border-white/5 pt-4">
          <p className="text-[12px] leading-relaxed text-zinc-500">
            Drag the panel to move it. On a new install it opens at the top of the screen your mouse is
            on, then returns to where you left it. Reset position moves it back to the top of the
            screen your mouse is on. Size and opacity apply to the live overlay when you release a
            slider.
          </p>

          <div>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <label htmlFor="overlay-opacity">Opacity</label>
              <span className="font-mono text-[11px] text-zinc-500">
                {Math.round(overlay.opacity * 100)}%
              </span>
            </div>
            <input
              id="overlay-opacity"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={overlay.opacity}
              disabled={busy}
              onChange={(event) => editOverlay({ opacity: Number(event.target.value) })}
              onPointerUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onKeyUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onBlur={() => overlayDraft && saveOverlay(overlayDraft)}
              className="mt-1 w-full accent-[#7cffb2]"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <label htmlFor="overlay-font">Text size</label>
              <span className="font-mono text-[11px] text-zinc-500">{overlay.fontSize} px</span>
            </div>
            <input
              id="overlay-font"
              type="range"
              min={8}
              max={24}
              step={1}
              value={overlay.fontSize}
              disabled={busy}
              onChange={(event) => editOverlay({ fontSize: Number(event.target.value) })}
              onPointerUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onKeyUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onBlur={() => overlayDraft && saveOverlay(overlayDraft)}
              className="mt-1 w-full accent-[#7cffb2]"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <label htmlFor="overlay-width">Width</label>
              <span className="font-mono text-[11px] text-zinc-500">{overlay.width} px</span>
            </div>
            <input
              id="overlay-width"
              type="range"
              min={240}
              max={600}
              step={20}
              value={overlay.width}
              disabled={busy}
              onChange={(event) => editOverlay({ width: Number(event.target.value) })}
              onPointerUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onKeyUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onBlur={() => overlayDraft && saveOverlay(overlayDraft)}
              className="mt-1 w-full accent-[#7cffb2]"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <label htmlFor="overlay-height">Height</label>
              <span className="font-mono text-[11px] text-zinc-500">{overlay.height} px</span>
            </div>
            <input
              id="overlay-height"
              type="range"
              min={200}
              max={800}
              step={20}
              value={overlay.height}
              disabled={busy}
              onChange={(event) => editOverlay({ height: Number(event.target.value) })}
              onPointerUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onKeyUp={() => overlayDraft && saveOverlay(overlayDraft)}
              onBlur={() => overlayDraft && saveOverlay(overlayDraft)}
              className="mt-1 w-full accent-[#7cffb2]"
            />
          </div>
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
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">License</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              {view.license.state === "trial"
                ? `Trial: ${view.license.daysLeft} day${view.license.daysLeft === 1 ? "" : "s"} left. No account is needed; the key works offline.`
                : view.license.state === "licensed"
                  ? view.license.expiresAt === null
                    ? `Licensed to ${view.license.email} (lifetime).`
                    : `Licensed to ${view.license.email} until ${new Date(view.license.expiresAt).toLocaleDateString()}.`
                  : "The trial has ended. Listening and answers need a license key."}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              view.license.state === "licensed"
                ? "border-[#7cffb2]/40 text-[#7cffb2]"
                : view.license.state === "trial"
                  ? "border-amber-400/40 text-amber-300"
                  : "border-red-400/40 text-red-300"
            }`}
          >
            {view.license.state === "licensed" ? "Pro" : view.license.state === "trial" ? "Trial" : "Expired"}
          </span>
        </div>

        <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={activate}>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={licenseDraft}
            disabled={busy}
            onChange={(event) => setLicenseDraft(event.target.value)}
            placeholder="Paste an IC1… license key"
            aria-label="License key"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-[12px] outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={busy || !licenseDraft.trim()}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            Activate
          </button>
        </form>
        <p className="mt-2 text-[11px] text-zinc-600">
          The key is verified on this PC and never sent anywhere.
        </p>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Sync</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
              Writes an encrypted settings file into a folder your cloud drive already syncs. Only the
              CV, background, click-through and hotkeys are copied; API keys never are.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${
              sync.state === "error"
                ? "border-red-400/40 text-red-300"
                : sync.enabled
                  ? "border-[#7cffb2]/40 text-[#7cffb2]"
                  : "border-white/10 text-zinc-400"
            }`}
          >
            {!sync.enabled ? "Off" : sync.state === "error" ? "Error" : sync.state === "syncing" ? "Syncing…" : "On"}
          </span>
        </div>

        {sync.enabled ? (
          <div className="mt-4 space-y-3">
            <p className="break-all text-[12px] text-zinc-400">{sync.folder}</p>
            <p className="text-[11.5px] leading-relaxed text-zinc-500">
              {sync.state === "error"
                ? (sync.error ?? "Sync failed.")
                : sync.state === "syncing"
                  ? "Syncing…"
                  : sync.lastSyncedAt
                    ? `Last synced at ${new Date(sync.lastSyncedAt).toLocaleTimeString()}.`
                    : "Waiting for the first sync."}
            </p>
            {sync.conflict && (
              <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11.5px] leading-relaxed text-amber-200">
                Both copies changed, so this device's previous settings were kept in{" "}
                <span className="break-all font-mono">{sync.conflict}</span>.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={runSyncNow}
                disabled={syncBusy}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                {syncBusy ? "Syncing…" : "Sync now"}
              </button>
              <button
                type="button"
                onClick={turnOffSync}
                disabled={syncBusy}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                Turn off sync
              </button>
            </div>
          </div>
        ) : (
          <form className="mt-4 space-y-3" onSubmit={turnOnSync}>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={pickSyncFolder}
                disabled={syncBusy}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                Choose folder…
              </button>
              <span className="min-w-0 break-all text-[12px] text-zinc-400">
                {syncFolder ?? "No folder chosen"}
              </span>
            </div>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={syncPassphrase}
              disabled={syncBusy}
              onChange={(event) => setSyncPassphrase(event.target.value)}
              placeholder="Sync passphrase (8+ characters)"
              aria-label="Sync passphrase"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-zinc-600 focus:border-[#7cffb2]/60 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={syncBusy || !syncFolder || syncPassphrase.trim().length < 8}
              className="rounded-lg bg-[#7cffb2] px-3.5 py-2 text-[13px] font-semibold text-[#06110b] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Turn on sync
            </button>
            <p className="text-[11px] leading-relaxed text-zinc-600">
              Use the same passphrase on every device. It cannot be recovered; it is stored encrypted
              on this PC so you do not retype it.
            </p>
          </form>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">Privacy</h2>
        <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">
          While listening, the audio your PC plays is streamed to Deepgram for transcription. When a
          question is detected or you press Answer now, the last few transcript lines and your saved
          CV and background are sent to Groq for three bullets. With research on, Groq can search the
          web through Exa for public company and role facts; the app instructs it to keep queries to
          public topics and out of your name, contact details, CV and background. Nothing is recorded
          to disk. Transcripts and answers stay in memory and are cleared when you start a new
          session, panic-hide, or quit. Your CV and background are stored on this PC in the app's
          settings file, encrypted with the system credential store like the API keys. If sync is on,
          they are also written to your chosen folder encrypted with your passphrase. Practice answers
          are held in memory, sent to Deepgram for transcription and Groq for feedback, then only the
          transcript, scores and improvement are stored encrypted on this PC; practice audio is never
          saved and practice history is never synced.
        </p>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-sm font-semibold text-white">Support</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
          Copy a snapshot of the app version, platform, key presence, settings flags and error
          codes. It never includes keys, your CV, background, practice questions, transcripts or
          answers.
        </p>
        <button
          type="button"
          onClick={copyDiagnostics}
          disabled={busy}
          className="mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-40"
        >
          Copy diagnostics
        </button>
      </section>

      <footer className="mt-auto flex items-center justify-between text-[11px] text-zinc-600">
        <span>Interview Coach v{view.version}</span>
        <span>Local-first · no account</span>
      </footer>
    </div>
  );
}

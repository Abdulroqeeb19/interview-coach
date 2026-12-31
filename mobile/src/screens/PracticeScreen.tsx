import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  buildPracticeSession,
  buildPracticeTranscript,
  scorePracticeAnswer,
} from "../app/practice";
import type { AppSettings, AppStore } from "../app/store";
import { buildDeepgramUrl } from "../probe/deepgram-url";
import {
  addProbeListener,
  ensureProbePermissions,
  isProbeAvailable,
  startMic,
  stopProbe,
} from "../native/AudioProbe";
import { formatElapsed } from "../shared/format";
import {
  PRACTICE_QUESTIONS,
  PRACTICE_MAX_MS,
  isOverTarget,
  MAX_PRACTICE_QUESTION_CHARS,
} from "../shared/practice";
import type { ErrorInfo, PracticeSession } from "../shared/types";
import { colors, common } from "../ui/common";

type Props = {
  settings: AppSettings;
  store: AppStore;
  entitled: boolean;
  initialQuestion?: string;
  onOpenLicense: () => void;
  onHistoryChanged: (sessions: PracticeSession[]) => void;
  onRecordingChange: (recording: boolean) => void;
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function scoreLine(label: string, value: number): string {
  return `${label} ${value}/5`;
}

export function PracticeScreen({
  settings,
  store,
  entitled,
  initialQuestion,
  onOpenLicense,
  onHistoryChanged,
  onRecordingChange,
}: Props) {
  const [question, setQuestion] = useState(initialQuestion ?? PRACTICE_QUESTIONS[0]);
  const [phase, setPhase] = useState<"idle" | "recording" | "transcribing" | "scoring" | "done">(
    "idle",
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [finals, setFinals] = useState<string[]>([]);
  const [interim, setInterim] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [lastTake, setLastTake] = useState<{
    question: string;
    transcript: string;
    durationMs: number;
  } | null>(null);

  const finalsRef = useRef<string[]>([]);
  const interimRef = useRef("");
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const entitledRef = useRef(entitled);
  entitledRef.current = entitled;
  const storeRef = useRef(store);
  storeRef.current = store;
  const historyCbRef = useRef(onHistoryChanged);
  historyCbRef.current = onHistoryChanged;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const stopRef = useRef<() => Promise<void>>(async () => {});

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    onRecordingChange(phase === "recording");
  }, [phase, onRecordingChange]);

  useEffect(() => () => onRecordingChange(false), [onRecordingChange]);

  useEffect(() => {
    const remove = addProbeListener((event) => {
      if (event.type === "state") {
        if (event.state === "error") {
          setStatus(`Capture error: ${event.message ?? "unknown error"}`);
        }
        // The native side stopped capture (for example a Deepgram drop). Leave the
        // recording phase so the timer stops and the answer can still be scored.
        if ((event.state === "error" || event.state === "stopped") && phaseRef.current === "recording") {
          void stopRef.current();
        }
        return;
      }
      if (event.type !== "transcript") return;
      if (event.final) {
        finalsRef.current = [...finalsRef.current, event.text];
        setFinals(finalsRef.current);
        interimRef.current = "";
        setInterim("");
      } else {
        interimRef.current = event.text;
        setInterim(event.text);
      }
    });
    return () => {
      remove();
      clearTimer();
      void stopProbe().catch(() => {});
    };
  }, [clearTimer]);

  const reset = useCallback(() => {
    clearTimer();
    finalsRef.current = [];
    interimRef.current = "";
    startedAtRef.current = null;
    setFinals([]);
    setInterim("");
    setElapsedMs(0);
    setSession(null);
    setError(null);
    setStatus("");
    setLastTake(null);
    phaseRef.current = "idle";
    setPhase("idle");
  }, [clearTimer]);

  const startRecording = useCallback(async () => {
    const s = settingsRef.current;
    if (!question.trim()) {
      setError({ code: "practice-question", message: "Pick a practice question first.", hint: "" });
      return;
    }
    if (!isProbeAvailable()) {
      setError({
        code: "native-missing",
        message: "AudioProbe native module is not loaded in this build.",
        hint: "",
      });
      return;
    }
    if (!entitledRef.current) {
      setError({
        code: "license-required",
        message: "The trial has ended.",
        hint: "Enter a license key in the License tab to practice.",
      });
      return;
    }
    if (!s.deepgramKey) {
      setError({
        code: "no-deepgram-key",
        message: "No Deepgram key is saved.",
        hint: "Add a Deepgram key in Settings to transcribe practice answers.",
      });
      return;
    }
    if (!s.groqKey) {
      setError({
        code: "no-groq-key",
        message: "No Groq key is saved.",
        hint: "Add a Groq key in Settings to score practice answers.",
      });
      return;
    }
    reset();
    const granted = await ensureProbePermissions();
    if (!granted) {
      setError({
        code: "no-permission",
        message: "Microphone permission was denied.",
        hint: "Allow the microphone permission, then record again.",
      });
      return;
    }
    try {
      await startMic(buildDeepgramUrl(16_000), s.deepgramKey);
      startedAtRef.current = Date.now();
      phaseRef.current = "recording";
      setPhase("recording");
      timerRef.current = setInterval(() => {
        if (!startedAtRef.current) return;
        const elapsed = Date.now() - startedAtRef.current;
        setElapsedMs(elapsed);
        if (elapsed >= PRACTICE_MAX_MS) {
          setStatus("Recording stopped at the 5-minute limit.");
          void stopRef.current();
        }
      }, 250);
    } catch (e) {
      setError({ code: "mic-failed", message: `Could not start recording: ${messageOf(e)}`, hint: "" });
    }
  }, [question, reset]);

  const scoreTake = useCallback(
    async (take: { question: string; transcript: string; durationMs: number }) => {
      setError(null);
      setPhase("scoring");
      const result = await scorePracticeAnswer({
        question: take.question.trim(),
        answer: take.transcript,
        groqKey: settingsRef.current.groqKey,
        entitled: entitledRef.current,
      });
      if (!result.ok) {
        // Keep the take so the user can retry without speaking again.
        setLastTake(take);
        setError(result.error);
        setPhase("idle");
        return;
      }
      setLastTake(null);
      const next = buildPracticeSession(
        take.question,
        take.transcript,
        result.feedback,
        take.durationMs,
      );
      setSession(next);
      setPhase("done");
      try {
        const list = await storeRef.current.saveSession(next);
        historyCbRef.current(list);
      } catch {
        setError({
          code: "practice-save",
          message: "The feedback could not be saved to history.",
          hint: "Check storage space, then record the answer again.",
        });
      }
    },
    [],
  );

  const stopRecording = useCallback(async () => {
    if (phaseRef.current !== "recording") return;
    phaseRef.current = "transcribing";
    const startedAt = startedAtRef.current;
    const durationMs = startedAt ? Date.now() - startedAt : 0;
    clearTimer();
    setPhase("transcribing");
    try {
      await stopProbe();
    } catch {
      // The transcript already received is still usable.
    }
    const transcript = buildPracticeTranscript(finalsRef.current, interimRef.current);
    if (!transcript) {
      setError({
        code: "practice-no-speech",
        message: "No speech was found in the recording.",
        hint: "Check the microphone, then record the answer again.",
      });
      setPhase("idle");
      return;
    }
    await scoreTake({ question, transcript, durationMs });
  }, [clearTimer, question, scoreTake]);
  stopRef.current = stopRecording;

  const cancelRecording = useCallback(async () => {
    try {
      await stopProbe();
    } catch {
      // Nothing else to clean up.
    }
    reset();
  }, [reset]);

  const allQuestions = PRACTICE_QUESTIONS;
  const overTarget = isOverTarget(elapsedMs);

  return (
    <ScrollView contentContainerStyle={common.container}>
      <Text style={common.heading}>Practice question</Text>
      <View style={common.row}>
        {allQuestions.map((item) => (
          <Pressable
            key={item}
            style={[common.chip, question === item && common.chipActive]}
            onPress={() => {
              if (phase === "idle" || phase === "done") setQuestion(item);
            }}
            accessibilityRole="button"
            accessibilityState={{
              selected: question === item,
              disabled: phase !== "idle" && phase !== "done",
            }}
          >
            <Text style={[common.chipText, question === item && common.chipTextActive]}>
              {item}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={common.input}
        value={question}
        onChangeText={setQuestion}
        editable={phase === "idle" || phase === "done"}
        maxLength={MAX_PRACTICE_QUESTION_CHARS + 300}
        placeholder="Or type a question"
        accessibilityLabel="Practice question"
      />

      <View style={common.row}>
        {phase === "recording" ? (
          <>
            <Button title="Stop and score" onPress={stopRecording} />
            <Button title="Cancel" onPress={cancelRecording} />
          </>
        ) : (
          <Button
            title={phase === "done" ? "Record again" : phase === "idle" ? "Record answer" : "Working..."}
            onPress={startRecording}
            disabled={phase !== "idle" && phase !== "done"}
          />
        )}
        {session?.feedback.followUp ? (
          <Button
            title="Practice this follow-up"
            onPress={() => {
              setQuestion(session.feedback.followUp);
              reset();
            }}
          />
        ) : null}
      </View>

      {phase === "recording" ? (
        <>
          <Text style={[common.status, overTarget && { color: colors.amber, fontWeight: "600" }]}>
            Recording: {formatElapsed(elapsedMs)}{" "}
            {overTarget ? "(over the 2-minute target)" : "of 2:00 target"}
          </Text>
          <Text style={common.note}>
            Speak your answer. The phone transcribes it with Deepgram, then Groq scores it when
            you stop.
          </Text>
        </>
      ) : null}
      {phase === "transcribing" ? <Text style={common.status}>Transcribing...</Text> : null}
      {phase === "scoring" ? <Text style={common.status}>Scoring your answer...</Text> : null}
      {status ? (
        <Text style={common.status} accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
      {finals.length > 0 || interim ? (
        <View style={common.card}>
          <Text style={common.note}>Transcript</Text>
          {finals.map((line, index) => (
            <Text key={`${index}-${line}`} style={common.status}>
              {line}
            </Text>
          ))}
          {interim ? (
            <Text style={[common.note, { fontStyle: "italic" }]}>{interim}</Text>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <View style={common.card} accessibilityLiveRegion="polite">
          <Text style={common.error}>{error.message}</Text>
          {error.hint ? <Text style={common.note}>{error.hint}</Text> : null}
          {error.code === "license-required" ? (
            <Button title="Open License" onPress={onOpenLicense} />
          ) : null}
          {lastTake && phase === "idle" ? (
            <Button title="Retry scoring" onPress={() => void scoreTake(lastTake)} />
          ) : null}
        </View>
      ) : null}

      {session ? (
        <View style={common.card}>
          <Text style={common.label}>Scores</Text>
          <Text style={common.status}>
            {scoreLine("Clarity", session.feedback.scores.clarity)} |{" "}
            {scoreLine("Structure", session.feedback.scores.structure)} |{" "}
            {scoreLine("Evidence", session.feedback.scores.evidence)} |{" "}
            {scoreLine("Brevity", session.feedback.scores.brevity)}
          </Text>
          <Text style={common.label}>One change to make</Text>
          <Text style={common.status}>{session.feedback.improvement}</Text>
          {session.feedback.followUp ? (
            <>
              <Text style={common.label}>Follow-up question</Text>
              <Text style={common.status}>{session.feedback.followUp}</Text>
            </>
          ) : null}
          <Text style={common.label}>Your answer</Text>
          <Text style={common.status}>{session.answer}</Text>
          <Text style={common.note}>
            Length {formatElapsed(session.durationMs)}. Scores are AI feedback, not a hiring
            prediction.
          </Text>
        </View>
      ) : null}

      {!entitled ? (
        <View style={common.row}>
          <Text style={common.error}>The trial has ended. Practice needs a license key.</Text>
          <Button title="Open License" onPress={onOpenLicense} />
        </View>
      ) : null}
      <Text style={common.note}>
        Audio is streamed to Deepgram and never saved. Practice history is stored encrypted on
        this phone only.
      </Text>
    </ScrollView>
  );
}

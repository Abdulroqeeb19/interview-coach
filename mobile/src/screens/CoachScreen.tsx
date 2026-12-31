import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { generateAnswer, type AnswerResult } from "../app/answers";
import type { AppSettings } from "../app/store";
import { buildDeepgramUrl } from "../probe/deepgram-url";
import { looksLikeQuestion } from "../shared/questions";
import {
  addProbeListener,
  ensureProbePermissions,
  isProbeAvailable,
  startMic,
  startPlayback,
  stopProbe,
  type ProbeSource,
} from "../native/AudioProbe";
import { colors, common } from "../ui/common";

type Props = {
  settings: AppSettings;
  entitled: boolean;
  onOpenSettings: () => void;
  onOpenLicense: () => void;
  onCaptureChange: (capturing: boolean) => void;
};

const QUESTION_WAIT_MS = 900;
const MAX_CONTEXT_CHARS = 4_000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Rebuilds the question from recent transcript lines. A question split over two
 * lines is joined back together, starting at the most recent question-like line.
 */
function questionFromLines(lines: string[]): string {
  const tail = lines.map((line) => line.trim()).filter(Boolean).slice(-6);
  if (tail.length === 0) return "";
  let start = tail.length - 1;
  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const line = tail[i];
    if (line && looksLikeQuestion(line)) {
      start = i;
      break;
    }
  }
  return tail.slice(start).join(" ");
}

export function CoachScreen({
  settings,
  entitled,
  onOpenSettings,
  onOpenLicense,
  onCaptureChange,
}: Props) {
  const [source, setSource] = useState<ProbeSource>("mic");
  const [capturing, setCapturing] = useState(false);
  const [status, setStatus] = useState("Idle");
  const [levelDb, setLevelDb] = useState<number | null>(null);
  const [finals, setFinals] = useState<string[]>([]);
  const [interim, setInterim] = useState("");
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [thinking, setThinking] = useState(false);
  const [manualQuestion, setManualQuestion] = useState("");

  const finalsRef = useRef<string[]>([]);
  const interimRef = useRef("");
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const entitledRef = useRef(entitled);
  entitledRef.current = entitled;
  const requestRef = useRef(0);
  const questionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const answerY = useRef(0);

  const ask = useCallback(async (question: string, context: string) => {
    const s = settingsRef.current;
    const id = ++requestRef.current;
    setThinking(true);
    const result = await generateAnswer({
      question,
      context,
      cv: s.cv,
      groqKey: s.groqKey,
      entitled: entitledRef.current,
    });
    if (id !== requestRef.current) return;
    setThinking(false);
    setAnswer(result);
  }, []);

  const scheduleQuestion = useCallback(
    (line: string) => {
      if (questionTimer.current) clearTimeout(questionTimer.current);
      questionTimer.current = setTimeout(() => {
        questionTimer.current = null;
        const lines = [...finalsRef.current, interimRef.current];
        const context = lines.filter(Boolean).join(" ").slice(-MAX_CONTEXT_CHARS);
        void ask(questionFromLines(lines) || line, context);
      }, QUESTION_WAIT_MS);
    },
    [ask],
  );

  useEffect(() => {
    onCaptureChange(capturing);
  }, [capturing, onCaptureChange]);

  useEffect(() => () => onCaptureChange(false), [onCaptureChange]);

  useEffect(() => {
    if (thinking || answer) {
      scrollRef.current?.scrollTo({ y: Math.max(0, answerY.current - 16), animated: true });
    }
  }, [thinking, answer]);

  useEffect(() => {
    const remove = addProbeListener((event) => {
      if (event.type === "level") {
        setLevelDb(event.levelDb);
        return;
      }
      if (event.type === "state") {
        setStatus(`${event.state}${event.message ? `: ${event.message}` : ""}`);
        if (event.state === "stopped" || event.state === "error") setCapturing(false);
        return;
      }
      if (event.final) {
        const next = [...finalsRef.current, event.text].slice(-40);
        finalsRef.current = next;
        setFinals(next);
        interimRef.current = "";
        setInterim("");
        if (looksLikeQuestion(event.text)) scheduleQuestion(event.text);
      } else {
        interimRef.current = event.text;
        setInterim(event.text);
      }
    });
    return () => {
      remove();
      if (questionTimer.current) clearTimeout(questionTimer.current);
      requestRef.current += 1;
      void stopProbe().catch(() => {});
    };
  }, [scheduleQuestion]);

  const start = useCallback(async () => {
    const s = settingsRef.current;
    if (!isProbeAvailable()) {
      setStatus("AudioProbe native module is not loaded in this build.");
      return;
    }
    if (!s.deepgramKey) {
      setStatus("Paste a Deepgram key in Settings first.");
      return;
    }
    if (!s.groqKey) {
      setStatus("Paste a Groq key in Settings for answer bullets.");
      return;
    }
    if (!entitledRef.current) {
      setStatus("The trial has ended. Enter a license key to listen.");
      return;
    }
    finalsRef.current = [];
    interimRef.current = "";
    setFinals([]);
    setInterim("");
    setAnswer(null);
    setLevelDb(null);
    setThinking(false);
    requestRef.current += 1;
    const granted = await ensureProbePermissions();
    if (!granted) {
      setStatus("Microphone permission was denied.");
      return;
    }
    try {
      const url = buildDeepgramUrl(16_000);
      setCapturing(true);
      setStatus(source === "mic" ? "Starting microphone..." : "Waiting for consent dialog...");
      if (source === "mic") {
        await startMic(url, s.deepgramKey);
      } else {
        await startPlayback(url, s.deepgramKey);
      }
    } catch (error) {
      setCapturing(false);
      setStatus(`Start failed: ${messageOf(error)}`);
    }
  }, [source]);

  const stop = useCallback(async () => {
    if (questionTimer.current) {
      clearTimeout(questionTimer.current);
      questionTimer.current = null;
    }
    requestRef.current += 1;
    setCapturing(false);
    setThinking(false);
    try {
      await stopProbe();
      setStatus("Stopped");
    } catch (error) {
      setStatus(`Stop failed: ${messageOf(error)}`);
    }
  }, []);

  const answerNow = useCallback(() => {
    const typed = manualQuestion.trim();
    const lines = [...finalsRef.current, interimRef.current];
    const latest = lines.filter(Boolean);
    const question = typed || questionFromLines(lines);
    if (!question) {
      setStatus("Start listening and wait for the interviewer to ask something.");
      return;
    }
    const context = [...latest, typed].filter(Boolean).join(" ").slice(-MAX_CONTEXT_CHARS);
    void ask(question, context || question);
  }, [ask, manualQuestion]);

  return (
    <ScrollView ref={scrollRef} contentContainerStyle={common.container}>
      <Text style={common.heading}>Audio source</Text>
      <View style={common.row}>
        <Pressable
          disabled={capturing}
          style={[common.chip, source === "mic" && common.chipActive, capturing && { opacity: 0.5 }]}
          onPress={() => setSource("mic")}
          accessibilityRole="button"
          accessibilityState={{ selected: source === "mic", disabled: capturing }}
        >
          <Text style={[common.chipText, source === "mic" && common.chipTextActive]}>
            Microphone (your voice)
          </Text>
        </Pressable>
        <Pressable
          disabled={capturing}
          style={[
            common.chip,
            source === "playback" && common.chipActive,
            capturing && { opacity: 0.5 },
          ]}
          onPress={() => setSource("playback")}
          accessibilityRole="button"
          accessibilityState={{ selected: source === "playback", disabled: capturing }}
        >
          <Text style={[common.chipText, source === "playback" && common.chipTextActive]}>
            Other-app audio (Android 10+)
          </Text>
        </Pressable>
      </View>
      <Text style={common.note}>
        Other-app audio asks for screen-capture consent each time. Android blocks phone call
        audio, and many meeting apps block capture of their own audio. If capture is silent, put
        the call on speaker and pick Microphone.
      </Text>

      <View style={common.row}>
        <Button title="Start listening" onPress={start} disabled={capturing} />
        <Button title="Stop" onPress={stop} />
        <Button title="Answer now" onPress={answerNow} />
      </View>

      <Text style={common.status} accessibilityLiveRegion="polite">
        State: {status}
      </Text>
      <Text style={common.status}>
        Level: {levelDb === null ? "no reading yet" : `${levelDb.toFixed(1)} dBFS`}
      </Text>
      {!entitled ? (
        <View style={common.row}>
          <Text style={common.error}>The trial has ended. Answer bullets need a license key.</Text>
          <Button title="Open License" onPress={onOpenLicense} />
        </View>
      ) : null}

      <Text style={common.label}>Answer the latest question (optional typed override)</Text>
      <TextInput
        style={common.input}
        value={manualQuestion}
        onChangeText={setManualQuestion}
        placeholder="Type a question, then press Answer now"
        accessibilityLabel="Question to answer"
        autoCapitalize="sentences"
      />

      <View
        accessibilityLiveRegion="polite"
        onLayout={(event) => { answerY.current = event.nativeEvent.layout.y; }}
      >
        <Text style={common.heading}>Answer</Text>
        {thinking ? <Text style={common.note}>Thinking...</Text> : null}
      {answer && answer.ok ? (
        <View style={common.card}>
          <Text style={common.note}>Question: {answer.question}</Text>
          {answer.bullets.map((bullet, index) => (
            <Text key={`${index}-${bullet}`} style={common.bullet}>
              {"\u2022"} {bullet}
            </Text>
          ))}
        </View>
      ) : null}
      {answer && !answer.ok ? (
        <View style={common.card}>
          <Text style={common.error}>{answer.error.message}</Text>
          <Text style={common.note}>{answer.error.hint}</Text>
        </View>
      ) : null}
        {!answer && !thinking ? (
          <Text style={common.note}>
            Start listening. When a question is detected, three bullets appear here. This build
            shows all three at once, not word by word.
          </Text>
        ) : null}
      </View>

      <Text style={common.heading}>Transcript</Text>
      {finals.length === 0 && !interim ? <Text style={common.note}>No transcript yet.</Text> : null}
      {finals.map((line, index) => (
        <Text key={`${index}-${line}`} style={common.status}>
          {line}
        </Text>
      ))}
      {interim ? (
        <Text style={[common.note, { fontStyle: "italic" }]}>{interim}</Text>
      ) : null}

      {!settings.deepgramKey || !settings.groqKey ? (
        <View style={common.row}>
          <Text style={common.error}>Add your keys in Settings first.</Text>
          <Button title="Open Settings" onPress={onOpenSettings} />
        </View>
      ) : null}
      <Text style={[common.note, { marginTop: 8, color: colors.muted }]}>
        Keys and CV stay on this phone, encrypted with Android Keystore. Audio is streamed to
        Deepgram; transcript and audio are not saved.
      </Text>
    </ScrollView>
  );
}

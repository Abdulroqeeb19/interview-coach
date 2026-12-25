/**
 * Interview Coach Android: Phase 0 audio probe.
 * Checks two questions on a real phone:
 *  1. Does the microphone stream to Deepgram and return a transcript?
 *  2. Does AudioPlaybackCapture capture other apps' audio (media/game usage)?
 *
 * Microphone and playback capture are tested separately. Audio is recorded and sent
 * to Deepgram in Kotlin. This screen only shows events. The key stays in memory and is
 * never logged or saved.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { buildDeepgramUrl } from "./src/probe/deepgram-url";
import {
  addProbeListener,
  ensureProbePermissions,
  isProbeAvailable,
  ProbeEvent,
  ProbeSource,
  startMic,
  startPlayback,
  stopProbe,
} from "./src/native/AudioProbe";

type Line = { text: string; final: boolean };

export default function App() {
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState("Idle");
  const [source, setSource] = useState<ProbeSource | null>(null);
  const [levelDb, setLevelDb] = useState<number | null>(null);
  const [finals, setFinals] = useState<Line[]>([]);
  const [interim, setInterim] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const linesRef = useRef<Line[]>([]);

  const addEvent = useCallback((text: string) => {
    const stamp = new Date().toLocaleTimeString();
    setEvents((prev) => [`${stamp}  ${text}`, ...prev].slice(0, 40));
  }, []);

  useEffect(() => {
    const remove = addProbeListener((event: ProbeEvent) => {
      if (event.type === "state") {
        setSource(event.source);
        setStatus(
          `${event.state}${event.message ? `: ${event.message}` : ""} (${event.source === "mic" ? "microphone" : "other-app audio"})`,
        );
        addEvent(`state ${event.source} -> ${event.state}${event.message ? `: ${event.message}` : ""}`);
      } else if (event.type === "level") {
        setSource(event.source);
        setLevelDb(event.levelDb);
      } else if (event.type === "transcript") {
        if (event.final) {
          linesRef.current = [...linesRef.current, { text: event.text, final: true }];
          setFinals(linesRef.current);
          setInterim("");
          addEvent(`final: ${event.text}`);
        } else {
          setInterim(event.text);
        }
      }
    });
    return remove;
  }, [addEvent]);

  const ready = isProbeAvailable();

  const begin = useCallback(
    async (which: ProbeSource) => {
      const key = apiKey.trim();
      if (!key) {
        setStatus("Paste a Deepgram API key first.");
        return;
      }
      if (!ready) {
        setStatus("The AudioProbe native module is not loaded in this build.");
        return;
      }
      linesRef.current = [];
      setFinals([]);
      setInterim("");
      setLevelDb(null);
      const granted = await ensureProbePermissions();
      if (!granted) {
        setStatus("Microphone permission was denied.");
        return;
      }
      setSource(which);
      try {
        const url = buildDeepgramUrl(16_000);
        if (which === "mic") {
          setStatus("Starting microphone...");
          await startMic(url, apiKey);
        } else {
          setStatus("Waiting for consent dialog...");
          await startPlayback(url, apiKey);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setStatus(`Failed to start: ${message}`);
        addEvent(`start failed: ${message}`);
      }
    },
    [apiKey, ready, addEvent],
  );

  const stop = useCallback(async () => {
    try {
      await stopProbe();
      setStatus("Stopped");
    } catch (error) {
      setStatus(`Stop failed: ${String(error)}`);
    }
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Interview Coach: audio probe</Text>
        <Text style={styles.note}>
          The key is kept in memory only and is never logged. Transcript and audio stay in
          memory only. This is the Phase 0 risk test, not the full app.
        </Text>

        <Text style={styles.label}>Deepgram API key</Text>
        <TextInput
          style={styles.input}
          value={apiKey}
          onChangeText={setApiKey}
          placeholder="Paste Deepgram key"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />

        <View style={styles.row}>
          <Button title="Test microphone" onPress={() => begin("mic")} />
          <Button title="Test other-app audio" onPress={() => begin("playback")} />
          <Button title="Stop" onPress={stop} />
        </View>
        {!ready ? (
          <Text style={styles.error}>AudioProbe native module is not loaded.</Text>
        ) : null}

        <Text style={styles.status}>State: {status}</Text>
        <Text style={styles.status}>
          Source:{" "}
          {source === "mic"
            ? "microphone (your voice only)"
            : source === "playback"
              ? "this device's audio output (other apps; blocked by some apps, never phone calls)"
              : "none"}
        </Text>
        <Text style={styles.status}>
          Level: {levelDb === null ? "no reading yet" : `${levelDb.toFixed(1)} dBFS`}
        </Text>

        <Text style={styles.heading}>Transcript</Text>
        {finals.length === 0 && !interim ? (
          <Text style={styles.note}>No transcript yet.</Text>
        ) : null}
        {finals.map((line, index) => (
          <Text key={`${index}-${line.text}`} style={styles.finalLine}>
            {line.text}
          </Text>
        ))}
        {interim ? <Text style={styles.interimLine}>{interim}</Text> : null}

        <Text style={styles.heading}>Events</Text>
        {events.map((line, index) => (
          <Text key={`${index}-${line}`} style={styles.eventLine}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#ffffff" },
  container: { padding: 16, gap: 8 },
  title: { fontSize: 20, fontWeight: "700", color: "#111827" },
  heading: { fontSize: 16, fontWeight: "600", marginTop: 12, color: "#111827" },
  label: { fontSize: 13, color: "#374151", marginTop: 8 },
  note: { fontSize: 12, color: "#6b7280" },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: "#111827",
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  status: { fontSize: 13, color: "#111827" },
  error: { fontSize: 13, color: "#b91c1c" },
  finalLine: { fontSize: 13, color: "#111827" },
  interimLine: { fontSize: 13, color: "#6b7280", fontStyle: "italic" },
  eventLine: { fontSize: 11, color: "#4b5563" },
});

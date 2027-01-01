/**
 * Interview Coach Android.
 *
 * Tabs: Coach (live mic or other-app audio, transcript, answer bullets), Practice
 * (record, transcript, scores, follow-up), History, Settings and License.
 * Audio is recorded and sent to Deepgram in Kotlin. Keys, CV, license and practice
 * history are stored encrypted with Android Keystore on the phone.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { activateLicense, isEntitled, licenseStatus } from "./src/app/license";
import { createAppStore, type AppSettings, type AppStore, type SettingsPatch } from "./src/app/store";
import { isSecureStoreAvailable, nativeSecureStore } from "./src/native/SecureStore";
import { CoachScreen } from "./src/screens/CoachScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { LicenseScreen } from "./src/screens/LicenseScreen";
import { PracticeScreen } from "./src/screens/PracticeScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import type { PracticeSession } from "./src/shared/types";
import { colors } from "./src/ui/common";

type Tab = "coach" | "practice" | "history" | "settings" | "license";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "coach", label: "Coach" },
  { id: "practice", label: "Practice" },
  { id: "history", label: "History" },
  { id: "settings", label: "Settings" },
  { id: "license", label: "License" },
];

type ErrorBoundaryState = { message: string };

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { message: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.message) {
      return (
        <SafeAreaView style={styles.safe}>
          <View style={styles.center}>
            <Text style={styles.error}>Something went wrong.</Text>
            <Text style={styles.note}>{this.state.message}</Text>
            <Pressable
              style={styles.retry}
              onPress={() => this.setState({ message: "" })}
              accessibilityRole="button"
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

function AppInner() {
  const store: AppStore = useMemo(() => createAppStore(nativeSecureStore), []);
  const [tab, setTab] = useState<Tab>("coach");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [history, setHistory] = useState<PracticeSession[]>([]);
  const [loadError, setLoadError] = useState("");
  const [practiceSeed, setPracticeSeed] = useState<{ question: string; nonce: number }>({
    question: "",
    nonce: 0,
  });
  const practiceNonce = useRef(0);
  const [coachCapturing, setCoachCapturing] = useState(false);
  const [practiceRecording, setPracticeRecording] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isSecureStoreAvailable()) {
        setLoadError("SecureStore native module is not loaded in this build.");
        return;
      }
      try {
        const loaded = await store.load();
        const sessions = await store.history();
        if (cancelled) return;
        setSettings(loaded);
        setHistory(sessions);
      } catch (error) {
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const saveSettings = useCallback(
    async (patch: SettingsPatch) => {
      const next = await store.update(patch);
      setSettings(next);
    },
    [store],
  );

  const activate = useCallback(
    async (token: string) => {
      const trimmed = token.trim();
      activateLicense(trimmed);
      const next = await store.update({ licenseToken: trimmed });
      setSettings(next);
    },
    [store],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      try {
        setHistory(await store.deleteSession(id));
      } catch {
        // The list stays as it was if storage fails.
      }
    },
    [store],
  );

  const clearHistory = useCallback(async () => {
    try {
      setHistory(await store.clearHistory());
    } catch {
      // The list stays as it was if storage fails.
    }
  }, [store]);

  const openPracticeFollowUp = useCallback((question: string) => {
    practiceNonce.current += 1;
    setPracticeSeed({ question, nonce: practiceNonce.current });
    setTab("practice");
  }, []);

  const selectTab = useCallback(
    (next: Tab) => {
      if (next === tab) return;
      if (tab === "coach" && coachCapturing) {
        Alert.alert("Stop listening?", "If you leave Coach, listening stops.", [
          { text: "Cancel", style: "cancel" },
          { text: "Leave", style: "destructive", onPress: () => setTab(next) },
        ]);
        return;
      }
      if (tab === "practice" && practiceRecording) {
        Alert.alert("Leave recording?", "If you leave Practice, the recording is lost.", [
          { text: "Cancel", style: "cancel" },
          { text: "Leave", style: "destructive", onPress: () => setTab(next) },
        ]);
        return;
      }
      setTab(next);
    },
    [tab, coachCapturing, practiceRecording],
  );

  if (loadError) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.error}>{loadError}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!settings) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator />
          <Text style={styles.note}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const status = licenseStatus(settings.licenseToken, settings.trialStartedAt);
  const entitled = isEntitled(settings.licenseToken, settings.trialStartedAt);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Interview Coach</Text>
        <Pressable
          style={[styles.licensePill, status.state === "expired" && styles.licensePillWarn]}
          onPress={() => selectTab("license")}
          accessibilityRole="button"
          accessibilityLabel={
            status.state === "licensed"
              ? `Licensed: ${status.plan ?? "plan"}. Open License.`
              : status.state === "trial"
                ? `Trial: ${status.daysLeft} days left. Open License.`
                : "Trial ended. Open License."
          }
        >
          <Text style={[styles.licenseLine, status.state === "expired" && styles.licenseLineWarn]}>
            {status.state === "licensed"
              ? `Licensed: ${status.plan ?? "plan"}`
              : status.state === "trial"
                ? `Trial: ${status.daysLeft} days left`
                : "Trial ended - Open License"}
          </Text>
        </Pressable>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((item) => (
            <Pressable
              key={item.id}
              style={[styles.tab, tab === item.id && styles.tabActive]}
              onPress={() => selectTab(item.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === item.id }}
              accessibilityLabel={item.label}
            >
              <Text style={[styles.tabText, tab === item.id && styles.tabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.body}>
        {tab === "coach" ? (
          <CoachScreen
            settings={settings}
            entitled={entitled}
            onOpenSettings={() => selectTab("settings")}
            onOpenLicense={() => selectTab("license")}
            onCaptureChange={setCoachCapturing}
          />
        ) : null}
        {tab === "practice" ? (
          <PracticeScreen
            key={practiceSeed.nonce}
            settings={settings}
            store={store}
            entitled={entitled}
            initialQuestion={practiceSeed.question || undefined}
            onOpenLicense={() => selectTab("license")}
            onHistoryChanged={setHistory}
            onRecordingChange={setPracticeRecording}
          />
        ) : null}
        {tab === "history" ? (
          <HistoryScreen
            sessions={history}
            onDelete={deleteSession}
            onClear={clearHistory}
            onPracticeFollowUp={openPracticeFollowUp}
          />
        ) : null}
        {tab === "settings" ? <SettingsScreen settings={settings} onSave={saveSettings} /> : null}
        {tab === "license" ? (
          <LicenseScreen
            status={status}
            tokenSaved={settings.licenseToken.length > 0}
            onActivate={activate}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 20 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  licensePill: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: colors.soft,
  },
  licensePillWarn: { borderColor: colors.accent, backgroundColor: "#dbeafe" },
  licenseLine: { fontSize: 12, color: colors.muted },
  licenseLineWarn: { color: colors.accent, fontWeight: "600" },
  tabs: { paddingHorizontal: 12, gap: 6, paddingVertical: 6 },
  tab: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: colors.soft,
  },
  tabActive: { borderColor: colors.accent, backgroundColor: "#dbeafe" },
  tabText: { fontSize: 13, color: colors.text },
  tabTextActive: { color: colors.accent, fontWeight: "600" },
  body: { flex: 1 },
  note: { fontSize: 12, color: colors.muted },
  error: { fontSize: 14, color: colors.error },
  retry: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: { fontSize: 14, color: colors.accent, fontWeight: "600" },
});

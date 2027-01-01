import React, { useState } from "react";
import { Button, ScrollView, Text, TextInput, View } from "react-native";
import type { AppSettings, SettingsPatch } from "../app/store";
import { MAX_CV_CHARS } from "../shared/cv";
import { common } from "../ui/common";

type Props = {
  settings: AppSettings;
  onSave: (patch: SettingsPatch) => Promise<void>;
};

export function SettingsScreen({ settings, onSave }: Props) {
  const [deepgramKey, setDeepgramKey] = useState(settings.deepgramKey);
  const [groqKey, setGroqKey] = useState(settings.groqKey);
  const [cv, setCv] = useState(settings.cv);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setMessage("");
    try {
      await onSave({
        deepgramKey,
        groqKey,
        cv,
      });
      setMessage("Saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={common.container}>
      <Text style={common.heading}>API keys</Text>
      <Text style={common.label}>Deepgram API key (speech to text)</Text>
      <TextInput
        style={common.input}
        value={deepgramKey}
        onChangeText={setDeepgramKey}
        placeholder="Paste Deepgram key"
        accessibilityLabel="Deepgram API key"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      <Text style={common.label}>Groq API key (answers and practice scores)</Text>
      <TextInput
        style={common.input}
        value={groqKey}
        onChangeText={setGroqKey}
        placeholder="Paste Groq key"
        accessibilityLabel="Groq API key"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />

      <Text style={common.heading}>Your CV</Text>
      <Text style={common.note}>
        The CV is the main fact source for answer bullets. Paste the text here (up to{" "}
        {MAX_CV_CHARS} characters). File import for PDF or DOCX is not in this build yet.
      </Text>
      <TextInput
        style={[common.input, common.multiline]}
        value={cv}
        onChangeText={setCv}
        placeholder="Paste your CV text"
        accessibilityLabel="CV text"
        multiline
        autoCapitalize="sentences"
      />
      <View style={common.row}>
        <Button title={saving ? "Saving..." : "Save settings"} onPress={save} disabled={saving} />
      </View>
      {message ? (
        <Text
          style={message === "Saved." ? common.success : common.error}
          accessibilityLiveRegion="polite"
        >
          {message}
        </Text>
      ) : null}
      <Text style={common.note}>
        Keys and CV are stored encrypted with Android Keystore on this phone. They are never
        logged and never leave the phone except in the Deepgram and Groq requests you start.
      </Text>
    </ScrollView>
  );
}

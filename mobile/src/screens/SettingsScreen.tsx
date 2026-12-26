import React, { useState } from "react";
import { Button, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import type { AppSettings, SettingsPatch } from "../app/store";
import { MAX_CV_CHARS } from "../shared/cv";
import {
  MAX_CUSTOM_QUESTIONS,
  MAX_PRACTICE_QUESTION_CHARS,
  sanitizeCustomQuestions,
} from "../shared/practice";
import { common } from "../ui/common";

type Props = {
  settings: AppSettings;
  onSave: (patch: SettingsPatch) => Promise<void>;
};

export function SettingsScreen({ settings, onSave }: Props) {
  const [deepgramKey, setDeepgramKey] = useState(settings.deepgramKey);
  const [groqKey, setGroqKey] = useState(settings.groqKey);
  const [cv, setCv] = useState(settings.cv);
  const [profile, setProfile] = useState(settings.profile);
  const [webResearch, setWebResearch] = useState(settings.webResearch);
  const [customQuestions, setCustomQuestions] = useState(settings.customQuestions);
  const [newQuestion, setNewQuestion] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const addQuestion = () => {
    const next = sanitizeCustomQuestions([...customQuestions, newQuestion]);
    setCustomQuestions(next);
    setNewQuestion("");
    if (next.length >= MAX_CUSTOM_QUESTIONS) setMessage("Custom question list is full (20).");
  };

  const save = async () => {
    setSaving(true);
    setMessage("");
    try {
      await onSave({
        deepgramKey,
        groqKey,
        cv,
        profile,
        webResearch,
        customQuestions,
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
        multiline
        autoCapitalize="sentences"
      />
      <Text style={common.label}>Your background (optional fallback context)</Text>
      <TextInput
        style={[common.input, common.multiline]}
        value={profile}
        onChangeText={setProfile}
        placeholder="Short background, for example roles the CV misses"
        multiline
        autoCapitalize="sentences"
      />

      <Text style={common.heading}>Answer coach</Text>
      <View style={[common.row, { justifyContent: "space-between" }]}>
        <Text style={[common.status, { flex: 1 }]}>Research public facts on the web</Text>
        <Switch value={webResearch} onValueChange={setWebResearch} />
      </View>
      <Text style={common.note}>
        When on, Groq may search public company, role and product facts. The prompt keeps your
        name, contact details, CV and background out of search queries. Turn it off for local
        facts only.
      </Text>

      <Text style={common.heading}>Custom practice questions</Text>
      <Text style={common.note}>
        Up to {MAX_CUSTOM_QUESTIONS} questions, {MAX_PRACTICE_QUESTION_CHARS} characters each.
        These stay on this phone.
      </Text>
      {customQuestions.map((item) => (
        <View key={item} style={[common.row, { marginVertical: 2 }]}>
          <Text style={[common.status, { flex: 1 }]}>{item}</Text>
          <Pressable
            style={common.chip}
            onPress={() => setCustomQuestions(customQuestions.filter((entry) => entry !== item))}
          >
            <Text style={common.chipText}>Remove</Text>
          </Pressable>
        </View>
      ))}
      <View style={common.row}>
        <TextInput
          style={[common.input, { flex: 1 }]}
          value={newQuestion}
          onChangeText={setNewQuestion}
          placeholder="Add a custom question"
          maxLength={MAX_PRACTICE_QUESTION_CHARS}
        />
        <Button title="Add" onPress={addQuestion} />
      </View>

      <View style={common.row}>
        <Button title={saving ? "Saving..." : "Save settings"} onPress={save} disabled={saving} />
      </View>
      {message ? (
        <Text style={message === "Saved." ? common.success : common.error}>{message}</Text>
      ) : null}
      <Text style={common.note}>
        Keys, CV and background are stored encrypted with Android Keystore on this phone. They
        are never logged and never leave the phone except in the Deepgram and Groq requests you
        start.
      </Text>
    </ScrollView>
  );
}

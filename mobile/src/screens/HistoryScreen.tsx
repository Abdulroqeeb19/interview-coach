import React from "react";
import { Alert, Button, ScrollView, Text, View } from "react-native";
import { averageScore } from "../shared/practice";
import { formatElapsed } from "../shared/format";
import type { PracticeSession } from "../shared/types";
import { common } from "../ui/common";

type Props = {
  sessions: PracticeSession[];
  onDelete: (id: string) => void;
  onClear: () => void;
  onPracticeFollowUp: (question: string) => void;
};

function dateText(ms: number): string {
  return new Date(ms).toLocaleString();
}

function confirm(title: string, message: string, action: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onConfirm },
  ]);
}

export function HistoryScreen({ sessions, onDelete, onClear, onPracticeFollowUp }: Props) {
  return (
    <ScrollView contentContainerStyle={common.container}>
      <Text style={common.heading}>Practice history</Text>
      <Text style={common.note}>
        The newest 50 sessions are kept encrypted on this phone. History is never synced or sent
        anywhere.
      </Text>

      {sessions.length === 0 ? (
        <Text style={common.note}>No practice sessions yet.</Text>
      ) : (
        <View style={common.row}>
          <Button
            title="Clear all"
            onPress={() =>
              confirm(
                "Clear practice history?",
                "This removes all saved sessions from this phone. It cannot be undone.",
                "Clear all",
                onClear,
              )
            }
          />
        </View>
      )}

      {sessions.map((session) => (
        <View key={session.id} style={common.card}>
          <Text style={[common.status, { fontWeight: "600" }]}>{session.question}</Text>
          <Text style={common.note}>
            {dateText(session.createdAt)} | {formatElapsed(session.durationMs)} | average{" "}
            {averageScore(session.feedback).toFixed(1)}/5
          </Text>
          <Text style={common.status}>
            Clarity {session.feedback.scores.clarity} | Structure {session.feedback.scores.structure} |{" "}
            Evidence {session.feedback.scores.evidence} | Brevity {session.feedback.scores.brevity}
          </Text>
          <Text style={common.status}>Improvement: {session.feedback.improvement}</Text>
          {session.feedback.followUp ? (
            <Text style={common.note}>Follow-up: {session.feedback.followUp}</Text>
          ) : null}
          <Text style={common.note}>Answer: {session.answer}</Text>
          <View style={common.row}>
            {session.feedback.followUp ? (
              <Button
                title="Practice this follow-up"
                onPress={() => onPracticeFollowUp(session.feedback.followUp)}
              />
            ) : null}
            <Button
              title="Delete"
              onPress={() =>
                confirm(
                  "Delete this session?",
                  "This removes the session from this phone. It cannot be undone.",
                  "Delete",
                  () => onDelete(session.id),
                )
              }
            />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

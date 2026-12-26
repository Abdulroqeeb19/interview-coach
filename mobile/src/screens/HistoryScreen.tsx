import React from "react";
import { Button, ScrollView, Text, View } from "react-native";
import { averageScore, practiceTrend } from "../shared/practice";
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

export function HistoryScreen({ sessions, onDelete, onClear, onPracticeFollowUp }: Props) {
  const trend = practiceTrend(sessions);
  return (
    <ScrollView contentContainerStyle={common.container}>
      <Text style={common.heading}>Practice history</Text>
      <Text style={common.note}>
        The newest 50 sessions are kept encrypted on this phone. History is never synced or sent
        anywhere.
      </Text>

      {trend ? (
        <View style={common.card}>
          <Text style={common.label}>Recent average (newest {trend.count})</Text>
          <Text style={common.status}>
            Clarity {trend.scores.clarity.toFixed(1)} | Structure {trend.scores.structure.toFixed(1)} |{" "}
            Evidence {trend.scores.evidence.toFixed(1)} | Brevity {trend.scores.brevity.toFixed(1)}
          </Text>
          {trend.previousScores && trend.previousAverage !== null ? (
            <Text style={common.note}>
              Overall {trend.average.toFixed(2)} vs {trend.previousAverage.toFixed(2)} before (
              {trend.average >= trend.previousAverage ? "+" : ""}
              {(trend.average - trend.previousAverage).toFixed(2)})
            </Text>
          ) : null}
        </View>
      ) : null}

      {sessions.length === 0 ? (
        <Text style={common.note}>No practice sessions yet.</Text>
      ) : (
        <View style={common.row}>
          <Button title="Clear all" onPress={onClear} />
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
            <Button title="Delete" onPress={() => onDelete(session.id)} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

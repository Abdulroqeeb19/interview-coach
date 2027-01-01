import React, { useState } from "react";
import { Button, ScrollView, Text, TextInput, View } from "react-native";
import type { LicenseStatus } from "../shared/license";
import { common } from "../ui/common";

type Props = {
  status: LicenseStatus;
  tokenSaved: boolean;
  onActivate: (token: string) => Promise<void>;
};

function statusLines(status: LicenseStatus): string[] {
  if (status.state === "licensed") {
    const expiry =
      status.expiresAt === null
        ? "never expires"
        : `ends ${new Date(status.expiresAt).toLocaleDateString()} (${status.daysLeft} days left)`;
    return [
      `Licensed: ${status.plan ?? "plan"}`,
      status.email ?? "",
      expiry,
    ].filter(Boolean);
  }
  if (status.state === "trial") {
    const end = status.expiresAt ? new Date(status.expiresAt).toLocaleDateString() : "";
    return [`Trial: ${status.daysLeft} days left`, end ? `Trial ends ${end}` : ""].filter(Boolean);
  }
  return ["The 14-day trial has ended.", "Enter a license key to listen and practice."];
}

export function LicenseScreen({ status, tokenSaved, onActivate }: Props) {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const activate = async () => {
    setBusy(true);
    setMessage("");
    try {
      await onActivate(token);
      setOk(true);
      setMessage("License activated.");
      setToken("");
    } catch (error) {
      setOk(false);
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={common.container}>
      <Text style={common.heading}>License</Text>
      <View style={common.card}>
        {statusLines(status).map((line) => (
          <Text key={line} style={common.status}>
            {line}
          </Text>
        ))}
      </View>

      <Text style={common.label}>License key</Text>
      <TextInput
        style={[common.input, common.multiline]}
        value={token}
        onChangeText={setToken}
        placeholder="Paste an IC1... license key"
        accessibilityLabel="License key"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <View style={common.row}>
        <Button title={busy ? "Checking..." : "Activate license"} onPress={activate} disabled={busy} />
      </View>
      {message ? (
        <Text style={ok ? common.success : common.error} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}

      <Text style={common.note}>
        A new install starts a 14-day trial. The key is checked offline on this phone with an
        Ed25519 signature and stored encrypted with Android Keystore. There is no account and no
        device binding. One key works on any device, and clock changes can extend the trial.
        {tokenSaved ? " A license key is saved on this phone." : ""}
      </Text>
    </ScrollView>
  );
}

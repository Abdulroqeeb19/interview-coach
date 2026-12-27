import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  type Permission,
} from "react-native";

export type ProbeSource = "mic" | "playback";

export type ProbeEvent =
  | { type: "state"; source: ProbeSource; state: "connecting" | "listening" | "stopped" | "error"; message?: string }
  | { type: "transcript"; source: ProbeSource; text: string; final: boolean }
  | { type: "level"; source: ProbeSource; levelDb: number };

type AudioProbeNative = {
  startMic(url: string, apiKey: string): Promise<boolean>;
  startPlayback(url: string, apiKey: string): Promise<boolean>;
  stop(): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
};

const native = NativeModules.AudioProbe as AudioProbeNative | undefined;
const emitter = native ? new NativeEventEmitter(native as never) : null;

export function isProbeAvailable(): boolean {
  return native !== undefined;
}

function requireNative(): AudioProbeNative {
  if (!native) throw new Error("AudioProbe native module is not loaded.");
  return native;
}

/** Runtime permissions the probe needs. POST_NOTIFICATIONS only matters on Android 13+. */
export async function ensureProbePermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const permissions: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (Platform.Version >= 33) {
    permissions.push("android.permission.POST_NOTIFICATIONS" as Permission);
  }
  const results = await PermissionsAndroid.requestMultiple(permissions);
  return results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
}

export function startMic(url: string, apiKey: string): Promise<boolean> {
  return requireNative().startMic(url, apiKey);
}

/** Shows the system MediaProjection consent dialog before capture starts. Android 10+. */
export function startPlayback(url: string, apiKey: string): Promise<boolean> {
  return requireNative().startPlayback(url, apiKey);
}

export function stopProbe(): Promise<boolean> {
  return requireNative().stop();
}

export function addProbeListener(listener: (event: ProbeEvent) => void): () => void {
  if (!emitter) return () => {};
  const subscription = emitter.addListener("AudioProbeEvent", (event) =>
    listener(event as ProbeEvent),
  );
  return () => subscription.remove();
}

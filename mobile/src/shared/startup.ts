export type LaunchInfo = {
  /** The user's stored open-at-login preference. */
  enabled: boolean;
  argv: string[];
  platform: string;
  /** macOS reports whether the OS launched the app as a login item. */
  wasOpenedAtLogin: boolean;
};

/** A login launch stays in the tray, and only while the user still wants the app to start at login. */
export function shouldStartHidden({
  enabled,
  argv,
  platform,
  wasOpenedAtLogin,
}: LaunchInfo): boolean {
  if (!enabled) return false;
  return argv.includes("--hidden") || (platform === "darwin" && wasOpenedAtLogin);
}

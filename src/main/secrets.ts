import { safeStorage } from "electron";

/**
 * Windows uses the async DPAPI API. macOS uses Keychain through the sync API because the async
 * availability check can report true on an unsigned bundle and then fail at encrypt time.
 */
export async function encryptionAvailable(): Promise<boolean> {
  if (process.platform === "darwin") return safeStorage.isEncryptionAvailable();
  return safeStorage.isAsyncEncryptionAvailable();
}

export async function encrypt(value: string): Promise<string> {
  if (process.platform === "darwin") {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("macOS Keychain is unavailable.");
    return safeStorage.encryptString(value).toString("base64");
  }
  return (await safeStorage.encryptStringAsync(value)).toString("base64");
}

export async function decrypt(value: string): Promise<string> {
  if (process.platform === "darwin") {
    return safeStorage.decryptString(Buffer.from(value, "base64"));
  }
  return (await safeStorage.decryptStringAsync(Buffer.from(value, "base64"))).result;
}

import { NativeModules } from "react-native";

/** Small key-value store; production uses the Android Keystore backed native module. */
export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type SecureStoreNative = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<boolean>;
  removeItem(key: string): Promise<boolean>;
};

const native = NativeModules.SecureStore as SecureStoreNative | undefined;

export function isSecureStoreAvailable(): boolean {
  return native !== undefined;
}

export const nativeSecureStore: KeyValueStore = {
  async getItem(key) {
    if (!native) throw new Error("SecureStore native module is not loaded.");
    return native.getItem(key);
  },
  async setItem(key, value) {
    if (!native) throw new Error("SecureStore native module is not loaded.");
    await native.setItem(key, value);
  },
  async removeItem(key) {
    if (!native) throw new Error("SecureStore native module is not loaded.");
    await native.removeItem(key);
  },
};

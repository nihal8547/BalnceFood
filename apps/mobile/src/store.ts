import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** Encrypted storage on phones. The browser version is only for development. */
const web = Platform.OS === "web";
export const store = {
  get: async (k: string): Promise<string | null> => (web ? globalThis.localStorage?.getItem(k) ?? null : SecureStore.getItemAsync(k).catch(() => null)),
  set: async (k: string, v: string | null) => {
    if (web) return v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    // Some phones refuse for a moment just after a restart. Try once more, and never stop the app because of it.
    const put = () => (v === null ? SecureStore.deleteItemAsync(k) : SecureStore.setItemAsync(k, v));
    await put().catch(async () => { await new Promise((r) => setTimeout(r, 700)); await put().catch(() => null); });
  },
};

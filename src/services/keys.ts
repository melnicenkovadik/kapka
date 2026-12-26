import * as SecureStore from "expo-secure-store";
import { getSettings, updateSettings, type KeyInfo } from "@/db/settings";
import { VENDOR_MODELS } from "@/kapka-ai";

// TODO[GEMINI-BYOK]: the shared module can talk to Gemini; add "google" here once Google's API terms for consumer apps in the EEA are clear.
export const KEY_VENDORS = ["openai", "anthropic"] as const;
/** Anthropic is not offered until it has been run through the corpus of qa/ACTIONS-EVAL.md. Its code and a key saved earlier stay. */
export const SHOWN_VENDORS = ["openai"] as const satisfies readonly (typeof KEY_VENDORS)[number][];
export type KeyVendor = (typeof KEY_VENDORS)[number];
export const VENDOR_NAMES: Record<KeyVendor, string> = { openai: "OpenAI", anthropic: "Anthropic" };
export const isKeyVendor = (value: string | undefined): value is KeyVendor => KEY_VENDORS.some((vendor) => vendor === value);

const name = (vendor: KeyVendor): string => `kapka.key.${vendor}`;
/** Never leaves this phone: not in iCloud Keychain, not in a backup restored elsewhere. */
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const readKey = (vendor: KeyVendor): Promise<string | null> => SecureStore.getItemAsync(name(vendor), OPTIONS);

/** The settings keep only what the screen shows: the last four letters, the model and how the last call ended. */
export const patchKey = (vendor: KeyVendor, patch: Partial<KeyInfo>): void => {
  const { keys } = getSettings();
  updateSettings({ keys: { ...keys, [vendor]: { tail: "", model: VENDOR_MODELS[vendor][0].id, state: "works", consentAt: null, ...keys[vendor], ...patch } } });
};
export const saveKey = async (vendor: KeyVendor, key: string, state: KeyInfo["state"]): Promise<void> => {
  await SecureStore.setItemAsync(name(vendor), key, OPTIONS);
  patchKey(vendor, { tail: key.slice(-4), state });
};
export const deleteKey = async (vendor: KeyVendor): Promise<void> => {
  await SecureStore.deleteItemAsync(name(vendor), OPTIONS);
  const { keys, keyVendor, aiSource } = getSettings();
  updateSettings({ keys: { ...keys, [vendor]: undefined }, aiSource: aiSource === "key" && keyVendor === vendor ? "rules" : aiSource });
};
export const deleteAllKeys = async (): Promise<void> => {
  for (const vendor of KEY_VENDORS) await deleteKey(vendor);
};
/** iOS keeps the keychain when an app is removed. A key this installation knows nothing about must not lie there. */
export const dropOrphanKeys = async (): Promise<void> => {
  for (const vendor of KEY_VENDORS) if (getSettings().keys[vendor] === undefined) await SecureStore.deleteItemAsync(name(vendor), OPTIONS);
};

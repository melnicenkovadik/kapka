import { getRandomBytes } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import { subscribe, useLive, write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { forgetUnsent, hasUnsent, markEverything, nextPart, pruneChanges, settle } from "@/db/mirror";
import { i18n } from "@/i18n";
import { DAY } from "@/lib/dates";
import { api, ApiError } from "./api";
import type { Connection, LinkCode } from "./contract";
import { isPro } from "./entitlement";

/** Parked on 24 Dec 2026 (SPEC §19.1): the copy needs a server of ours. While this is off, nothing here runs. */
export const ASSISTANTS_ON: boolean = false;

/**
 * The copy of the notes that assistants work with. This phone stays the source of truth.
 * kv "mirror" exists while assistants are on: "new" until the whole first upload is through, then "on". The database triggers look at it too.
 * kv "mirrorLeaving" means that assistants are off here, but the server has not confirmed yet that the copy is erased.
 */
const DELAY_MS = 4000;
const NAME = "kapka.mirror";
/** Never leaves this phone other than to open the copy: not in iCloud Keychain, not in a backup restored elsewhere. */
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const readSecret = (): Promise<string | null> => SecureStore.getItemAsync(NAME, OPTIONS);

const isOn = (): boolean => kvGet("mirror") !== null;
const isLeaving = (): boolean => kvGet("mirrorLeaving") !== null;
export const useAssistants = (): { isOn: boolean; isLeaving: boolean; problem: string | null } => {
  const on = useLive(isOn);
  const leaving = useLive(isLeaving);
  const problem = useLive(getProblem);
  return { isOn: on, isLeaving: leaving, problem };
};

const getProblem = (): string | null => kvGet("problem:mirror");
/** WHY only when it differs: every write wakes the sync below, and a phone without internet would ask again and again. */
const setProblem = (code: string | null): void => {
  if (code !== getProblem()) write(() => (code === null ? kvDelete("problem:mirror") : kvSet("problem:mirror", code)));
};

/** One request at a time. An upload that is still on its way must not bring back a copy that was just erased. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T>(action: () => Promise<T>): Promise<T> => {
  const next = last.then(action, action);
  last = next.catch(() => undefined);
  return next;
};

const erase = async (): Promise<void> => {
  const secret = await readSecret();
  if (secret !== null) {
    await api.mirrorDelete(secret, i18n().tag);
    await SecureStore.deleteItemAsync(NAME, OPTIONS);
  }
  write(() => kvDelete("mirrorLeaving"));
};

const exchange = async (): Promise<void> => {
  const secret = await readSecret();
  if (secret === null) {
    // The database came from a backup of another phone, the secret did not.
    write(() => { kvDelete("mirror"); forgetUnsent(); });
    return;
  }
  let isFirst = kvGet("mirror") === "new";
  if (isFirst) markEverything();
  else write(() => pruneChanges(Date.now() - 30 * DAY));
  for (let goesOn = true; goesOn;) {
    const { part, sent, acked } = nextPart();
    const answer = await api.mirrorSync(secret, { ...part, reset: isFirst, locale: i18n().tag, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (!isOn()) return;
    write(() => {
      settle({ sent, acked }, answer.changes);
      if (!part.more) kvSet("mirror", "on");
    });
    isFirst = false;
    // Whatever has just arrived is confirmed at once.
    goesOn = part.more || answer.more || answer.changes.length > 0;
  }
};

const syncOnce = async (): Promise<void> => {
  try {
    // iOS keeps the keychain when an app is removed. The copy that such a secret opens belongs to nobody any more.
    if (isLeaving() || (!isOn() && (await readSecret()) !== null)) await erase();
    if (!isOn()) return setProblem(null);
    if (!isPro()) return setProblem("cloud_required");
    try {
      await exchange();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "mirror_not_found") throw error;
      // Nobody used the copy for a month and the server has dropped it. The person has not turned assistants off, so make it again.
      write(() => kvSet("mirror", "new"));
      await exchange();
    }
    setProblem(null);
  } catch (error) {
    console.warn("mirror", error);
    setProblem(error instanceof ApiError ? error.code : "failed");
  }
};
/** Sends what changed here and brings what assistants changed. Never throws: the reason stays for the screen. */
export const syncMirror = (): Promise<void> => inTurn(syncOnce);

/** After the person has agreed. Throws when the server cannot be reached. */
export const turnOnAssistants = (): Promise<void> =>
  inTurn(async () => {
    // An old copy has to go first, or the assistants connected to it would come back.
    if (isLeaving()) await erase();
    const secret = [...getRandomBytes(32)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    await SecureStore.setItemAsync(NAME, secret, OPTIONS);
    write(() => kvSet("mirror", "new"));
    try {
      await exchange();
      setProblem(null);
    } catch (error) {
      // Nothing half on: a part of the notes may already be there.
      stop();
      throw error;
    }
  });

const stop = (): void =>
  write(() => {
    kvDelete("mirror");
    kvDelete("problem:mirror");
    kvSet("mirrorLeaving", "1");
    forgetUnsent();
  });
/** Off here at once. The copy on the server is erased now, or as soon as there is internet. True when it is already gone. */
export const turnOffAssistants = async (): Promise<boolean> => {
  if (isOn()) stop();
  await syncMirror();
  return !isLeaving();
};

const withSecret = async <T>(action: (secret: string) => Promise<T>): Promise<T> => {
  const secret = await readSecret();
  if (secret === null) throw new ApiError("mirror_not_found", "There is no secret on this phone");
  return action(secret);
};
export const makeLinkCode = (): Promise<LinkCode> => withSecret((secret) => api.linkCode(secret, i18n().tag));
export const listConnections = (): Promise<Connection[]> => withSecret(async (secret) => (await api.connections(secret, i18n().tag)).connections);
export const disconnect = (id: string): Promise<{ ok: true }> => withSecret((secret) => api.disconnect(secret, id, i18n().tag));

/** Runs at the start, on return to the app and a few seconds after an edit. */
export const startMirror = (): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pull = (): void => void syncMirror();
  pull();
  const stopWatching = subscribe(() => {
    if (!isOn() || !hasUnsent()) return;
    clearTimeout(timer);
    timer = setTimeout(pull, DELAY_MS);
  });
  const state = AppState.addEventListener("change", (next) => { if (next === "active") pull(); });
  return () => {
    clearTimeout(timer);
    stopWatching();
    state.remove();
  };
};

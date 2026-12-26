import { kapkaNative } from "@modules/kapka-native";
import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { getSettings, updateSettings } from "@/db/settings";
import { addSample, findModel, minutesLeft, missingSpace, PHONE_MODELS, recommended, type PhoneModel, type Sample } from "@/lib/phone-models";
import { i18n } from "@/i18n";
import { showProblem, toast } from "@/ui/toast";
import { forgetEngine, mendEngine } from "./engine-fuse";
import { askNotifications, notifyNow } from "./notifications";
import { canRun } from "./phone-fit";
import { downloadSpeechPack } from "./phone-speech";

/** "address": nobody gave the file. "broken": it came, and it is not the same file. "other": all the rest. */
export type DownloadProblem = "address" | "broken" | "other";
type Step = { at: "downloading" | "checking" } | { at: "waiting"; isOffline: boolean } | { at: "failed"; why: DownloadProblem } | { at: "noSpace"; missing: number };
export type ModelState = { at: "none" | "ready" | "unfit" } | { at: "paused"; have: number } | (Step & { have: number });
export type ModelItem = { model: PhoneModel; state: ModelState };
type Snapshot = { items: ModelItem[]; free: number; best: PhoneModel | null; isBestHere: boolean; /** Of the model that downloads now, by its real speed. Null: not known yet. */ minutes: number | null };

/** The model that "Tidy up" needs, or null when this phone cannot run it. */
export const tidyModel: PhoneModel | null = PHONE_MODELS.find((model) => model.isSmall !== true && canRun(model)) ?? null;

const folder = new Directory(Paths.document, "models");
const ensure = (): Directory => {
  if (!folder.exists) {
    folder.create({ intermediates: true });
    kapkaNative?.excludeFromBackup(folder.uri);
  }
  return folder;
};
const fileOf = (model: PhoneModel): File => new File(folder, `${model.id}.gguf`);
/** Grows piece by piece (see ModelFetcher.swift), so a pause, a lost connection or a closed app costs little. */
const partOf = (model: PhoneModel): File => new File(folder, `${model.id}.part`);
const sizeOf = (file: File): number => (file.exists ? file.size : 0);
/** With the pieces that wait for their turn. */
const haveOf = (model: PhoneModel): number => kapkaNative?.modelFetched(model.id) ?? 0;
const drop = (file: File): void => { if (file.exists) file.delete(); };

const steps = new Map<string, Step>();
const stops = new Map<string, AbortController>();
const watchers = new Set<() => void>();

const stateOf = (model: PhoneModel, arrived: number): ModelState => {
  if (fileOf(model).exists) return { at: "ready" };
  if (!canRun(model)) return { at: "unfit" };
  const have = haveOf(model);
  const step = steps.get(model.id);
  if (step !== undefined) return { ...step, have: Math.max(have, arrived) };
  return have > 0 ? { at: "paused", have } : { at: "none" };
};
const flying: Record<string, number> = {};
let samples: Sample[] = [];
/** The lightest one this phone can run: the one to make room for when nothing fits. */
export const wantedModel = (): PhoneModel | null => PHONE_MODELS.find(canRun) ?? null;
/** How much to free before anything can be downloaded, or 0. Asked before the free days start, so they are not lost. */
export const spaceToFree = (): number => {
  const wanted = wantedModel();
  return bestModel() !== null || wanted === null ? 0 : missingSpace(wanted, haveOf(wanted), Paths.availableDiskSpace);
};
export const bestModel = (): PhoneModel | null =>
  recommended(kapkaNative?.memoryBytes ?? 0, Paths.availableDiskSpace, (model) => (fileOf(model).exists ? model.bytes : haveOf(model)));
const read = (): Snapshot => {
  const best = bestModel();
  const total = PHONE_MODELS.find(({ id }) => steps.get(id)?.at === "downloading")?.bytes;
  return { items: PHONE_MODELS.map((model) => ({ model, state: stateOf(model, flying[model.id] ?? 0) })), free: Paths.availableDiskSpace, best, isBestHere: best !== null && fileOf(best).exists, minutes: total === undefined ? null : minutesLeft(samples, total) };
};
let snapshot: Snapshot | null = null;
const tell = (): void => {
  snapshot = read();
  watchers.forEach((watcher) => watcher());
};
export const usePhoneModels = (): Snapshot =>
  useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => (snapshot ??= read()));

/** Some model is on its way, even if the download is paused. */
export const isModelComing = (): boolean => (snapshot ??= read()).items.some(({ state }) => "have" in state);

/** The chosen model, when its file is really here. */
export const activePhoneModel = (id: string | null = getSettings().phoneModel): PhoneModel | null => {
  const model = findModel(id);
  return model !== undefined && canRun(model) && fileOf(model).exists ? model : null;
};
/** The model that answers, or the one that will: on its way already, or what one tap would bring to this phone as it is now. Null: none would. */
export const modelToCome = (id?: string | null): PhoneModel | null => {
  const active = activePhoneModel(id);
  if (active !== null) return active;
  const coming = (snapshot ??= read()).items.find(({ state }) => "have" in state && state.at !== "noSpace");
  return coming?.model ?? bestModel();
};
/** How much to free before the model of "Tidy up" can come, or 0. */
export const spaceForTidy = (): number =>
  tidyModel === null || fileOf(tidyModel).exists ? 0 : missingSpace(tidyModel, haveOf(tidyModel), Paths.availableDiskSpace);
export const modelPath = (model: PhoneModel): string => fileOf(model).uri;

// What was half way is counted a moment after a pause, when iOS gives it back.
kapkaNative?.addListener("onModelFetch", ({ state }) => { if (state === "paused") tell(); });

/** `isSilent`: it was not an answer, the time was over. */
class DownloadFailed extends Error { constructor(readonly why: DownloadProblem, message: string, readonly isSilent = false) { super(message); } }
/** Looks every 3 seconds. After a minute without one new byte, with the internet there, nothing is coming: iOS itself would wait for days. */
const LOOK_MS = 3000;
const PATIENCE = 20;
/** Which address to begin with. After a silent one or a damaged file it is another. */
const starts = new Map<string, number>();
const addresses = (model: PhoneModel): string[] => {
  const start = (starts.get(model.id) ?? 0) % model.urls.length;
  return [...model.urls.slice(start), ...model.urls.slice(0, start)];
};
const another = (model: PhoneModel): void => { starts.set(model.id, (starts.get(model.id) ?? 0) + 1); };

/** iOS downloads by itself, from the next address when one fails; this only follows along and tells the screens. */
const fetchFile = (model: PhoneModel, mayUseMobile: boolean, signal: AbortSignal, set: (step: Step) => void): Promise<void> => {
  const native = kapkaNative;
  if (native === null) return Promise.reject(new Error("No native module"));
  samples = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let listener: { remove(): void } | undefined;
  return new Promise<void>((resolve, reject) => {
    let last = -1;
    let quiet = 0;
    const look = (): void => {
      if (sizeOf(partOf(model)) >= model.bytes) return resolve();
      const network = native.networkKind();
      const isWaiting = network === "none" || (network === "cellular" && !mayUseMobile);
      set(isWaiting ? { at: "waiting", isOffline: network === "none" } : { at: "downloading" });
      const have = Math.max(flying[model.id] ?? 0, haveOf(model));
      if (isWaiting || have !== last) quiet = 0;
      last = have;
      if (isWaiting) samples = [];
    };
    const watch = (): void => {
      quiet += 1;
      look();
      if (quiet < PATIENCE) return;
      another(model);
      native.stopModelFetch(model.id, false);
      reject(new DownloadFailed("address", "No answer", true));
    };
    listener = native.addListener("onModelFetch", ({ id, state, have }) => {
      if (id !== model.id) return;
      flying[model.id] = have;
      samples = addSample(samples, { at: Date.now(), have });
      if (state === "failed") reject(new DownloadFailed("address", "The download failed"));
      else look();
    });
    signal.addEventListener("abort", () => resolve());
    native.startModelFetch(model.id, addresses(model), model.bytes, mayUseMobile);
    timer = setInterval(watch, LOOK_MS);
    look();
  }).finally(() => { clearInterval(timer); listener?.remove(); delete flying[model.id]; });
};

const downloadOnce = async (model: PhoneModel, mayUseMobile: boolean, signal: AbortSignal): Promise<Step | null> => {
  const set = (step: Step): void => { steps.set(model.id, step); tell(); };
  const missing = missingSpace(model, haveOf(model), Paths.availableDiskSpace);
  if (missing > 0) return { at: "noSpace", missing };
  await fetchFile(model, mayUseMobile, signal, set);
  if (signal.aborted) return null;
  set({ at: "checking" });
  const part = partOf(model);
  const sum = await kapkaNative?.sha256(part.uri);
  if (signal.aborted) return null;
  if (sum !== model.sha256) {
    part.delete();
    another(model);
    throw new DownloadFailed("broken", `${model.name}: the file does not match its checksum`);
  }
  part.moveSync(fileOf(model));
  return null;
};
/** An address that says "no" is left by the native side itself. One that says nothing, or gives a damaged file, is seen only here. */
const download = async (model: PhoneModel, mayUseMobile: boolean, signal: AbortSignal): Promise<Step | null> => {
  for (let left = model.urls.length - 1; ; left -= 1) {
    try {
      return await downloadOnce(model, mayUseMobile, signal);
    } catch (error) {
      // The whole file for the second time is not taken with paid mobile data without asking.
      const mayGoOn = error instanceof DownloadFailed && (error.isSilent || (error.why === "broken" && !mayUseMobile));
      if (!mayGoOn || left === 0 || signal.aborted) throw error;
      console.warn("model", model.id, error);
    }
  }
};

/**
 * `mayUseMobile`: the person agreed to pay for it with mobile data.
 * `isForUse`: they came here to choose a source, so the first model that arrives starts working by itself.
 * `isOneTap`: they only asked for AI on the phone, so it starts working whatever was there, and what it replaces goes away.
 */
type Wish = { mayUseMobile?: boolean; isForUse?: boolean; isOneTap?: boolean };
/** Written down, so that a download survives a closed app. */
const WISHES = "modelWishes";
const wishes = (): Record<string, Wish> => JSON.parse(kvGet(WISHES) ?? "{}") as Record<string, Wish>;
const remember = (id: string, wish: Wish | null): void => {
  const { [id]: _, ...rest } = wishes();
  const next = wish === null ? rest : { ...rest, [id]: wish };
  write(() => (Object.keys(next).length === 0 ? kvDelete(WISHES) : kvSet(WISHES, JSON.stringify(next))));
};

/** Home celebrates the model once: nothing jumps out during a recording or inside a note. `seenAt`: when it was first on the screen. */
type Arrival = { seenAt: number | null };
const ARRIVAL = "modelArrival";
export const getArrival = (): Arrival | null => { const raw = kvGet(ARRIVAL); return raw === null ? null : (JSON.parse(raw) as Arrival); };
export const seeArrival = (): void => write(() => kvSet(ARRIVAL, JSON.stringify({ seenAt: Date.now() } satisfies Arrival)));
export const closeArrival = (): void => write(() => kvDelete(ARRIVAL));

const arrived = (model: PhoneModel, { isForUse = false, isOneTap = false }: Wish): void => {
  const { t } = i18n();
  const before = activePhoneModel();
  // Turned off while it was on its way: it is here for the switch in Settings and does not start by itself.
  const isOff = getSettings().aiBefore !== null;
  // "model" with no model yet is a wish too: it holds through a pause and a closed app.
  const isInUse = !isOff && (isOneTap || (before === null && (isForUse || getSettings().aiSource === "model")));
  if (isInUse) activateModel(model);
  else if (isOff) updateSettings({ phoneModel: model.id });
  if (isOneTap && before !== null && before.id !== model.id) deleteModel(before);
  const text = t("modelArrived", { name: t(`strength_${model.strength}`) });
  if (isInUse) write(() => kvSet(ARRIVAL, JSON.stringify({ seenAt: null } satisfies Arrival)));
  else if (AppState.currentState === "active") toast(text);
  if (AppState.currentState !== "active") void notifyNow(t("phoneAiReady"), isInUse ? t("sortsNow") : text);
};

/** What was asked before a pause still holds after it. */
const paused = new Map<string, Wish>();
export const startDownload = (model: PhoneModel, asked: Wish = {}): void => {
  // Until it arrives notes go through the internet, with a yes, or wait. A key that works goes on working.
  if ((asked.isOneTap === true || asked.isForUse === true) && getSettings().aiSource !== "key") updateSettings({ aiSource: "model" });
  begin(model, asked);
};
const begin = (model: PhoneModel, asked: Wish): void => {
  if (stops.has(model.id)) return;
  const wish = { ...paused.get(model.id), ...asked };
  ensure();
  remember(model.id, wish);
  const stop = new AbortController();
  stops.set(model.id, stop);
  download(model, wish.mayUseMobile === true, stop.signal)
    .catch((error: unknown): Step => {
      console.warn("model", model.id, error);
      const missing = missingSpace(model, haveOf(model), Paths.availableDiskSpace);
      return missing > 0 ? { at: "noSpace", missing } : { at: "failed", why: error instanceof DownloadFailed ? error.why : "other" };
    })
    .then((step) => {
      // A newer download of the same model owns the state now.
      if (stops.get(model.id) !== stop) return;
      stops.delete(model.id);
      if (step === null) steps.delete(model.id);
      else steps.set(model.id, step);
      if (step?.at !== "noSpace") remember(model.id, null);
      // "Try again" on whatever page still means what was asked at first.
      if (step?.at === "failed") paused.set(model.id, wish);
      tell();
      if (fileOf(model).exists) arrived(model, wish);
    })
    .catch(showProblem);
};
/** Models of earlier builds that are not offered any more would only take space. Whoever used one gets the recommended one instead. */
const forgetOldModels = (): void => {
  if (folder.exists) folder.list().filter((item) => !PHONE_MODELS.some(({ id }) => item.name.startsWith(`${id}.`))).forEach((item) => item.delete());
  const { phoneModel, aiSource } = getSettings();
  if (phoneModel === null || findModel(phoneModel) !== undefined) return;
  updateSettings({ phoneModel: null, ...(aiSource === "model" ? { aiSource: "rules" as const } : {}) });
  const best = bestModel();
  if (aiSource === "model" && best !== null) startDownload(best, { isOneTap: true });
};
/** Goes on with what was on its way when the app was closed. */
export const resumeDownloads = (): void => {
  forgetOldModels();
  for (const [id, wish] of Object.entries(wishes())) {
    const model = findModel(id);
    if (model === undefined || fileOf(model).exists) remember(id, null);
    // Turned off meanwhile: the file still comes, for the switch in Settings.
    else (getSettings().aiBefore === null ? startDownload : begin)(model, wish);
  }
};
export const pauseDownload = (model: PhoneModel): void => {
  kapkaNative?.stopModelFetch(model.id, false);
  stops.get(model.id)?.abort();
  stops.delete(model.id);
  steps.delete(model.id);
  delete flying[model.id];
  paused.set(model.id, wishes()[model.id] ?? {});
  remember(model.id, null);
  tell();
};
/** The one button for people who do not want to choose. The small speech pack comes along: it takes over when iOS cannot hear. */
export const turnOnPhoneAi = (): void => {
  const active = activePhoneModel();
  const best = bestModel();
  if (active !== null) return activateModel(active);
  if (best === null) return;
  void downloadSpeechPack();
  askNotifications().catch(showProblem);
  if (fileOf(best).exists) activateModel(best);
  else startDownload(best, { isOneTap: true });
};
/** Also cancels a download. Returns true when the model was in use and the rules took over. */
export const deleteModel = (model: PhoneModel): boolean => {
  // WHY before the pause: a pause asks iOS to keep what is half way, and that would stay on the phone for nothing.
  kapkaNative?.stopModelFetch(model.id, true);
  if (stops.has(model.id) || steps.has(model.id)) pauseDownload(model);
  paused.delete(model.id);
  [fileOf(model), partOf(model)].forEach(drop);
  forgetEngine(model.id);
  tell();
  const { aiSource, phoneModel } = getSettings();
  const isInUse = phoneModel === model.id;
  // Cancelled on its way, with no other to work instead: AI is off, not "on, but nothing works".
  if (!isInUse && (aiSource !== "model" || activePhoneModel() !== null)) return false;
  updateSettings({ ...(isInUse ? { phoneModel: null } : {}), ...(aiSource === "model" ? { aiSource: "rules" as const } : {}) });
  return isInUse && aiSource === "model";
};
/** Also "Try again" for a model that did not work. */
export const activateModel = (model: PhoneModel): void => {
  mendEngine(model.id);
  updateSettings({ phoneModel: model.id, aiSource: "model" });
};
/** For a model that does not work on this phone. */
export const lighterThan = (model: PhoneModel): PhoneModel | null => PHONE_MODELS.findLast((other) => other.strength < model.strength && canRun(other)) ?? null;
export const switchTo = (model: PhoneModel, from: PhoneModel): void => {
  if (fileOf(model).exists) return activateModel(model);
  // The one that does not work makes room when both do not fit.
  if (missingSpace(model, haveOf(model), Paths.availableDiskSpace) > 0) deleteModel(from);
  startDownload(model, { isOneTap: true });
};
export const downloadAgain = (model: PhoneModel): void => {
  deleteModel(model);
  startDownload(model, { isOneTap: true });
};

import { kapkaAsr, MODELS } from "@modules/kapka-asr";
import { kapkaNative } from "@modules/kapka-native";
import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { getSettings, updateSettings } from "@/db/settings";

/** The speech pack: the recogniser itself and the small file that finds speech in the sound. One does not work without the other. */
const NEEDED = [MODELS["en-ru-uk"], MODELS.silero_vad] as const;
/** And the file that hears which language is spoken. WHY apart: a pack downloaded before it works without it, in the language of the app. */
const FILES = [...NEEDED, MODELS.tinylid] as const;
export const SPEECH_PACK_BYTES = FILES.reduce((sum, file) => sum + file.bytes, 0);
/** While unpacking, the download and the unpacked file are on the phone together. */
const SPACE = FILES.reduce((sum, file) => sum + file.bytes + file.rawBytes, 0);

export type SpeechPack = { at: "none" | "ready" | "failed" | "noSpace" } | { at: "downloading"; have: number };

const folder = new Directory(Paths.document, "speech");
const packed = (file: (typeof FILES)[number]): File => new File(folder, file.fileName);
const raw = (file: (typeof FILES)[number]): File => new File(folder, file.fileName.replace(/\.gz$/, ""));
const isHere = (file: (typeof FILES)[number]): boolean => raw(file).exists && raw(file).size === file.rawBytes;

// TODO[ASR-ANDROID]: the module is iOS only, so Android is not offered this engine yet.
export const canHavePhoneSpeech = kapkaAsr !== null && kapkaNative !== null;

const read = (): SpeechPack => ({ at: canHavePhoneSpeech && NEEDED.every(isHere) ? "ready" : "none" });
let state: SpeechPack | null = null;
let stop: AbortController | null = null;
const watchers = new Set<() => void>();
const set = (next: SpeechPack): void => {
  state = next;
  watchers.forEach((watcher) => watcher());
};
const now = (): SpeechPack => (state ??= read());
export const useSpeechPack = (): SpeechPack => useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, now);

export const isPackLanguage = (locale: string): boolean => canHavePhoneSpeech && MODELS["en-ru-uk"].languages.some((language) => language === locale.slice(0, 2));
/** Kapka's own engine, with its files here, for a language it knows. */
export const canPhoneHear = (locale: string): boolean =>
  now().at === "ready" && isPackLanguage(locale);

/** From the first address that gives the right file. */
const fetchFrom = async (file: (typeof FILES)[number], target: File, signal: AbortSignal, tell: (bytes: number) => void): Promise<void> => {
  const { fileName, urls } = file;
  const sums: readonly (string | undefined)[] = [file.sha256, ...("repacked" in file ? [file.repacked.sha256] : [])];
  let last: unknown;
  for (const url of urls) {
    try {
      await File.downloadFileAsync(url, target, { idempotent: true, signal, onProgress: ({ bytesWritten }) => { if (!signal.aborted) tell(bytesWritten); } });
      if (sums.includes(await kapkaNative?.sha256(target.uri))) return;
      target.delete();
      last = new Error(`${fileName} does not match its checksum`);
    } catch (error) {
      if (signal.aborted) throw error;
      last = error;
    }
  }
  throw last;
};

/** Resolves true when the pack is ready. The files are small, so a broken download simply starts over. */
export const downloadSpeechPack = async (): Promise<boolean> => {
  if (stop !== null || kapkaAsr === null || kapkaNative === null) return false;
  if (Paths.availableDiskSpace < SPACE) {
    set({ at: "noSpace" });
    return false;
  }
  const mine = new AbortController();
  stop = mine;
  set({ at: "downloading", have: 0 });
  try {
    if (!folder.exists) folder.create({ intermediates: true });
    kapkaNative.excludeFromBackup(folder.uri);
    let before = 0;
    for (const file of FILES) {
      if (!isHere(file)) {
        const start = before;
        const target = packed(file);
        await fetchFrom(file, target, mine.signal, (bytes) => set({ at: "downloading", have: start + bytes }));
        await kapkaAsr.unpackModel(target.uri);
        target.delete();
      }
      before += file.bytes;
    }
    if (mine.signal.aborted) return false;
    set(read());
    return now().at === "ready";
  } catch (error) {
    if (mine.signal.aborted) return false;
    console.warn("speech pack", error);
    set({ at: "failed" });
    return false;
  } finally {
    if (stop === mine) stop = null;
  }
};

/** Also cancels a download. The system recogniser takes over. */
export const deleteSpeechPack = (): void => {
  stop?.abort();
  stop = null;
  if (folder.exists) folder.delete();
  if (getSettings().speechEngine === "phone") updateSettings({ speechEngine: "system" });
  set(read());
};

export const speechModelUri = (): string => raw(MODELS["en-ru-uk"]).uri;

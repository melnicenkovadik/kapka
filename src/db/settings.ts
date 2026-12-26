import type { Lang } from "@/i18n/langs";
import { useLive, write } from "./client";
import { kvGet, kvSet } from "./kv";

export type StyleId = "a" | "b" | "c";
/** "style" follows the look of the app. */
export type SlimeColor = "style" | StyleId | "honey";
/** Where the thinking happens. "rules" means AI is off: the rules then work silently and are never named (SPEC 24.17). */
export type AiSource = "rules" | "model" | "key";
/** What the app may show about a stored key. The key itself is only in the keychain. */
export type KeyInfo = { tail: string; model: string; state: "works" | "invalid_key" | "quota" | "no_access"; /** When the person agreed to send notes to this vendor. */ consentAt: number | null };
export type Settings = {
  language: "system" | Lang;
  appearance: "system" | "light" | "dark";
  style: StyleId;
  onboarded: boolean;
  foldersView: "tiles" | "list";
  /** Null until the person gives a name. */
  slimeName: string | null;
  slimeColor: SlimeColor;
  notifications: boolean;
  /** Hour of the notification for all-day items. */
  allDayHour: number;
  morningDigest: boolean;
  calendarSync: boolean;
  /** Mirror of the plans in Apple Reminders. */
  remindersSync: boolean;
  whoRings: "kapka" | "apple";
  aiSource: AiSource;
  /** What the switch "Sort notes with AI" goes back to. Null while it is on, or when nobody has turned it off. */
  aiBefore: Exclude<AiSource, "rules"> | null;
  /** The model on the phone that works when the source is "model". */
  phoneModel: string | null;
  keyVendor: "openai" | "anthropic";
  keys: { openai?: KeyInfo; anthropic?: KeyInfo };
  speechEngine: "system" | "phone";
  /** A line about themselves that goes into every request to a model and helps the speech recogniser with names. */
  about: string;
  /** How to put notes into folders, in the words of the person. Its own line in a request: inside `aboutLine` it would be the first to be cut off. */
  sortWishes: string;
  /** Names and words the person often says. */
  words: string[];
  /** Off: the note keeps the words exactly as they were said. */
  tidyText: boolean;
  longTitles: boolean;
  speechLocale: string | null;
  /** The language of speech chosen before this one, to go back to it in one tap while recording. */
  speechBefore: string | null;
  /** May iOS send the sound to Apple, by language, when the phone itself does not know it? Absent: not asked yet, and nothing is sent. */
  appleLanguages: Record<string, boolean>;
  /** Scripted speech for the simulator and demos. */
  demoSpeech: boolean;
  /** For the App Store video: the script says its phrase, and no note on the screen tells that it is a script. Simulator only. */
  filming: boolean;
  lock: boolean;
  haptics: boolean;
  /** Kapka wobbles when the phone is shaken and leans when it is tilted. */
  slimeFeels: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  language: "system", appearance: "system", style: "c", onboarded: false, foldersView: "tiles", slimeName: null, slimeColor: "style",
  notifications: true, allDayHour: 9, morningDigest: false, calendarSync: false, remindersSync: false, whoRings: "kapka",
  aiSource: "rules", aiBefore: null, phoneModel: null, keyVendor: "openai", keys: {}, speechEngine: "system", about: "", sortWishes: "", words: [], tidyText: true, longTitles: false,
  speechLocale: null, speechBefore: null, appleLanguages: {}, demoSpeech: false, filming: false, lock: false, haptics: true, slimeFeels: true,
};

const SOURCES: readonly string[] = ["rules", "model", "key"] satisfies AiSource[];
const ENGINES: readonly string[] = ["system", "phone"] satisfies Settings["speechEngine"][];

let cache: { raw: string | null; value: Settings } | null = null;

export const getSettings = (): Settings => {
  const raw = kvGet("settings");
  if (cache === null || cache.raw !== raw) {
    const value = { ...DEFAULT_SETTINGS, ...(raw === null ? {} : (JSON.parse(raw) as Partial<Settings>)) };
    // The first builds had a cloud of their own; whoever chose it goes on with what the phone has.
    if (!SOURCES.includes(value.aiSource)) value.aiSource = "rules";
    if (!ENGINES.includes(value.speechEngine)) value.speechEngine = "system";
    cache = { raw, value };
  }
  return cache.value;
};

export const updateSettings = (patch: Partial<Settings>): void => {
  // Whoever chooses a source has turned AI on again.
  const isOn = patch.aiSource !== undefined && patch.aiSource !== "rules";
  write(() => kvSet("settings", JSON.stringify({ ...getSettings(), ...(isOn ? { aiBefore: null } : {}), ...patch })));
};
/** "Go on without AI". The model stays on the phone, and the switch in Settings brings back the same source. */
export const turnOffAi = (): void => {
  const { aiSource, aiBefore } = getSettings();
  updateSettings({ aiSource: "rules", aiBefore: aiSource === "rules" ? aiBefore : aiSource });
};

/** May the sound in this language go to Apple? Undefined: not asked yet. */
export const appleMayHear = (locale: string, { appleLanguages }: Settings = getSettings()): boolean | undefined => appleLanguages[locale.slice(0, 2)];
export const letAppleHear = (locale: string, isAllowed: boolean): void => updateSettings({ appleLanguages: { ...getSettings().appleLanguages, [locale.slice(0, 2)]: isAllowed } });

/** What a model is told about the person. */
export const aboutLine = ({ about, words }: Settings = getSettings()): string => [about.trim(), ...(words.length === 0 ? [] : [`Names and words often said: ${words.join(", ")}`])].filter((part) => part !== "").join(". ").slice(0, 400);

export const useSettings = (): Settings => useLive(getSettings);

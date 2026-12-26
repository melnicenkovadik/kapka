import { nameIn, SPEECH_LOCALES, type Lang } from "./langs";

/** English is read in many countries, and these write "December 28" where the rest write "28 December". */
const MONTH_FIRST = new Set(["US", "CA", "PH", "PR", "GU", "VI", "AS", "MP", "UM"]);
/** Whose order and commas a date has: the region of the phone decides. In the other languages there is one way to write it in every country. */
export const dateTag = (lang: Lang, region: string | null): string => (lang !== "en" ? SPEECH_LOCALES[lang] : MONTH_FIRST.has(region ?? "") ? "en-US" : "en-GB");

const HALVES = { en: ["AM", "PM"], uk: ["дп", "пп"] } as const;
const partsOf = (at: number, lang: Lang): { hour: number; minute: string; half: string } => {
  const date = new Date(at);
  return { hour: date.getHours(), minute: String(date.getMinutes()).padStart(2, "0"), half: date.getHours() < 12 ? nameIn(lang, { en: HALVES.en[0], uk: HALVES.uk[0] }, "am") : nameIn(lang, { en: HALVES.en[1], uk: HALVES.uk[1] }, "pm") };
};

/**
 * The only place that writes an hour. `is24` is the 24-hour switch of the phone, the language only says how "PM" is spelled.
 * WHY not toLocaleTimeString: asked for 12 hours in Ukrainian it writes noon as "0:05".
 */
export const clockText = (at: number, lang: Lang, is24: boolean): string => {
  const { hour, minute, half } = partsOf(at, lang);
  return is24 ? `${hour}:${minute}` : `${hour % 12 || 12}:${minute}\u00A0${half}`;
};

/** "10:00–11:00 AM": iOS says the half of the day once when both ends share it. The dash has a word joiner after it, or a long date breaks the line between the two hours. */
export const clockSpan = (from: number, to: number, lang: Lang, is24: boolean): string => {
  const isShared = !is24 && partsOf(from, lang).half === partsOf(to, lang).half;
  return `${isShared ? clockText(from, lang, false).split("\u00A0")[0] : clockText(from, lang, is24)}–\u2060${clockText(to, lang, is24)}`;
};

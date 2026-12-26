import { getCalendars, getLocales, type Calendar, type Locale } from "expo-localization";
import { useSyncExternalStore } from "react";
import { getSettings, useSettings, type Settings } from "@/db/settings";
import { addDays, isSameDay } from "@/lib/dates";
import { clockSpan, clockText, dateTag } from "./clock";
import { isLang, pluralForm, SPEECH_LOCALES, textOf, type Lang } from "./langs";
import type { STRINGS, StringKey } from "./strings";

export type { Lang };
/** The names in braces of a text, and `n` where it has forms of a plural. */
type Names<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}` ? Name | Names<Rest> : never;
type Needs<Key extends StringKey, Text extends string = (typeof STRINGS)[Key][number]> = Names<Text> | (Text extends `${string}|${string}` ? "n" : never);
/** WHY such a type: a parameter that was left out used to become an empty place on the screen, " plans for today". Now it does not compile. */
export type Translate = <Key extends StringKey>(key: Key, ...params: [Needs<Key>] extends [never] ? [] : [params: Record<Needs<Key>, string | number>]) => string;

/** Texts that can be shown as they are, for keys kept in a table or a variable. */
export type PlainKey = { [Key in StringKey]: [Needs<Key>] extends [never] ? Key : never }[StringKey];

const langOf = (language: Settings["language"]): Lang =>
  {
  if (language !== "system") return language;
  const code = getLocales()[0]?.languageCode;
  return isLang(code) ? code : "en";
};

/** "1 of 6" stays on one line, in every language: a banner used to leave the 6 alone on the second one. */
const withOneLine = (text: string): string => text.replace(/(\{(?:done|have)\}) (\p{L}+) (?=\{(?:n|total)\})/gu, "$1\u00a0$2\u00a0");

/** Forms of a plural are separated with "|" and picked by the `n` parameter. */
const translator = (lang: Lang): Translate => (key, ...[params = {}]: [Record<string, string | number>?]) => {
  const text = textOf(lang, key);
  const forms = text.split("|");
  const picked = forms.length === 1 ? text : (forms[pluralForm(lang, Number(params.n))] ?? forms[forms.length - 1] ?? text);
  return withOneLine(picked).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""));
};

/** What the settings of the phone say about dates and hours, whatever the language of the app is. `firstDay` is the day a week begins with, 0 is Sunday. */
type Phone = { is24: boolean; region: string | null; firstDay: number };
export const phoneOf = ({ uses24hourClock, firstWeekday }: Calendar, { regionCode }: Locale): Phone => ({ is24: uses24hourClock !== false, region: regionCode, firstDay: (firstWeekday ?? 2) - 1 });
const make = (lang: Lang, { is24, region, firstDay }: Phone) => {
  const t = translator(lang);
  const tag = dateTag(lang, region);
  const date = (at: number, options: Intl.DateTimeFormatOptions): string => new Date(at).toLocaleDateString(tag, options);
  const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
  const time = (at: number): string => clockText(at, lang, is24);
  const sameYear = (at: number): boolean => new Date(at).getFullYear() === new Date().getFullYear();
  /** Today, Yesterday, Tomorrow, or "Fri 25 Dec", in the US "Fri, Dec 25". */
  const day = (at: number): string => {
    const now = new Date();
    if (isSameDay(at, now)) return t("today");
    if (isSameDay(at, addDays(now, 1))) return t("tomorrow");
    if (isSameDay(at, addDays(now, -1))) return t("yesterday");
    return capital(date(at, { weekday: "short", day: "numeric", month: "short", ...(sameYear(at) ? {} : { year: "numeric" }) }));
  };
  return {
    /** 1.5 or 1,5. */
    decimal: (n: number): string => (lang === "en" ? String(n) : String(n).replace(".", ",")),
    lang, tag, t, time, day, is24, region, firstDay,
    /** For the calendars of iOS: they take the first day of the week from their locale, not from the phone. */
    dayTag: `${tag}-u-fw-${["sun", "mon", "tue", "wed", "thu", "fri", "sat"][firstDay]}`,
    /** For the wheels of iOS: they take the clock from their locale, not from the phone. */
    clockTag: `${!is24 && lang === "en" ? "en-US" : tag}-u-hc-${is24 ? "h23" : "h12"}`,
    /** Header of the home screen: "Wednesday 23 Dec". */
    today: (): string => capital(date(Date.now(), { weekday: "long", day: "numeric", month: lang === "uk" || lang === "ru" ? "long" : "short" })),
    month: (at: number): string => capital(new Date(at).toLocaleDateString(tag, sameYear(at) ? { month: "long" } : { month: "long", year: "numeric" }).replace(/\s*[рг]\.$/, "")),
    weekday: (at: number): string => capital(date(at, { weekday: "short" })),
    /** "2026 року", "2026 года": "2026 р." would end a sentence with two dots. */
    longDate: (at: number): string => date(at, { day: "numeric", month: "long", year: "numeric" }).replace(/\s*р\.$/, " року").replace(/\s*г\.$/, " года"),
    dayMonth: (at: number): string => date(at, { day: "numeric", month: "long" }),
    /** Trailing time in lists: the clock today, a date before that. WHY a full year in the US: "Dec 28, 25" reads as two days. */
    when: (at: number): string => (isSameDay(at, new Date()) ? time(at) : date(at, sameYear(at) ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: tag === "en-US" ? "numeric" : "2-digit" })),
    /** "30 min", "1 h", "1 h 30 min". */
    length: (minutes: number): string => [minutes >= 60 ? t("hoursShort", { n: Math.floor(minutes / 60) }) : "", minutes % 60 > 0 ? t("minutesShort", { n: minutes % 60 }) : ""].filter((part) => part !== "").join(" "),
    /** "Tomorrow, 9:00", "Saturday 26 December, 10:00–11:00": full words where there is room for them. */
    planTime: (at: number, allDay: boolean, end: number | null = null): string => {
      const near = [-1, 0, 1].some((days) => isSameDay(at, addDays(new Date(), days)));
      const full = near ? day(at) : capital(date(at, { weekday: "long", day: "numeric", month: "long", ...(sameYear(at) ? {} : { year: "numeric" }) }));
      return allDay ? full : `${full}, ${end === null ? time(at) : clockSpan(at, end, lang, is24)}`;
    },
    dayTime: (at: number, allDay: boolean): string => (allDay ? day(at) : `${day(at)}, ${time(at)}`),
    /** "In 1 h 49 min" or "20 min ago". */
    relative: (at: number, now: number): string => {
      const minutes = Math.round(Math.abs(at - now) / 60_000);
      const days = Math.floor(minutes / 1440);
      const hours = Math.floor((minutes % 1440) / 60);
      const text = [days > 0 ? t("daysShort", { n: days }) : "", hours > 0 ? t("hoursShort", { n: hours }) : "", days === 0 && (minutes % 60 > 0 || hours === 0) ? t("minutesShort", { n: minutes % 60 }) : ""]
        .filter((part) => part !== "").join(" ");
      return minutes === 0 ? t("now") : t(at > now ? "inTime" : "ago", { time: text });
    },
  };
};

export type I18n = ReturnType<typeof make>;
const byPhone = (phone: Phone): Record<Lang, I18n> => 
  ({ en: make("en", phone), uk: make("uk", phone), ru: make("ru", phone), it: make("it", phone), es: make("es", phone), fr: make("fr", phone), de: make("de", phone) });
let byLang = byPhone(phoneOf(getCalendars()[0], getLocales()[0]));
const watchers = new Set<() => void>();
/** The person has changed the clock, the region or the first day of the week of the phone while Kapka was open, see useStartup. */
export const setPhone = (phone: Phone): boolean => {
  const { is24, region, firstDay } = byLang.en;
  if (is24 === phone.is24 && region === phone.region && firstDay === phone.firstDay) return false;
  byLang = byPhone(phone);
  watchers.forEach((watcher) => watcher());
  return true;
};
const watch = (watcher: () => void): (() => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };

/** For code outside React: notifications, exports, the sorting pipeline. */
export const i18n = (): I18n => byLang[langOf(getSettings().language)];
export const useI18n = (): I18n => useSyncExternalStore(watch, () => byLang)[langOf(useSettings().language)];
export const speechLocale = (): string => getSettings().speechLocale ?? SPEECH_LOCALES[i18n().lang];
export const duration = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
export type { StringKey };

import de from "./texts/de.json";
import es from "./texts/es.json";
import fr from "./texts/fr.json";
import it from "./texts/it.json";
import ru from "./texts/ru.json";
import { STRINGS, type StringKey } from "./strings";

/** Every language calls itself by its own name. */
export const LANGUAGE_NAMES = { en: "English", uk: "Українська", ru: "Русский", it: "Italiano", es: "Español", fr: "Français", de: "Deutsch" } as const;
export type Lang = keyof typeof LANGUAGE_NAMES;
// WHY: Object.keys gives strings.
export const LANGS = Object.keys(LANGUAGE_NAMES) as Lang[];
/** As they stand in a list. */
export const LANGUAGES = (["uk", "en", "ru", "de", "es", "fr", "it"] as const).map((value) => ({ value, title: LANGUAGE_NAMES[value] }));
export const isLang = (code: string | null | undefined): code is Lang => LANGS.some((lang) => lang === code);

type Names = typeof de.names;
export type NameKey = keyof Names;
/**
 * The designer's files as they are, see Design/handoff/strings. English and Ukrainian are in strings.ts, and their names are beside the things they name.
 * WHY such a type: a text that is missing in one of the languages does not compile.
 */
const TRANSLATED: Record<Exclude<Lang, "en" | "uk">, { strings: Record<StringKey, string>; names: Names }> = { ru, it, es, fr, de };

export const textOf = (lang: Lang, key: StringKey): string => (lang === "en" ? STRINGS[key][0] : lang === "uk" ? STRINGS[key][1] : TRANSLATED[lang].strings[key]);
export type OwnName = { en: string; uk: string };
/** A name that is kept beside the thing in two languages, in all seven: `nameIn("de", stage.name, "stage_1")`. */
export const nameIn = (lang: Lang, own: OwnName, key: NameKey): string => (lang === "en" || lang === "uk" ? own[lang] : TRANSLATED[lang].names[key]);

/** The language a person speaks to Kapka in until they choose another one. */
export const SPEECH_LOCALES: Record<Lang, string> = { en: "en-US", uk: "uk-UA", ru: "ru-RU", it: "it-IT", es: "es-ES", fr: "fr-FR", de: "de-DE" };

/** Hermes on iOS has no Intl.PluralRules. The forms stand in the texts in this order: one, few, many. */
export const pluralForm = (lang: Lang, n: number): number => {
  if (lang === "fr") return n < 2 ? 0 : 1;
  if (lang !== "uk" && lang !== "ru") return n === 1 ? 0 : 1;
  if (n % 10 === 1 && n % 100 !== 11) return 0;
  return n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 1 : 2;
};

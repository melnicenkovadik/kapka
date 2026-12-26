import { isLang } from "@/i18n/langs";
import { sampleIn } from "./samples";

/** What the scripted speech says in the simulator: an example, and the phrase of the App Store video. */
type Texts = { uk: string; en: string };
const DEMO: Texts = {
  uk: "Завтра о дев'ятій купити молоко й хліб, а в п'ятницю о шостій вечора подзвонити мамі щодо Нового року",
  en: "Tomorrow at 9 buy milk and bread, and on Friday at 6 pm call mom about New Year's",
};
const FILM: Texts = {
  uk: "Завтра купити корм коту, у п'ятницю о шостій подзвонити мамі, а в понеділок о десятій співбесіда",
  en: "Buy cat food tomorrow, call Mom Friday evening at six, and then an interview Monday at ten.",
};
export const phrase = (locale: string, isFilm: boolean): string => {
  const lang = locale.slice(0, 2);
  const { en, uk } = isFilm ? FILM : DEMO;
  return sampleIn(isLang(lang) ? lang : "en", en, uk, isFilm ? "FILM" : "DEMO");
};

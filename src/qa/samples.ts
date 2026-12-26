import type { Lang } from "@/i18n/langs";
import de from "./samples/de.json";
import es from "./samples/es.json";
import fr from "./samples/fr.json";
import it from "./samples/it.json";
import ru from "./samples/ru.json";

/** The designer's files as they are, see Design/handoff/strings/samples: the key is the English text. */
export const SAMPLES: Record<Exclude<Lang, "en" | "uk">, Record<string, string>> = { ru, it, es, fr, de };
export const sampleIn = (lang: Lang, en: string, uk: string, key: string = en): string => {
  if (lang === "en" || en === "") return en;
  if (lang === "uk") return uk;
  const text = SAMPLES[lang][key];
  if (text === undefined) throw new Error(`No "${key}" in ${lang}`);
  return text;
};

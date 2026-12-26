import { startsWithVerb } from "./heuristic";
import { readLength } from "./length";
import { parseDate } from "./parse-date";

/** Where an event is, from its own words. The models on the phone are not asked about it: one more field costs every note time, and a wrong place is easy to see and to correct. */
const L = "\\p{L}\\p{N}'’ʼ-";
/** "На каву", "в гості", "in English": not a place, or not one anybody can go to. */
const NOT_PLACE = /^(?:гост|рамках|процес|темі|тем[еу]|команд|форматі|формате|курсі|курсе|разі|случае|цілому|целом|person|english|time|case|order|total|general|all|least|once|last|first|the\s+(?:morning|evening|afternoon|end))/iu;
/** Where something is, in Ukrainian and Russian: "в офісі", "на Подолі", "у школах", "в большом", and what does not change: "в кафе". */
const THERE = /(?:[іїеєи]|[ая]х|[ое]му|ій|ом|ой|кіно|кино|метро|бюро|депо)$/iu;
/** "У парку", "в саду". With "на" it is "на каву", "на стрижку". */
const IN_U = /[ую]$/iu;
const STOP = new RegExp(`(?:[.,;:!?]|\\s(?:з|із|зі|с|со|і|й|та|и|щоб|чтобы|про|до|після|после|для|о|об|за|on|with|for|about|to|and|from|by|until|before|after|${"дві|два|три|чотири|п'ять|две|четыре|пять|минут|хвилин|годин[ауи]?|часа?|an?\\s+hour|\\d"})(?![${L}])).*$`, "iu");
const LAST_WORDS = 5;

const placeAt = (preposition: string, tail: string): string | null => {
  const cut = tail.replace(STOP, "").trim();
  const words = cut.split(/\s+/).filter((word) => word !== "");
  const verb = words.findIndex((word, at) => at > 0 && startsWithVerb(word));
  const name = words.slice(0, Math.min(verb === -1 ? words.length : verb, LAST_WORDS)).join(" ");
  const first = words[0] ?? "";
  if (name.length < 3 || NOT_PLACE.test(name)) return null;
  if (/^(?:at|in)$/i.test(preposition)) return name.replace(/^(?:the|a|an|my|our)\s+/i, "");
  const isThere = THERE.test(first) || (IN_U.test(first) && !/^на$/i.test(preposition)) || /^[a-z]/i.test(first);
  // The words as they were said: without its preposition "Палаці спорту" is no name of anything.
  return isThere ? `${preposition.toLowerCase()} ${name}` : null;
};
const PREPOSITION = new RegExp(`(?<![${L}])(в|у|на|at|in)\\s+(?=[${L}])`, "giu");
const placeOf = (text: string): string | null => {
  for (const match of text.matchAll(PREPOSITION)) {
    const place = match.index === 0 ? null : placeAt(match[1] ?? "", text.slice(match.index + match[0].length));
    if (place !== null) return place;
  }
  return null;
};
/** The name of the event has no date in it any more. When it says no place, the words it was read from may. */
export const readPlace = (title: string, quote: string | undefined): string | null =>
  placeOf(title) ?? (quote === undefined ? null : placeOf(parseDate(readLength(quote).rest, new Date()).rest));
/** Beside a name that says it already the place is not said twice. */
export const placeBeside = (title: string, place: string): string | null => (place === "" || title.toLowerCase().includes(place.toLowerCase()) ? null : place);

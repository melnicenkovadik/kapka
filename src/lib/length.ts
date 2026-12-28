import { foreignOf, glossed, placeIn, restored, wordsOf } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import { AFTER_HOUR, ANY_MONTH, dateSpans, ENDS_WITH_VERB, isAmount, parseDate, wordNumber } from "./parse-date";

/** How long something takes, said in words: "на півтори години", "for 45 minutes", "с 15 до 16". English, Ukrainian and Russian together, as in parse-date. */
const W = "a-zA-Zа-яА-ЯіїєґІЇЄҐёЁ0-9'’ʼ";
const HOURS = "годин[аиу]?|часов|часа?|hours?|hrs?|h";
const MINUTES = "хвилин[аиу]?|хв|минут[аыу]?|мин|minutes?|mins?";
const COUNT = `\\d+(?:[.,]\\d+)?|[${W}]+`;
const HALF = "\\s+(?:з\\s+половиною|с\\s+половиной|and\\s+a\\s+half)";
const FOR = "(?:на|протягом|тривалістю|длительностью|триває|триватиме|длится|будет\\s+длиться|for|lasting|lasts|takes)";
const PATTERN = new RegExp(
  `(?<![${W}])${FOR}\\s+(?:(півгодини|пів\\s*години|полчаса|half\\s+an\\s+hour)|(півтори\\s+години|полтора\\s+часа|an\\s+hour\\s+and\\s+a\\s+half|one\\s+and\\s+a\\s+half\\s+hours)` +
    `|(годину(${HALF})?|an\\s+hour)|(${COUNT})(${HALF})?\\s+(?:${HOURS})(?:\\s+(${COUNT})\\s+(?:${MINUTES}))?|(${COUNT}(?:\\s+[${W}]+)?)\\s+(?:${MINUTES}))(?![${W}])`,
  "i",
);
const MAX = 24 * 60;

const amount = (words: string): number => (/^\d/.test(words) ? Number(words.replace(",", ".")) : wordNumber(words));

/** Minutes and the text without them. A length nobody can read stays in the text. */
export const readLength = (said: string, language: Foreign | null = foreignOf(said)): { minutes: number | null; rest: string } => {
  const gloss = language === null ? null : glossed(said, language);
  const text = gloss?.text ?? said;
  const { minutes, rest } = lengthIn(text);
  return { minutes, rest: minutes === null ? said : gloss === null ? rest : restored(gloss, rest) };
};
const lengthIn = (text: string): { minutes: number | null; rest: string } => {
  const match = PATTERN.exec(text);
  if (match === null) return { minutes: null, rest: text };
  // WHY groups by number, here and below: Hermes does not give their names everywhere, see orders.ts.
  const [, half, more, one, oneHalf, hours, mid, over, count = ""] = match;
  const minutes = half !== undefined ? 30 : more !== undefined ? 90 : one !== undefined ? (oneHalf === undefined ? 60 : 90)
    : hours !== undefined ? amount(hours) * 60 + (mid === undefined ? 0 : 30) + (over === undefined ? 0 : amount(over))
    : amount(count);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > MAX) return { minutes: null, rest: text };
  return { minutes: Math.round(minutes), rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s{2,}/g, " ").trim() };
};

const ASK = "(?:(?:і|й|та|а|и|and|please)\\s+)?(?:нагадай(?:те)?|нагадуй(?:те)?|нагадати|напомни(?:те)?|напоминай(?:те)?|напомнить|попередь(?:те)?|предупреди(?:те)?|remind\\s+me|warn\\s+me|(?:give|send)\\s+me\\s+a\\s+(?:heads[\\s-]up|reminder))(?:\\s+(?:мені|мне|мене|меня))?";
const HOW_LONG = `півтори\\s+години|полтора\\s+часа|an\\s+hour\\s+and\\s+a\\s+half|півгодини|пів\\s*години|полчаса|half\\s+an\\s+hour|годину|час|an\\s+hour|(?:${COUNT}(?:\\s+[${W}]+)?)\\s+(?:${HOURS}|${MINUTES})`;
const AHEAD = "(?:\\s+(?:(?:до|before)(?:\\s+(?:цього|того|початку|зустрічі|співбесіди|этого|начала|встречи|собеседования|интервью|інтерв'ю|нього|неї|них|него|не[её]|it|that|the\\s+(?:meeting|interview|start)))?|перед(?:\\s+(?:цим|ним|нею|этим|ней|початком|началом|зустріччю|співбесідою|встречей|собеседованием|интервью|інтерв'ю))?|раніше|раньше|заздалегідь|заранее|наперед|earlier|ahead|in\\s+advance))";
const LEAD = new RegExp(`[,;]?\\s*(?<![${W}])${ASK}\\s+(?:за\\s+(${HOW_LONG})${AHEAD}?|(${HOW_LONG})${AHEAD})(?=\\s*(?:$|[.,;!?])|\\s)[.,;!?]?`, "i");
/** What begins another plan after a lead without a full stop: "…remind me half an hour before and also buy bread". */
const ANOTHER = /^\s*(?:$|[.,;!?])|^\s+(?:і|й|та|а|и|and|also|then|потім|потом|ще|ещё|еще|також|также)\s/i;
/** "Remind me 15 minutes before the meeting tomorrow at 12": the lead stands in front of its plan. */
const LEAD_FIRST = new RegExp(`^\\s*${ASK}\\s+(?:за\\s+)?(${HOW_LONG})\\s+(?:до|before)\\s+(?:(?:початку|начала|the\\s+start\\s+of)\\s+)?(?=\\S)`, "i");
/** After "до" a plan stands in the genitive, and that is no name for it. */
const NOMINATIVE: Record<string, string> = {
  зустрічі: "зустріч", встречи: "встреча", наради: "нарада", співбесіди: "співбесіда", собеседования: "собеседование", совещания: "совещание", собрания: "собрание", рейсу: "рейс", рейса: "рейс", поїзда: "поїзд", поезда: "поезд",
  літака: "літак", самолета: "самолет", концерту: "концерт", концерта: "концерт", уроку: "урок", урока: "урок", тренировки: "тренировка", дзвінка: "дзвінок", звонка: "звонок", вистави: "вистава", іспиту: "іспит", экзамена: "экзамен", лекції: "лекція", лекции: "лекция", вечері: "вечеря", ужина: "ужин",
};
const leadMinutes = (words: string): number => {
  const said = words.toLowerCase();
  return /^(?:півтори|полтора|an hour and)/.test(said) ? 90 : /^(?:пів|пол|half)/.test(said) ? 30 : /^(?:годину|час|an hour)$/.test(said) ? 60
    : amount(said.replace(new RegExp(`\\s+(?:${HOURS}|${MINUTES})$`, "i"), "")) * (new RegExp(`(?:${MINUTES})$`, "i").test(said) ? 1 : 60);
};
const isLead = (minutes: number): boolean => Number.isFinite(minutes) && minutes >= 1 && minutes <= MAX;
/** "Remind me half an hour before", "нагадай за 15 хвилин": minutes ahead and the text without them. `next`: what was said after them, and has plans of its own. */
export const readLead = (text: string, now: Date): { minutes: number | null; rest: string; next?: string; /** The plan stands after them. */ isAhead?: boolean } => {
  const first = LEAD_FIRST.exec(text);
  if (first !== null) {
    const minutes = leadMinutes(first[1] ?? "");
    const rest = text.slice(first[0].length).replace(/^[^\s,.;]+/, (word) => NOMINATIVE[word.toLowerCase()] ?? word).replace(/^([^\s,.;]+)[,.;]\s+(?=\1(?!\p{L}))/iu, "");
    const { dueAt, explicitTime } = parseDate(rest, now);
    if (isLead(minutes) && dueAt !== null && explicitTime) return { minutes, rest, isAhead: true };
  }
  const match = LEAD.exec(text);
  const minutes = match === null ? NaN : leadMinutes(match[1] ?? match[2] ?? "");
  if (match === null || !isLead(minutes)) return { minutes: null, rest: text };
  const [before, after] = [text.slice(0, match.index).trim(), text.slice(match.index + match[0].length)];
  const isEnd = /[.,;!?]$/.test(match[0]) || ANOTHER.test(after);
  // "Remind me in 30 minutes to switch the oven off" is a reminder of its own, unless a plan with an hour or a day stands on each side.
  if (!isEnd && !(parseDate(before, now).explicitTime && dateSpans(after, now)[0]?.from === after.length - after.trimStart().length)) return { minutes: null, rest: text };
  if (after.replace(/[\s.,;!?]/g, "") !== "" && (before === "" || parseDate(before, now).explicitTime) && !/^(?:[\s,]*)$/.test(after)) return { minutes, rest: before, next: after.trim() };
  return { minutes, rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s{2,}/g, " ").trim() };
};
/** "Before the interview remind me to prepare half an hour before it": a thing to do ahead of the plan that was named just before. `before`: what stands in front of it. */
const AHEAD_OF = new RegExp(`(?<![${W}])(?:(?:перед|before)\\s+(?:[^\\s,.;]+\\s*,?\\s+){1,3})?(?:(?:мені|мне)\\s+)?${ASK}\\s+(?:to\\s+)?(?!за\\s)([^,.;!?]+?),?\\s+(?:за\\s+(${HOW_LONG})\\s+(?:до|перед)|(${HOW_LONG})\\s+before)(?:\\s+[^\\s,.;]+){0,2}\\s*[.!?]*$`, "i");
export const readAhead = (text: string, now: Date): { before: string; title: string; minutes: number } | null => {
  const match = AHEAD_OF.exec(text);
  if (match === null) return null;
  const [title, minutes] = [match[1] ?? "", leadMinutes(match[2] ?? match[3] ?? "")];
  // With a day or an hour of its own it is a plan like any other.
  return isLead(minutes) && dateSpans(title, now).length === 0 && dateSpans(match[0].slice(match[0].indexOf(title) + title.length), now).every(({ hasDay }) => !hasDay)
    ? { before: text.slice(0, match.index).trim(), title, minutes } : null;
};

/** "Print the report 15 minutes before the call at 12": a distance that nobody has counted. */
export const hasDistance = (text: string): boolean => new RegExp(`(?<![${W}])(?:${HOW_LONG})\\s+(?:до|before|після|после|after)(?![${W}])`, "i").test(text);

const CLOCK = `пів\\s+на\\s+[${W}]+|\\d{1,2}(?:[:.]\\d{2})?(?:\\s*(?:am|pm))?|(?!(?:понеділ|вівтор|серед|четвер|п['’ʼ]?ятниц|субот|неділ|понедел|вторн|сред|пятниц|воскрес|дому|дома|завтра|кінц|конц|mon|tue|wed|thu|fri|sat|sun|to|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec))[${W}]+(?:\\s+(?:тридцять|тридцати|тридцать|thirty))?`;
/** Russian hours after "с" and "до"; the rules read "в десять". */
const GENITIVE = ["часу", "двух", "трех", "четырех", "пяти", "шести", "семи", "восьми", "девяти", "десяти", "одиннадцати", "двенадцати"];
const RANGE = new RegExp(`(?<![${W}])(?:(?:з|із|с|від|от)\\s+(${CLOCK})\\s+(?:до|по)|from\\s+(${CLOCK})\\s+(?:to|till|until))\\s+(${CLOCK})(?![\\d${W}]|[:.]\\d)(?!\\s+(?:${ANY_MONTH}|числа)(?![${W}]))`, "gi");
/** A range that `spellRanges` was not sure of. */
export const UNSURE_RANGE = /\d (?:хв|min) /;
/** "З 15 до 16" becomes "о 15 на 60 хвилин", so the rest of the rules has one start and one length to deal with.
 * "Call from 5 to 7 people" counts people and stays as it is. "Tomorrow from 5 to 7 people come" may be either: it gets the short "хв", see `UNSURE_RANGE`. */
export const spellRanges = (text: string, now: Date, found?: (from: number, to: number) => void, language: Foreign | null = foreignOf(text)): string => {
  if (language === null) return rangesIn(text, now, found);
  const gloss = glossed(text, language);
  const { at, minutes } = wordsOf(language).spelled;
  const pieces: { from: number; to: number; put: string }[] = [];
  rangesIn(gloss.text, now, (from, to, put) => {
    const place = placeIn(gloss, from, to);
    const [, start = "", half, length = ""] = /^at (\S+)(?: (am|pm))? for (\d+) /.exec(put) ?? [];
    const [hour = "", minute] = start.split(":");
    const clock = `${(Number(hour) % 12) + (half === "pm" ? 12 : 0)}`;
    pieces.push({ ...place, put: `${at} ${half === undefined ? start : `${clock}${minute === undefined ? "" : `:${minute}`}`} ${minutes.replace("$1", length)}` });
    found?.(place.from, place.to);
  });
  return pieces.reduceRight((rest, { from, to, put }) => rest.slice(0, from) + put + rest.slice(to), text);
};
const rangesIn = (text: string, now: Date, found?: (from: number, to: number, put: string) => void): string =>
  text.replace(RANGE, (words: string, slavic: string | undefined, english: string | undefined, to: string, at: number, whole: string) => {
    const isEnglish = english !== undefined;
    const digit = (clock: string): string => { const hour = GENITIVE.indexOf(clock.toLowerCase().replace("ё", "е")); return hour === -1 ? clock : String(hour + 1); };
    const from = digit(slavic ?? english ?? "");
    const word = isEnglish ? "at" : "о";
    const [start, end] = [from, digit(to)].map((clock) => parseDate(`${word} ${clock}`, now));
    if (start?.dueAt == null || end?.dueAt == null || !start.explicitTime || !end.explicitTime || start.rest !== "" || end.rest !== "") return words;
    const clock = (date: Date): number => date.getHours() * 60 + date.getMinutes();
    // "From 9 to 11" and "from 11 to 1": the end is always the nearest one after the start.
    const minutes = (((clock(end.dueAt) - clock(start.dueAt)) % 720) + 720) % 720;
    const [before, next] = [whole.slice(0, at), whole.slice(at + words.length)];
    const isBare = /^\d+$/.test(from) && /^\d+$/.test(to);
    const isCounted = isBare && isAmount(next);
    const isUnsure = isCounted || (isBare && ENDS_WITH_VERB.test(before) && !AFTER_HOUR.test(next));
    if (minutes === 0 || (isCounted && parseDate(before.split(/[.!?;,]/).at(-1) ?? "", now).rest !== "")) return words;
    const length = isEnglish ? `for ${minutes} ${isUnsure ? "min" : "minutes"}` : `на ${minutes} ${isUnsure ? "хв" : "хвилин"}`;
    const put = `${word} ${from} ${length}`;
    found?.(at, at + words.length, put);
    return put;
  });
/** Where the date phrases are, for marking them while the person speaks or types. "Tomorrow from 9 to 11" is one. */
export const findDates = (text: string, now: Date, language: Foreign | null = foreignOf(text)): { from: number; to: number }[] => {
  const spans = dateSpans(text, now, language).map(({ from, to }) => ({ from, to }));
  spellRanges(text, now, (from, to) => {
    // The day beside the hours is one phrase with them.
    const isNear = (one: { from: number; to: number }): boolean => text.slice(Math.min(one.to, to), Math.max(one.from, from)).trim() === "";
    const near = [{ from, to }, ...spans.filter(isNear)];
    spans.splice(0, spans.length, ...spans.filter((one) => !isNear(one)), { from: Math.min(...near.map((one) => one.from)), to: Math.max(...near.map((one) => one.to)) });
  }, language);
  return spans.sort((one, other) => one.from - other.from);
};

import { de } from "./de";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";
import type { Foreign, Rule, Words } from "./words";

/**
 * Italian, Spanish, French and German are read by the English rules. Every word that means something for a plan (a day, an hour, "remind me", a verb,
 * a preposition) is written in English, any other word gets a "q" before it, so that the "die" of a German is not the English one, and what the rules
 * have made is put back in the words of the person.
 * WHY not four more sets of rules: a correction, a plan that is called off, a story, two plans in one breath are the same in all of them, and what was
 * learned about them on hundreds of texts is in the English rules already.
 */
const WORDS: Record<Foreign, Words> = { it, es, fr, de };
export const FOREIGN: Foreign[] = ["it", "es", "fr", "de"];
export const wordsOf = (language: Foreign): Words => WORDS[language];

/** "qx" before an action, "q" before any other word. */
const VERB = "qx";
/** German puts it last, and only there a verb at the end is what a plan is about. */
const LAST_VERB = "qxx";
/** The rules of dates take it for "the person has to look at it". */
const ASK = "qxq";
/** What is read already. No letter, so a word ends beside it. */
const DONE = "\uE000";
const L = "(?<![\\p{L}\\p{N}])";
const R = "(?![\\p{L}\\p{N}])";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** English words that are said in the other languages too, and those the rules put before a phrase themselves. */
const LOANS = "dinner|dine|meeting|call|stand-?up|workout|deadline|brunch|party|(?<=\\d )[ap]m";
const ENGLISH = new Set(("the and to of for with my is it this that you we i'm i've have need remind don't forget at by until from then also but not no tomorrow today tonight yesterday morning evening afternoon " +
  "next every day week month monday tuesday wednesday thursday friday saturday sunday january february march april june july august october november december buy call send pay book write pick take bring meet get make do go " +
  "she he they was were will should be are if when what about before after hour hours minutes o'clock half past quarter noon midnight wait sorry an dentist doctor flight dinner lunch mom dad milk " +
  "would could can can't think look looks better some his her him there here i'll it's let's didn't doesn't won't who why how than into over just only very really good new like know see want said got has had did been " +
  // Words of both: they tell nothing. "Son birthday 12 May" was read as French and lost its day.
  "on son die hat era war i me come per sin media pour pardon papa").split(" "));
const COMMON = FOREIGN.map((language) => ({ language, words: new Set(WORDS[language].common.trim().split(/\s+/)) }));

const wordsIn = (text: string): string[] => text.toLowerCase().replace(/[’ʼ`]/g, "'").match(/\p{L}+(?:'\p{L}+)*'?/gu) ?? [];
/** Which of the four a text is in, or null: then it is read as before. The words decide, and `locale` only when they do not. */
export const foreignOf = (text: string, locale = ""): Foreign | null => {
  if (!/[a-z]/i.test(text)) return null;
  const words = wordsIn(text.normalize("NFC"));
  const latin = words.filter((word) => /^[a-zß-ÿœ]/.test(word));
  if (latin.length === 0 || latin.length * 2 < words.length) return null;
  // "L'appuntamento", "dell'ufficio", "j'ai": the piece before the mark tells the language as well.
  const pieces = latin.flatMap((word) => (word.includes("'") ? [word, word.slice(0, word.indexOf("'") + 1)] : [word]));
  const english = latin.filter((word) => ENGLISH.has(word)).length;
  const scores = COMMON.map(({ language, words: known }) => ({ language, score: pieces.filter((word) => known.has(word)).length }));
  const most = Math.max(...scores.map(({ score }) => score));
  const own = FOREIGN.find((language) => locale.toLowerCase().startsWith(language)) ?? null;
  if (most < english || (most === english && own === null)) return null;
  const best = scores.filter(({ score }) => score === most).map(({ language }) => language);
  return own !== null && best.includes(own) ? own : (best[0] ?? null);
};

const none = (source: string): string => source.replace(/\\.|\((?!\?)/g, (part) => (part === "(" ? "(?:" : part));
const alternatives = (words: string[]): string => [...words].sort((a, b) => b.length - a.length).map((word) => word.replace(/[ -]/g, "[ -]")).join("|");

type Compiled = { rules: { pattern: RegExp; gloss: Rule[1] }[]; filler: RegExp };
const compile = (own: Words): Compiled => {
  const numbers = Object.entries(own.numbers);
  const named = (least: number, most: number): string => alternatives(numbers.filter(([, value]) => value >= least && value <= most).map(([word]) => word));
  const number = (word: string | undefined): number => {
    const plain = (word ?? "").toLowerCase().trim().replace(/[\s-]+/g, " ");
    return /^\d+$/.test(plain) ? Number(plain) : own.numbers[plain] ?? own.numbers[plain.replace(/ /g, "-")] ?? own.ordinals[plain] ?? NaN;
  };
  const { units } = own;
  const long = `(?:(?:{N})\\s*(?:${units.hour})\\s*[0-5]\\d(?!\\d)|${own.hourAndHalf}|${own.halfHour}|(?:{N})\\s*(?:${units.hour})(?:\\s+(?:${own.and})\\s+(?:${own.half}|(?:{N})(?:\\s+(?:${units.minute}))?))?|(?:{N})\\s*(?:${units.minute}))`;
  const parts = own.parts.map(([source]) => source).join("|");
  const names: Record<string, string> = {
    N: `\\d{1,3}|${named(1, 59)}`, H: `\\d{1,2}|${named(0, 24)}`, MM: `[0-5]?\\d|${named(5, 59)}`,
    // Without "and" only what nobody counts things with: "alle dieci due colleghi" is ten o'clock.
    MB: `[0-5]\\d|${alternatives(numbers.filter(([, value]) => value >= 10 && value < 60 && value % 5 === 0).map(([word]) => word))}`,
    D: `\\d{1,2}|${alternatives([...numbers.filter(([, value]) => value >= 1 && value <= 31).map(([word]) => word), ...Object.keys(own.ordinals)])}`,
    WD: own.weekdays.join("|"), MONTH: own.months.join("|"), PART: parts, LONG: long, ON: own.on, EVERY: own.every, AND: own.and,
    THE: own.theDay, ORD: alternatives(Object.keys(own.ordinals)), DONE, VERB: own.verbs, NOTVERB: own.notVerbs,
  };
  const expand = (source: string): string => source.replace(/(?<!\\p)\{([A-Z]+)\}/g, (all, name: string) => { const body = names[name]; return body === undefined ? all : `(?:${expand(body)})`; });
  names.CLOCK = none(expand(own.clock));

  const match = (source: string, text: string): RegExpExecArray | null => new RegExp(`^(?:${expand(source)})$`, "iu").exec(text.trim());
  const indexIn = (sources: string[], word: string): number => sources.findIndex((source) => match(source, word) !== null);
  const day = (word: string | undefined): string => DAYS[indexIn(own.weekdays, word ?? "")] ?? "";
  const month = (word: string | undefined): string => MONTHS[indexIn(own.months, word ?? "")] ?? "";
  const partOf = (word: string | undefined) => (word === undefined ? undefined : own.parts.find(([source]) => match(source, word) !== null)?.[1]);
  /** "Dos horas y media" in minutes. */
  const minutes = (words: string): number => {
    if (match(own.hourAndHalf, words) !== null) return 90;
    if (match(own.halfHour, words) !== null) return 30;
    const [, hours, half, over, close, alone] = match(`({N})\\s*(?:${units.hour})(?:\\s+(?:${own.and})\\s+(?:(${own.half})|({N})(?:\\s+(?:${units.minute}))?)|\\s*([0-5]\\d))?|({N})\\s*(?:${units.minute})`, words) ?? [];
    return alone !== undefined ? number(alone) : number(hours) * 60 + (half === undefined ? 0 : 30) + number(over ?? close ?? "0");
  };
  /** "7:30 pm". Half of the day is taken only from words that name it. */
  const hour = (words: string, said?: string): { text: string; isAsked: boolean } | null => {
    const found = match(own.clock, words);
    if (found === null) return null;
    const { hour: at, minute } = own.readClock([...found], number);
    if (Number.isNaN(at) || Number.isNaN(minute) || at > 24 || minute > 59) return null;
    const text = minute === 0 ? String(at) : `${at}:${String(minute).padStart(2, "0")}`;
    const part = partOf(said);
    if (at === 24 || (at === 0 && minute === 0) || (part === "night" && at === 12 && minute === 0)) return { text: "midnight", isAsked: false };
    if (part === undefined || at > 12 || at === 0) return { text: at === 0 || (at > 12 && minute === 0) ? `${at}:${String(minute).padStart(2, "0")}` : text, isAsked: false };
    if (at === 12) return { text, isAsked: part !== "afternoon" && part !== "morning" };
    // Nobody has a dinner at two in the evening: a recogniser has misheard it.
    return { text: `${text} ${part === "morning" || (part === "afternoon" && at > 9) || (part === "night" && at < 6) ? "am" : "pm"}`, isAsked: part === "evening" && at < 4 };
  };
  const clocked = (word: string) => (found: string[]): string | null => {
    const time = hour(found[1] ?? "", found[2]);
    return time === null ? null : `${word} ${time.text}${time.isAsked || found[3] !== undefined ? ` ${ASK}` : ""}`;
  };
  const date = (word: string, dayWord: string | undefined, monthWord: string | undefined, year?: string): string | null => {
    const [value, name] = [number(dayWord), month(monthWord)];
    return Number.isNaN(value) || value > 31 || name === "" ? null : `${word} ${value} ${name}${year === undefined ? "" : ` ${year}`}`;
  };
  const nextDay = ([, first, second]: string[]): string => `next ${day(first ?? second)} ${ASK}`;
  const HOUR = "({CLOCK})(?:\\s*({PART}))?";
  const list = "{WD}(?:(?:\\s*,\\s*|\\s+{AND}\\s+)(?:(?:{ON}|{EVERY})\\s+)?{WD})*";
  const listed = (words: string): string => [...words.matchAll(new RegExp(`${L}(?:${expand("{WD}")})${R}`, "giu"))].map(([word]) => day(word)).join(" and ");
  const near: [string, string][] = [[own.by, "by"], [own.until, "until"], [own.from, "from"]];

  const shared: Rule[] = [
    ...(own.habit === undefined ? [] : [[`(?:${own.habit})\\s+({WD})(?!\\s+(?:{D}(?!\\p{L})|${own.next}|${own.nextWeek}))`, ([, name]) => `every ${day(name)} ${ASK}`] satisfies Rule]),
    [`({LONG})\\s+(?:${own.before})`, ([, words = ""]) => `${minutes(words)} minutes before`],
    [`(?:${own.in})\\s+({LONG})`, ([, words = ""]) => { const all = minutes(words); return Number.isNaN(all) ? null : all % 60 === 0 ? `in ${all / 60} hours` : `in ${all} minutes`; }],
    [`(?:${own.in})\\s+({N})\\s+(?:(${units.day})|(${units.week})|(${units.month})|(${units.year}))`, ([, words, days, weeks, months]) => {
      const count = number(words);
      // "In acht Tagen", "dans quinze jours", "en quince días" are a week and two weeks as often as eight and fifteen days.
      if (days !== undefined && (count === 8 || count === 15)) return `in ${count - 1} days ${ASK}`;
      return `in ${count} ${days !== undefined ? "days" : weeks !== undefined ? "weeks" : months !== undefined ? "months" : "years"}`;
    }],
    [`(?:${own.for})\\s+({LONG})|({LONG})\\s+(?:${own.lasting})`, ([, words, other = ""]) => { const all = minutes(words ?? other); return Number.isNaN(all) ? null : `for ${all} minutes`; }],
    // From and to
    [`(?:${own.from})\\s*(?:(?:${own.at})\\s+)?${HOUR}\\s+(?:${own.to})\\s*(?:(?:${own.at})\\s+)?${HOUR}(?!\\s*(?:\\.|{MONTH}))`, ([, first = "", part, last = "", other]) => {
      const [start, end] = [hour(first, part ?? other), hour(last, other)];
      return start === null || end === null ? null : `from ${start.text} to ${end.text}`;
    }],
    [`(?:${own.from})\\s+({WD})\\s+(?:${own.to})\\s+({WD})`, ([, first, last]) => `from ${day(first)} to ${day(last)}`],
    [`(?:${own.from})\\s+({D})\\.?\\s+(?:${own.to})\\s+({D})\\.?\\s+(?:(?:${own.of})\\s+)?({MONTH})`, ([, first, last, name]) => `from ${number(first)} to ${number(last)} ${month(name)}`],
    // Numbers with dots and strokes: the day stands first
    [`(?:(?:{ON})\\s+)?(\\d{1,2})\\.\\s?(\\d{1,2})\\.(?:\\s?(\\d{4}))?|(?:(?:{ON})\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?`, ([, a, b, c, d, e, f]) => {
      const [value, name] = [Number(a ?? d), MONTHS[Number(b ?? e) - 1]];
      return value < 1 || value > 31 || name === undefined ? null : `on ${value} ${name}${c ?? f ? ` ${c ?? f}` : ""}`;
    }],
    ...near.map(([source, word]): Rule => [`(?:${source})\\s+(?:(?:{ON})\\s+)?({D})(?:\\.|º|°|er)?\\s*(?:(?:${own.of})\\s+)?({MONTH})`, ([, value, name]) => date(word, value, name)]),
    [`(?:(?:{ON})\\s+)?({D})(?:\\.|º|°|er)?\\s*(?:(?:${own.of})\\s+)?({MONTH})(?:\\s+(?:(?:${own.of}|del)\\s+)?(\\d{4}))?`, ([, value, name, year]) => date("on", value, name, year)],
    // Clocks
    ...near.slice(0, 2).map(([source, word]): Rule => [`(?:${source})\\s*(?:(?:${own.at})\\s+)?${HOUR}`, (found) => {
      const time = hour(found[1] ?? "", found[2]);
      // "By 6" is an hour only when it looks like one.
      return time === null ? null : `${word} ${/^\d+$/.test(time.text) ? `${time.text}:00` : time.text}`;
    }]),
    [`(?:${own.at})\\s*${HOUR}(?=(\\s+(?:${own.counted})${R})?)`, clocked("at")],
    [`(?:${own.after})\\s+${HOUR}`, (found) => { const time = hour(found[1] ?? "", found[2]); return time === null ? null : `at ${time.text} ${ASK}`; }],
    [`(${none(own.clockAlone)})(?:\\s*({PART}))?|(?<=${DONE}[\\s,]*)(${none(own.clock)})(?:\\s*({PART}))?(?=\\s*(?:${DONE}|$|[,.;!?]))`, ([, words, part, other, same]) => {
      const time = hour(words ?? other ?? "", part ?? same);
      return time === null ? null : `at ${time.text}${time.isAsked ? ` ${ASK}` : ""}`;
    }],
    // Repeats
    [`{EVERY}\\s+({N})\\s+(?:(${units.day})|(${units.week})|(${units.month})|(${units.year})|(${units.hour}))`, ([, count, days, weeks, months, years]) =>
      `every ${number(count)} ${days !== undefined ? "days" : weeks !== undefined ? "weeks" : months !== undefined ? "months" : years !== undefined ? "years" : "hours"}`],
    [`{EVERY}\\s+(${list})`, ([, words = ""]) => `every ${listed(words)}`],
    [`{EVERY}\\s+(?:(${units.day})|(${units.week})|(${units.month})|(${units.year}))`, ([, days, weeks, months]) => `every ${days !== undefined ? "day" : weeks !== undefined ? "week" : months !== undefined ? "month" : "year"}`],
    // Days of the week
    ...own.partOf.map(([source, english]): Rule => [`(?:${source})\\s+({D})(?:\\.(?!\\d))?(?!\\s*(?:(?:${own.of})\\s+)?{MONTH})`, ([, value]) => `on the ${number(value)}th in the ${english}`]),
    ...(own.glued ?? []).map(([source, english]): Rule => [`(?:(?:{ON})\\s+)?({WD})\\s*(?:${source})`, ([, name]) => `on ${day(name)} ${english}`]),
    [`(?:(?:{ON})\\s+)?({WD})\\s+(?:${own.nextWeek})|(?:${own.nextWeek})\\s+(?:(?:{ON})\\s+)?({WD})`, ([, first, second]) => `next ${day(first ?? second)}`],
    [`(?:(?:{ON})\\s+)?(?:(?:${own.next})\\s+({WD})|({WD})\\s+(?:${own.next}))`, nextDay],
    [own.nextWeek, "next week"],
    // "Lunedì 28": the number is its day.
    [`(?:(?:{ON})\\s+)?({WD})\\s+(?:(?:{ON})\\s+)?({D})\\.?(?=\\s*(?:$|[,.;!?]|${DONE}))`, ([, name, value]) => (number(value) > 31 ? null : `on the ${number(value)}th on ${day(name)}`)],
    // Two days of one plan. Before other words the second one may begin a plan of its own.
    [`(?:(?:{ON})\\s+)?({WD})\\s+{AND}\\s+(?:(?:{ON})\\s+)?({WD})(?=\\s*(?:$|[,.;!?]|${DONE}))`, ([, first, second]) => `on ${day(first)} and ${day(second)}`],
    ...near.map(([source, word]): Rule => [`(?:${source})\\s+(?:(?:{ON})\\s+)?({WD})`, ([, name]) => `${word} ${day(name)}`]),
    [`(?:${own.thisOne})\\s+({WD})`, ([, name]) => `this ${day(name)}`],
    [`(?:(?:{ON}|${own.of})\\s+)?({WD})`, ([, name]) => `on ${day(name)}`],
  ];
  const last: Rule[] = [
    // "Entro il 5", "il 5 alle dieci", "el 5". Before a thing it may be a number of them.
    [`(?:${own.by})\\s+(?:{THE}\\s+)?({D})\\.?(?=\\s*(?:$|[,.;!?]|${DONE}))`, ([, value]) => `by the ${number(value)}th`],
    [`{THE}\\s+({D})\\.?(?=\\s*(?:$|[,;!?]|${DONE}|\\.(?!\\d)))`, ([, value]) => `on the ${number(value)}th`],
    [`{THE}\\s+({D})\\.?(?=\\s+(?!{NOTVERB}${R})(?:{VERB})${R})`, ([, value]) => `on the ${number(value)}th`],
  ];
  // "Am 5. die Miete zahlen", "am fünften": where a day has a form of its own, it needs nothing after it. "Am ersten Abend" is no date.
  if (Object.keys(own.ordinals).length > 9) last.push([`{THE}\\s+(?:(\\d{1,2})\\.|({ORD}))(?=\\s+(?!(?:tag|abend|mal|stock|termin|januar)(?!\\p{L}))\\p{L})`, ([, digits, name]) => `on the ${digits ?? number(name)}th`]);
  // "Tengo una", "ho un" is what somebody has, half said: a bare number after what was read is an hour, and the note got a plan "Tengo" at one o'clock.
  const first = own.first.map(([source, gloss]): Rule => (typeof gloss === "string" && /^(?:there is|i want to)$/.test(gloss) ? [`(?:${source})(?!\\s+{N}\\s*(?:$|[,.;!?]))`, gloss] : [source, gloss]));
  const verb: Rule = [`(?!{NOTVERB}${R})(?:{VERB})`, ([word = ""]) => (own.isThing === undefined ? VERB + word : own.isThing(word) ? null : LAST_VERB + word)];
  const keep: Rule = [`\\[[ xX]\\]|\\S*(?:https?://|www\\.)\\S*|\\S+@\\S+|(?:${LOANS})`, ([word = ""]) => word];
  return {
    rules: [keep, ...first, ...shared, ...last, ...own.rules, verb].map(([source, gloss]) => ({ pattern: new RegExp(`(?:${L}|(?=\\[))(?:${expand(source)})(?:(?<=[.\\]\\s'])|${R})`, "giu"), gloss })),
    filler: new RegExp(`${L}(?:${own.filler})${R},?\\s*`, "giu"),
  };
};
const compiled = new Map<Foreign, Compiled>();
const rulesOf = (language: Foreign): Compiled => {
  const ready = compiled.get(language) ?? compile(WORDS[language]);
  compiled.set(language, ready);
  return ready;
};
/** "Ah, and dinner at eight": a sigh at the head of a sentence, in any of the languages. */
export const SIGH = /(^|[.!?]\s+)(?:ah|oh|ach\s+ja|ach|bon|allora|bueno|а|ой|ага)\s*,\s*/giu;
export const withoutFiller = (text: string, language: Foreign): string => text.replace(SIGH, "$1").replace(rulesOf(language).filler, "");

type Piece = { from: number; to: number; /** Where it stands in the gloss. */ at: number; end: number };
export type Gloss = { source: string; text: string; pieces: Piece[]; language: Foreign; /** Places of the letters before the accents were joined with them. */ origin: number[] | null };

/** "e" and its accent may come as two letters. They are one here, and the places are still those of the text. */
const joined = (text: string): { source: string; origin: number[] | null } => {
  const source = text.normalize("NFC");
  if (source === text) return { source, origin: null };
  const origin = [...text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)].flatMap((match) => Array.from({ length: match[0].normalize("NFC").length }, () => match.index));
  return { source, origin: [...origin, text.length] };
};
const read = (said: string, language: Foreign): Gloss => {
  const { source, origin } = joined(said);
  let rest = source.replace(/[’ʼ`]/g, "'");
  const found: { from: number; to: number; gloss: string }[] = [];
  const take = (from: number, to: number, gloss: string): void => {
    found.push({ from, to, gloss });
    rest = rest.slice(0, from) + DONE.repeat(to - from) + rest.slice(to);
  };
  // A sentence in English stays as it is: notes are mixed.
  for (const match of [...rest.matchAll(/[^.!?\n]+/g)]) {
    const words = wordsIn(match[0]);
    if (words.length > 2 && foreignOf(match[0]) === null && words.filter((word) => ENGLISH.has(word)).length * 3 > words.length) take(match.index, match.index + match[0].length, match[0]);
  }
  for (const { pattern, gloss } of rulesOf(language).rules) {
    for (const match of [...rest.matchAll(pattern)]) {
      if (match[0].trim() === "" || match[0].includes(DONE)) continue;
      const said = typeof gloss === "string" ? gloss : gloss([...match]);
      if (said === null) continue;
      take(match.index, match.index + match[0].length, said);
    }
  }
  for (const match of [...rest.matchAll(/(?<![\p{L}\p{N}])\p{Script=Latin}[\p{L}\p{N}'-]*/gu)]) take(match.index, match.index + match[0].length, `q${match[0]}`);
  let text = "";
  let done = 0;
  const pieces: Piece[] = [];
  for (const { from, to, gloss } of [...found].sort((a, b) => a.from - b.from)) {
    // Numbers and marks between the pieces are their own gloss.
    if (from > done) { pieces.push({ from: done, to: from, at: text.length, end: text.length + from - done }); text += source.slice(done, from); }
    // "l'ufficio" is two words in English.
    const gap = from === done && text !== "" && /[\p{L}\p{N}]$/u.test(text) ? " " : "";
    text += gap;
    pieces.push({ from, to, at: text.length, end: text.length + gloss.length });
    text += gloss;
    done = to;
  }
  if (done < source.length) { pieces.push({ from: done, to: source.length, at: text.length, end: text.length + source.length - done }); text += source.slice(done); }
  return { source, text, pieces, language, origin };
};
const KEPT = 40;
const cache = new Map<string, Gloss>();
/** The text in the words of the English rules. The same text is asked for many times in a row. */
export const glossed = (text: string, language: Foreign): Gloss => {
  const key = `${language} ${text}`;
  const ready = cache.get(key) ?? read(text, language);
  cache.delete(key);
  cache.set(key, ready);
  const oldest = cache.size > KEPT ? cache.keys().next().value : undefined;
  if (oldest !== undefined) cache.delete(oldest);
  return ready;
};

/** A place in the gloss as a place in the text of the person. */
export const placeIn = (gloss: Gloss, from: number, to: number): { from: number; to: number } => {
  const { from: start, to: end } = placeInSource(gloss, from, to);
  return { from: gloss.origin?.[start] ?? start, to: gloss.origin?.[end] ?? end };
};
const isPlain = ({ source, text }: Gloss, piece: Piece): boolean => text.slice(piece.at, piece.end) === source.slice(piece.from, piece.to);
const placeInSource = (gloss: Gloss, from: number, to: number): { from: number; to: number } => {
  const { pieces } = gloss;
  const first = pieces.find(({ end }) => end > from);
  const last = pieces.findLast(({ at }) => at < to);
  if (first === undefined || last === undefined) return { from: 0, to: 0 };
  return { from: isPlain(gloss, first) ? first.from + Math.max(0, from - first.at) : first.from, to: isPlain(gloss, last) ? last.from + Math.min(to, last.end) - last.at : last.to };
};

const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}':’-]*/gu;
/**
 * What the English rules have made of a gloss, in the words of the person again. Pieces were cut out of it and put in other places, so every word is
 * looked for with its neighbours, the nearest one first.
 */
export const restored = (gloss: Gloss, text: string): string => {
  const { source, pieces, text: whole, language } = gloss;
  const known = [...whole.matchAll(TOKEN)].map((match) => ({ word: match[0].toLowerCase(), piece: pieces.findIndex(({ at, end }) => at <= match.index && match.index < end), at: match.index }));
  const tokens = [...text.matchAll(TOKEN)].map((match) => ({ word: match[0].toLowerCase(), from: match.index, to: match.index + match[0].length }));
  let result = "";
  let done = 0;
  let near = 0;
  for (let index = 0; index < tokens.length;) {
    const token = tokens[index];
    if (token === undefined) break;
    const alike = (at: number): number => { let count = 0; while (known[at + count] !== undefined && known[at + count]?.word === tokens[index + count]?.word) count += 1; return count; };
    const places = known.flatMap(({ word }, at) => (word === token.word ? [{ at, score: alike(at) * 2 + (at >= near ? 1 : 0) + (index > 0 && known[at - 1]?.word === tokens[index - 1]?.word ? 1 : 0) }] : []));
    const best = places.reduce<{ at: number; score: number } | null>((most, one) => (most === null || one.score > most.score ? one : most), null);
    const piece = best === null ? undefined : pieces[known[best.at]?.piece ?? -1];
    if (best === null || piece === undefined) {
      // A word that was cut in the middle, or one the rules have added themselves: only what belongs to an hour is for the eyes of the person.
      const said = /^qx?x?\p{L}/u.test(token.word) ? text.slice(token.from, token.to).replace(/^qx?x?/, "") : /^(?:\d.*|[ap]m|at|for|min|minutes)$/.test(token.word) ? text.slice(token.from, token.to) : "";
      result += said === "" ? text.slice(done, token.from).trimEnd() : text.slice(done, token.from) + said;
      done = token.to;
      index += 1;
      continue;
    }
    let count = 1;
    while (known[best.at + count]?.piece === known[best.at]?.piece && known[best.at + count]?.word === tokens[index + count]?.word) count += 1;
    const last = tokens[index + count - 1] ?? token;
    // A plain piece holds several words and marks, and only this one is meant.
    const isSame = isPlain(gloss, piece);
    const own = known[best.at];
    const said = isSame && own !== undefined ? source.slice(piece.from + own.at - piece.at, piece.from + own.at - piece.at + token.word.length) : source.slice(piece.from, piece.to);
    if (isSame) count = 1;
    const between = text.slice(done, token.from);
    result += (/['’\s]$/.test(result) ? between.replace(/^ /, "") : between) + said;
    done = isSame ? token.to : last.to;
    near = best.at + count;
    index += count;
  }
  result += text.slice(done);
  const { at, minutes } = WORDS[language].spelled;
  const own = result.replace(/(?<!\p{L})at (?=\d)/gu, `${at} `).replace(/(?<!\p{L})for (\d+) min(?:utes)?(?!\p{L})/gu, minutes).replace(new RegExp(`\\s*(?<!\\p{L})${ASK}`, "gu"), "");
  return /^\p{Lu}/u.test(text) ? own.charAt(0).toUpperCase() + own.slice(1) : own;
};
/** A piece of the note as it stands there, when the rules have only cut it out. */
export const quoted = (gloss: Gloss, quote: string): string => {
  const at = gloss.text.indexOf(quote);
  if (at === -1) return restored(gloss, quote);
  const { from, to } = placeInSource(gloss, at, at + quote.length);
  return gloss.source.slice(from, to);
};

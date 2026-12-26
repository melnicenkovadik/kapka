/** What one more language is made of. Only words here and in the files beside it: the mechanics are once, in gloss.ts. */
export type Foreign = "it" | "es" | "fr" | "de";
export type Clock = { hour: number; minute: number };
type Part = "morning" | "afternoon" | "evening" | "night";
/** A regular expression without its borders, and what English says for it. `{WD}`, `{N}` and the other names in braces are listed in gloss.ts. */
export type Rule = [source: string, gloss: string | ((match: string[]) => string | null)];
type Plan = { quote: string; title: string; kind: "event" | "reminder" | "task"; day: string; time: string };
/** What the model on the phone is shown before a note in this language. */
export type Examples = {
  noFolder: string;
  plans: { text: string; plans: Plan[] }[];
  filed: [text: string, folder: string, title: string, tags: string[]][];
  shelves: [name: string, notes: string[]][];
  shelved: [text: string, folder: string, tags: string[]][];
  fixed: [said: string, fixed: string][];
};
export type Words = {
  /** Words that tell this language from the others. Nothing that is English too: "come", "die", "son". */
  common: string;
  numbers: Record<string, number>;
  /** "Primo", "ersten": days of a month that are not said as plain numbers. */
  ordinals: Record<string, number>;
  /** From Sunday. */
  weekdays: string[];
  months: string[];
  /** The time on a clock without the word before it, and how to read its groups. */
  clock: string;
  readClock: (match: (string | undefined)[], number: (word: string) => number) => Clock;
  /** A clock that is known as one without "at": "18h30", "10 Uhr". */
  clockAlone: string;
  parts: [source: string, part: Part][];
  /** "La sera del 31", "am Abend des 31.": the part of the day stands before its day. */
  partOf: [source: string, english: string][];
  /** "Dopo le quattro": some time later than that, so the person is asked. */
  after: string;
  at: string; by: string; until: string; from: string; to: string; and: string;
  /** Words before a day: "il", "am". `of` stands between a day and its month. */
  on: string; of: string;
  /** What stands before a number that is a day of the month: "il 5". */
  theDay: string;
  /** Things that are counted after a word that also stands before an hour: "alle tre bambine", "a las 3 amigas". */
  counted: string;
  /** "Le lundi", "il lunedì": every Monday or this one, so the person is asked. */
  habit?: string;
  /** "Montagabend": a part of the day grown to its day. */
  glued?: [source: string, english: string][];
  every: string; next: string; thisOne: string; nextWeek: string;
  in: string; for: string; before: string;
  /** After a length: "eine Stunde lang". */
  lasting: string;
  units: { minute: string; hour: string; day: string; week: string; month: string; year: string };
  half: string; halfHour: string; hourAndHalf: string;
  /** Read before dates and hours, and after them. */
  first: Rule[]; rules: Rule[];
  /** An action: the infinitives by their ending, the orders by a list. `notVerbs` have the same ending. */
  verbs: string; notVerbs: string;
  /** "Essen" and "Treffen" are things, "essen" is an action. */
  isThing?: (word: string) => boolean;
  filler: string;
  /** How a range of hours is said when it is written anew for the model: "alle 9 per 120 minuti". */
  spelled: { at: string; minutes: string };
  folders: { shopping: string[]; work: string[]; ideas: string[]; todo: string[]; personal: string[] };
  /** The last touch to a title: "den Müll rauszubringen" is called "Müll rausbringen". */
  polish?: (title: string) => string;
  examples: Examples;
};

/** "tonight" for "stasera": one rule in a line, the alternatives before the arrow. */
export const lines = (text: string): Rule[] =>
  text.split("\n").map((line) => line.trim()).filter((line) => line !== "").map((line): Rule => {
    const at = line.lastIndexOf("=>");
    return [line.slice(0, at).trim(), line.slice(at + 2).trim()];
  });
/** "con=with": single words in one rule. The gloss of a verb begins with "qx", see gloss.ts. */
export const dictionary = (text: string): Rule => {
  const words = new Map(text.trim().split(/\s+/).flatMap((pair) => { const [names = "", gloss = ""] = pair.split("="); return names.split("|").map((name): [string, string] => [name, gloss.replace(/_/g, " ")]); }));
  return [[...words.keys()].sort((a, b) => b.length - a.length).join("|"), ([word = ""]) => words.get(word.toLowerCase()) ?? null];
};
/** "zero uno due": every word is the number of its place. */
export const counted = (words: string): Record<string, number> =>
  Object.fromEntries(words.trim().split(/\s+/).flatMap((names, value) => names.split("/").map((name): [string, number] => [name.replace(/_/g, " "), value])));

type Hands = { oclock: string; and: string; minus: string; half: string; quarter: string; threeQuarters: string; noon: string; midnight: string };
/** "Sette e mezza", "siete menos cuarto", "sept heures trente": the three of them build an hour in one way. */
export const romanceClock = ({ oclock, and, minus, half, quarter, threeQuarters, noon, midnight }: Hands): Pick<Words, "clock" | "readClock"> => ({
  clock:
    `(?:(\\d{1,2})[:.](\\d{2})|(\\d{1,2})\\s*h\\s*(\\d{2})|(?:(${noon})|(${midnight})|({H})(?:\\s*(?:${oclock})(?!\\p{L}))?)` +
    `(?:\\s+(?:${and})\\s+(?:(${threeQuarters})|(${quarter})|(${half})|({MM}))(?!\\p{L})|\\s+(?:${minus})\\s+(?:(${quarter})|({MM}))(?!\\p{L})|\\s+({MB})(?!\\p{L}))?)(?:\\s*(?:${oclock})(?!\\p{L}))?`,
  readClock: ([, hour, minute, hourH, minuteH, isNoon, isMidnight, named, three, one, mid, past, lessQuarter, less, bare], number) => {
    if (hour !== undefined || hourH !== undefined) return { hour: Number(hour ?? hourH), minute: Number(minute ?? minuteH) };
    const base = isNoon !== undefined ? 12 : isMidnight !== undefined ? 0 : number(named ?? "");
    const back = lessQuarter !== undefined ? 15 : less !== undefined ? number(less) : 0;
    if (back > 0) return { hour: base === 0 ? 23 : base > 12 ? base - 1 : (base + 11) % 12 || 12, minute: 60 - back };
    return { hour: base, minute: three !== undefined ? 45 : one !== undefined ? 15 : mid !== undefined ? 30 : number(past ?? bare ?? "0") };
  },
});

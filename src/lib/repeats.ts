import { ANY_WEEKDAY, EACH, EN_HOURS, HALF, ORDINAL, saidParts, W } from "./parse-date";

/** A repeat of the app has one day and one hour. "Every Tuesday and Thursday" and "twice a day, at eight and at twenty" are several plans with one name. */
type List = { /** The words that stay in the text. */ first: string; /** What stands there in the other plans. */ others: string[] };
export type Folded = { text: string; lists: List[]; /** Repeats that the app does not have: a plan beside them is asked about. */ doubts: string[] };

const AND = "(?:і|й|та|и|and|&)";
const GAP = `(?:\\s*,\\s*(?:${AND}\\s+)?|\\s+(?:${AND}\\s+)?)`;
const DAYS = new RegExp(`(?<![${W}])((?:${EACH}|по)\\s+|що|on\\s+(?=[a-z]+days(?![a-z])))((?:${ANY_WEEKDAY})s?)((?:${GAP}(?:(?:${EACH}|по|on|в|у|во)\\s+|що)?(?:${ANY_WEEKDAY})s?)+)(?![${W}])`, "gi");
const ONE_DAY = new RegExp(`(?<![${W}])(?:що)?(${ANY_WEEKDAY})(?=s?(?![${W}]))`, "gi");
/** "У вівторок і четвер": two days of one week. A preposition before the second one may begin another plan. */
const TWO_DAYS = new RegExp(`(?<![${W}])((?:on|в|у|во)\\s+)(${ANY_WEEKDAY})\\s+${AND}\\s+(${ANY_WEEKDAY})(?![${W}])`, "i");

const TIMES = "(?:двічі|тричі|дважды|трижды|(?:два|дві|три|чотири|четыре|\\d)\\s+раз[иа]?|twice|(?:two|three|four|\\d)\\s+times)";
const A_DAY = new RegExp(`(?<![${W}])${TIMES}\\s+(?:на|в|a|per|each|every)\\s+(?:день|добу|сутки|day)(?![${W}])`, "i");
const DAILY = new RegExp(`(?<![${W}])(?:щодня|щоденно|щодень|ежедневно|every\\s+day|daily|${EACH}\\s+день)(?![${W}])`, "i");
const UNIT = "(?:хвилин|минут|годин|час|д[енр]|тиж|недел|неділ|м[іе]с|р[іо]к|год|лет|minute|hour|day|week|month|year)[а-яіїєґёa-z]*";
const NUMBER = "(?:\\d+|дв[аіе]|три|чотири|четыре|п'?ять|пять|шість|шесть|сім|семь|вісім|восемь|десять|дванадцять|двенадцать|пів|пол|друг\\S*|втор\\S*|трет\\S*|two|three|four|five|six|eight|ten|twelve|other|second|third|few|couple\\s+of|кілька|несколько)";
const UNKNOWN = new RegExp(`(?<![${W}])(?:${EACH}\\s+${NUMBER}\\s+(?:${UNIT}|${ANY_WEEKDAY})|(?:${TIMES}|раз|once)\\s+(?:на|в|у|a|per|an|every)\\s+(?:${NUMBER}\\s+)?${UNIT}|через\\s+(?:день|раз))(?![${W}])`, "i");
const ONCE_A_DAY = /^(?:раз|once)\s+(?:на|в|a|per)\s+(?:день|day)$/i;

const HOUR = `(?:\\d{1,2}(?::\\d{2})?|(?:${ORDINAL})ь?ій|${EN_HOURS})`;
/** "О восьмій та двадцятій": the second hour borrows the "о" of the first. */
const BARE_HOUR = new RegExp(`((?:^|\\s)(об?|at|в)\\s+${HOUR}(?:\\s+(?:${HALF}|часов|часа|годині))?(?:\\s*,\\s*(?:${AND}\\s+)?|\\s+${AND}\\s+))(?=${HOUR}(?![${W}]))`, "gi");

const foldHours = (text: string, now: Date, isMany: boolean): { text: string; list: List | null } => {
  const spelled = text.replace(BARE_HOUR, "$1$2 ");
  const parts = saidParts(spelled, now).sort((a, b) => a.from - b.from);
  const gap = new RegExp(`^${GAP}$`, "i");
  const isJoined = new RegExp(`[,]|${AND}`, "i");
  for (let at = 0; at < parts.length; at += 1) {
    const run = parts.slice(at, at + 1);
    if (run[0]?.hasHour !== true || run[0].hasDay) continue;
    let hasAnd = false;
    for (const part of parts.slice(at + 1)) {
      const between = spelled.slice(run[run.length - 1]?.to, part.from);
      if (!part.hasHour || part.hasDay || !gap.test(between)) break;
      hasAnd ||= isJoined.test(between.trim());
      run.push(part);
    }
    const [first, last, ahead] = [run[0], run[run.length - 1], parts[at - 1]];
    if (run.length < 2 || last === undefined || (!hasAnd && !isMany)) continue;
    // "Stand-up at nine and at ten a call": each hour has its own plan. Here all of them stand on one side of it.
    const isBeside = ahead !== undefined && ahead.hasDay && /^[\s,]*$/.test(spelled.slice(ahead.to, first.from));
    if (!isMany && !isBeside && !/^\s*(?:$|[.!?;\n])/.test(spelled.slice(last.to))) continue;
    const words = run.map(({ from, to }) => spelled.slice(from, to));
    return { text: spelled.slice(0, first.from) + (words[0] ?? "") + spelled.slice(last.to), list: { first: words[0] ?? "", others: words.slice(1) } };
  }
  return { text, list: null };
};

/** One sentence. */
export const foldRepeats = (sentence: string, now: Date): Folded => {
  const lists: List[] = [];
  const doubts: string[] = [];
  let text = sentence.replace(DAYS, (_, each: string, first: string, more: string) => {
    const head = /^on\s/i.test(each) ? "every " : each;
    const said = `${head}${first.replace(/(day)s$/i, "$1")}`;
    lists.push({ first: said, others: [...more.matchAll(ONE_DAY)].map(([, day = ""]) => `${head}${day}`) });
    return said;
  }).replace(TWO_DAYS, (_, prep: string, first: string, second: string) => {
    lists.push({ first: `${prep}${first}`, others: [`${prep}${second}`] });
    return `${prep}${first}`;
  });
  const many = A_DAY.exec(text);
  if (many !== null) {
    const daily = /[a-z]$/i.test(many[0]) ? "every day" : "щодня";
    text = text.slice(0, many.index) + daily + text.slice(many.index + many[0].length);
    const folded = foldHours(text, now, true);
    text = folded.text;
    if (folded.list === null) doubts.push(daily);
    else lists.push(folded.list);
  } else if (DAILY.test(text) || lists.length > 0 || /(?:о|об|at|в)\s+\S+(?:\s+\S+){0,2}(?:,|\s+(?:і|й|та|и|and))\s+(?:о|об|at|в)\s/i.test(text)) {
    const folded = foldHours(text, now, false);
    text = folded.text;
    if (folded.list !== null) lists.push(folded.list);
  }
  const unknown = UNKNOWN.exec(text);
  if (unknown !== null && !ONCE_A_DAY.test(unknown[0])) doubts.push(unknown[0]);
  return { text, lists, doubts };
};

/** The clause itself and what it says about the other days and hours. */
export const unfold = (clause: string, lists: List[]): string[] =>
  lists.reduce<string[]>((all, { first, others }) => all.flatMap((one) => (one.includes(first) ? [one, ...others.map((other) => one.replace(first, () => other))] : [one])), [clause]);

import { settle } from "./corrected";
import { isSameDay, occurrencesBetween, startOfDay, toOffsetIso } from "./dates";
import { comesByItself, detectLanguage, hasTalk, planTitle, startsWithVerb, type StructureItem } from "./heuristic";
import { foreignOf } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import { findDates } from "./length";
import { type DateSpan, dateSpans, parseDate, readingOf, saidDates, saidParts, type SaidDates } from "./parse-date";
import type { Repeat } from "./types";
import { doubtHours, unsureHours, withoutMarks } from "./unsure-hours";

type Moment = { title: string; dueAt: number | null; repeat?: Repeat | null; /** Where in the note it was read, see `StructureItem`. */ quote?: string };
/** `was`: the plan as Kapka left it, each time, before the person renamed or moved it. */
export type Known = Moment & { doneAt?: number | null; was?: Moment[] };

const words = (title: string): string[] => title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2).map((word) => word.slice(0, 5));
/** What a plan is about: "Call Bob" and "Call Alice" share only the verb, and that makes them no closer. */
const topic = (title: string, language: Foreign | null = foreignOf(title)): string[] => {
  const all = words(title);
  // A German verb stands at the end: "Mama anrufen".
  const rest = startsWithVerb(title, language) ? words(title.trim().replace(language === "de" && !startsWithVerb(title.trim().split(/\s+/)[0] ?? "", language) ? /\S+$/ : /^\S+/, "")) : all;
  return rest.length > 0 ? rest : all;
};
const isAlike = (a: string, b: string, language?: Foreign | null): boolean => {
  if (!shareWord(a, b, language)) return false;
  const [left, right] = [words(a), words(b)];
  const shared = left.filter((word) => right.some((other) => isOneWord(word, other))).length;
  const [short, long] = [Math.min(left.length, right.length), Math.max(left.length, right.length)];
  // "Call the plumber" and "Call the plumber the sink is leaking again" are one plan said shorter.
  return shared * 2 >= long || (short >= 2 && shared === short);
};

/** Every word of a title or a quote already stands in the plan of the rules. */
const isInside = (text: string, title: string): boolean => {
  const [own, there] = [words(text), words(title)];
  return own.length > 0 && own.every((word) => there.includes(word));
};

/** One word in two forms or two close languages: "врач" and "врачу", "мама" and "маме". */
const isOneWord = (a: string, b: string): boolean => {
  const least = Math.max(3, Math.max(a.length, b.length) - 2);
  return a.slice(0, least) === b.slice(0, least);
};
const shareWord = (a: string, b: string, language?: Foreign | null): boolean => topic(a, language).some((word) => topic(b, language).some((other) => isOneWord(word, other)));

/** Letters of two alphabets inside one word: a small model lost its way. */
export const isMixed = (text: string): boolean => /[a-z][а-яіїєґё]|[а-яіїєґё][a-z]/i.test(text);

/** Two dates of one repeat are one moment: a daily plan has moved on since it was made. */
const isSameMoment = (a: Moment, b: Moment): boolean => {
  // "Today at eight" and "every day at eight" begin at one moment and are two plans.
  if ((a.repeat ?? null) !== (b.repeat ?? null)) return false;
  if (a.dueAt === b.dueAt) return true;
  if (a.dueAt === null || b.dueAt === null || a.repeat == null) return false;
  const [first, last] = [Math.min(a.dueAt, b.dueAt), Math.max(a.dueAt, b.dueAt)];
  return occurrencesBetween(first, a.repeat, last, last + 1).length > 0;
};
/** For plans without a quote, made by hand or before quotes were kept: the title and the moment together, never one of them. */
export const isSamePlan = (a: Moment, b: Moment): boolean => a.title.trim().toLowerCase() === b.title.trim().toLowerCase() && isSameMoment(a, b);
/** "Dinner at seven", read once as the morning and once as the evening. */
const isOtherHalf = (a: Moment, b: Moment): boolean => a.dueAt !== null && b.dueAt !== null && Math.abs(a.dueAt - b.dueAt) === 12 * 3_600_000;
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Read from the same words. One sentence may hold two plans, so the name or the moment has to agree as well. */
const isSamePlace = (a: Moment, b: Moment): boolean =>
  a.quote !== undefined && b.quote !== undefined && plain(a.quote) === plain(b.quote) && (isSameMoment(a, b) || shareWord(a.title, b.title));
/** The one meaning of "the same plan", for the rules, a model, "Sort again" and Ask. */
const answersFor = (plan: Known, item: Moment): boolean => [plan, ...(plan.was ?? [])].some((one) => isSamePlace(one, item) || isSamePlan(one, item));

/** Plans the note does not have yet. A finished plan is history and hides nothing. */
export const newPlans = <T extends Moment>(found: T[], known: Known[]): T[] =>
  found.filter((item) => !known.some((plan) => plan.doneAt == null && answersFor(plan, item)));
/** Not the same plan by its words, but maybe by its meaning: another wording at the same moment or at the other reading of the same hour, or one that is finished. The person decides. */
export const isMaybeKnown = (item: Moment, known: Known[]): boolean =>
  known.some((plan) => answersFor(plan, item) || ((isSameMoment(plan, item) || isOtherHalf(plan, item)) && (isAlike(plan.title, item.title) || isInside(item.title, plan.title))));

type Row = { dueAt: number | null; allDay: boolean; quotes: (string | undefined)[] };
/** "Tomorrow at ten, no, on Saturday": the plan is on Saturday, so "tomorrow" says nothing about it any more. Only what another word of the same plan has replaced. */
const withoutCancelled = <T extends Row>(text: string, now: Date, marks: { from: number; to: number; row: T }[]): { from: number; to: number; row: T }[] => {
  const parts = saidParts(text, now).sort((a, b) => a.from - b.from);
  const agrees = ({ from, to }: DateSpan, { dueAt }: Row, isDay: boolean): boolean => {
    const own = parseDate(text.slice(from, to), now).dueAt;
    return own !== null && dueAt !== null && (isDay ? isSameDay(own, dueAt) : readingOf(own.getTime(), false) === readingOf(dueAt, false));
  };
  const partsOf = (row: T): DateSpan[] => marks.filter((mark) => mark.row === row).flatMap((mark) => parts.filter((part) => part.from >= mark.from && part.to <= mark.to));
  return marks.flatMap(({ from, to, row }) => {
    const own = partsOf(row);
    const isReplaced = (part: DateSpan): boolean =>
      ([["hasDay", true], ["hasHour", false]] as const).some(([kind, isDay]) => part[kind] && !agrees(part, row, isDay) && own.some((other) => other[kind] && agrees(other, row, isDay)));
    const cancelled = own.filter((part) => part.from >= from && part.to <= to && isReplaced(part));
    // What is left of the phrase, without the spaces and commas at its ends.
    return [...cancelled, { from: to, to }].map((part, index) => ({ from: cancelled[index - 1]?.to ?? from, to: part.from })).flatMap((piece) => {
      const said = text.slice(piece.from, piece.to);
      const start = piece.from + said.length - said.replace(/^[\s,.]+/, "").length;
      const end = start + said.trim().replace(/^[\s,.]+|[\s,.]+$/g, "").length;
      return end > start ? [{ from: start, to: end, row }] : [];
    });
  });
};

/**
 * The words about time that are shown in colour in a text: only those that some plan was read from, so every coloured word has its plan. `bare`: plans with a date whose words are not in the text.
 */
export const markDates = <T extends Row>(text: string, now: Date, rows: readonly T[]): { marks: { from: number; to: number; row: T }[]; bare: T[] } => {
  const dated = rows.filter(({ dueAt }) => dueAt !== null);
  const lower = text.toLowerCase();
  const isFrom = ({ dueAt, quotes }: Row, from: number, to: number): boolean => {
    const phrase = text.slice(from, to).replace(/[\s.,;:!?]+$/, "");
    const said = quotes.filter((quote) => quote !== undefined);
    const places = said.map((quote) => ({ quote, at: lower.indexOf(quote.toLowerCase()) }));
    if (places.some(({ quote, at }) => (at === -1 ? ` ${plain(quote)} `.includes(` ${plain(phrase)} `) : at <= from && from + phrase.length <= at + quote.length))) return true;
    if (dueAt === null || places.some(({ at }) => at !== -1)) return false;
    const own = parseDate(phrase, now);
    return own.dueAt !== null && [own.allDay, true].some((allDay) => readingOf(own.dueAt?.getTime() ?? 0, allDay) === readingOf(dueAt, allDay));
  };
  const whole = findDates(text, now).flatMap(({ from, to }) => { const row = dated.find((one) => isFrom(one, from, to)); return row === undefined ? [] : [{ from, to, row }]; });
  const marks = settle(text, now).text === text ? whole : withoutCancelled(text, now, whole);
  return { marks, bare: dated.filter((row) => !findDates(text, now).some(({ from, to }) => isFrom(row, from, to))) };
};

type Corrected = { /** Already there in other words. */ isKnown: boolean; /** The plan whose words were corrected. */ planId?: string };
/**
 * The person has corrected the note since: "tomorrow" became "tomorrow at ten", "мамі" became "маму", the whole text was translated.
 * Such a plan is not new. `text`: the note as it is now; a plan whose words still stand in it is not looked for.
 */
export const corrections = <T extends Moment>(found: T[], known: (Known & { id: string })[], text: string): Map<T, Corrected> => {
  const [now, quotes] = [plain(text), new Set(found.flatMap(({ quote }) => (quote === undefined ? [] : [plain(quote)])))];
  const free = known.flatMap((plan) => {
    const quote = plan.was?.findLast((one) => one.quote !== undefined)?.quote;
    return plan.doneAt != null || quote === undefined || now.includes(plain(quote)) || quotes.has(plain(quote)) ? [] : [{ plan, quote }];
  });
  /** What the words say about time, whoever says it and when. */
  const said = (quote: string): string => { const { dueAt, allDay, repeat } = parseDate(quote, new Date()); return `${dueAt?.getTime() ?? ""} ${allDay} ${repeat}`; };
  const result = new Map<T, Corrected>();
  for (const item of found) {
    const { quote } = item;
    if (quote === undefined || known.some((plan) => plan.doneAt == null && answersFor(plan, item))) continue;
    const at = free.findIndex((one) => {
      const isTranslated = detectLanguage(one.quote, "uk") !== detectLanguage(quote, "uk") && said(one.quote) === said(quote) && parseDate(quote, new Date()).dueAt !== null;
      return isTranslated || [one.plan, ...(one.plan.was ?? [])].some(({ title }) => isAlike(title, item.title));
    });
    const own = free[at];
    if (own === undefined) continue;
    free.splice(at, 1);
    // A date that was only taken out of the text takes no reminder away.
    result.set(item, item.dueAt === null || said(own.quote) === said(quote) ? { isKnown: true } : { isKnown: false, planId: own.plan.id });
  }
  return result;
};

/**
 * What the rules found stays as they said it: a model neither renames a plan (unless the rules left a piece of the talk in its name), nor moves it, nor removes it. It fills what is
 * empty (a date the rules did not see, the hour of a day, the length, the place, "this is an event") and adds plans of its own.
 * WHY: a model that renamed "Stand-up, 9:00" to the call at eleven cost the person both.
 * One place in the text that names an hour or a day has one reading, the one of the rules: "dinner on Saturday at seven" at 19:00
 * and the same words of a model at 7:00 are one plan, whatever the model calls it. Two plans at one moment are still two.
 * A tick means that the rules and the model read the same day and hour. Where they do not, or only the model has seen the plan, the person is asked.
 * `said`: what the text can mean. A date outside it was never said: the plan stays, without a date.
 * An hour that belongs to another plan of the rules was not said for this one either.
 */
export const mergePlans = (model: (StructureItem & { quote?: string })[], rules: StructureItem[], said: SaidDates, now: Date): StructureItem[] => {
  const { language } = said;
  const time = ({ dueAt }: StructureItem) => (dueAt === null ? null : Date.parse(dueAt));
  const day = ({ dueAt }: StructureItem) => dueAt?.slice(0, 10);
  // WHY by the minute: the model gets and gives seconds, the clock of the phone has milliseconds, and "in two hours" is counted from both.
  const minute = (at: number): number => Math.floor(at / 60_000);
  const moments = new Map([...said.moments].map((at) => [minute(at), at]));
  /** The words behind this date are all used by the rules, and they read them differently. */
  const asRulesRead = <T extends StructureItem>(item: T): T => {
    const at = time(item);
    if (at === null || rules.some((rule) => time(rule) === at || (item.allDay && day(rule) === day(item)))) return item;
    const other = said.either.flatMap(([a, b]) => (a === at ? [b] : b === at ? [a] : []));
    const chosen = rules.find((rule) => other.includes(time(rule) ?? NaN));
    if (chosen !== undefined) return { ...item, dueAt: chosen.dueAt, allDay: chosen.allDay };
    const reading = readingOf(at, item.allDay);
    const users = rules.filter((rule) => { const own = time(rule); return own !== null && (item.allDay || !rule.allDay) && readingOf(own, item.allDay) === reading; });
    if (users.length === 0 || users.length < said.readings.filter((one) => one === reading).length) return item;
    const own = users.find((rule) => isAlike(rule.title, item.title, language)) ?? users.find((rule) => day(rule) === day(item));
    if (own !== undefined) return { ...item, dueAt: own.dueAt, allDay: own.allDay };
    // The hour belongs to a plan of another day: this one has only its day, and the person decides.
    return item.allDay ? item : { ...item, kind: "task", dueAt: toOffsetIso(startOfDay(new Date(at))), allDay: true, isDoubtful: true };
  };
  // "Remind me 15 minutes before": the rules keep it with their plan, and the model makes a second one of it.
  const isLead = (item: StructureItem): boolean => rules.some(({ dueAt, lead }) => dueAt !== null && lead !== undefined && item.dueAt !== null && Date.parse(dueAt) - lead * 60_000 === Date.parse(item.dueAt));
  /** The date as the model gave it, when the text has such a date: `asRulesRead` changes the other one. */
  const heard = new Map<StructureItem, StructureItem>();
  const found = model.filter((item) => !isLead(item)).map((raw) => {
    const item = { ...raw, title: planTitle(raw.title) };
    if (item.dueAt === null) return item;
    const moment = moments.get(minute(Date.parse(item.dueAt)));
    if (moment !== undefined) {
      const dated = { ...item, dueAt: moment === Date.parse(item.dueAt) ? item.dueAt : toOffsetIso(moment) };
      const read = asRulesRead(dated);
      heard.set(read, dated);
      return read;
    }
    return { ...item, kind: "task" as const, dueAt: null, allDay: false, repeat: null };
  });
  /** The model hears another day or hour in the same words, and it is not that of another plan: nobody can say who is right but the person. */
  const isArgued = (rule: StructureItem, own: StructureItem): boolean => {
    const other = heard.get(own);
    if (other === undefined || rule.dueAt === null || rules.some((one) => one !== rule && time(one) === time(other))) return false;
    return (rule.repeat === null && day(rule) !== day(other)) || (!rule.allDay && !other.allDay && rule.dueAt.slice(11, 16) !== other.dueAt?.slice(11, 16));
  };
  /** One of them has no date, both have the same, or one names the day and the other its hour. */
  const canBeOne = (rule: StructureItem, item: StructureItem): boolean =>
    rule.dueAt === null || item.dueAt === null || time(rule) === time(item) || ((rule.allDay || item.allDay) && day(rule) === day(item));
  /** The day or the hour stands in another sentence and belongs to the plan there. */
  const isElsewhere = (rule: StructureItem, item: StructureItem): boolean => {
    const at = time(item);
    const own = rule.quote === undefined ? undefined : said.sentences.find(({ text }) => plain(text).includes(plain(rule.quote ?? "")));
    if (at === null || own === undefined) return false;
    return [true, false].filter((allDay) => allDay || !item.allDay).some((allDay) => {
      const reading = readingOf(at, allDay);
      return !own.readings.includes(reading) && !(allDay && day(rule) === day(item))
        && rules.some((other) => { const taken = time(other); return other !== rule && taken !== null && (allDay || !other.allDay) && readingOf(taken, allDay) === reading; });
    });
  };
  const kept = rules.map((rule) => ({ rule, own: null as StructureItem | null }));
  const added: StructureItem[] = [];
  const claim = (isSame: (rule: StructureItem, item: StructureItem & { quote?: string }) => boolean) => (item: StructureItem & { quote?: string }): boolean => {
    const free = kept.find(({ rule, own }) => own === null && canBeOne(rule, item) && isSame(rule, item));
    if (free !== undefined) free.own = item;
    return free === undefined;
  };
  const others = found
    .filter(claim((rule, item) => rule.title.toLowerCase() === item.title.toLowerCase()))
    .filter(claim((rule, item) => isAlike(rule.title, item.title, language)))
    // At one moment a common word is enough: "Doctor" and "Visit the doctor" would ring twice.
    .filter(claim((rule, item) => rule.dueAt !== null && time(rule) === time(item) && shareWord(rule.title, `${item.title} ${item.quote ?? ""}`, language)))
    // The same words on another date, or the same repeat with another beginning: the date of the rules stays.
    .filter((item) => { const free = kept.find(({ rule, own }) => own === null && (rule.title.toLowerCase() === item.title.toLowerCase() || (rule.repeat !== null && rule.repeat === item.repeat && isAlike(rule.title, item.title, language)))); if (free !== undefined) free.own = item; return free === undefined; })
    // One sentence names two days, and the person is asked about it once: the other day of it is not a second plan.
    .filter((item) => !rules.some((rule) => rule.isDoubtful === true && rule.quote !== undefined && time(rule) !== time(item) && isAlike(rule.title, item.title, language) && said.sentences.some(({ text, readings }) => plain(rule.quote ?? "") === plain(text) && [true, false].every((allDay) => (allDay ? [rule, item] : item.allDay ? [] : [item]).every((one) => readings.includes(readingOf(time(one) ?? 0, allDay)))))))
    // "In the evening, about seven, dial mom" as "Call mom" at seven in the morning: the other half of the same day, and the rules have heard which one it is.
    .filter((item) => !rules.some((rule) => rule.isDoubtful !== true && !rule.allDay && !item.allDay && rule.dueAt?.slice(0, 10) === item.dueAt?.slice(0, 10) && Math.abs((time(rule) ?? 0) - (time(item) ?? 0)) === 12 * 60 && shareWord(rule.title, item.title, language)))
    // The rules may have glued two plans together, so one plan of theirs can answer for several of the model.
    .filter((item) => !rules.some((rule) => canBeOne(rule, item) && (isInside(item.title, rule.title) || (rule.dueAt !== null && time(rule) === time(item) && shareWord(rule.title, item.title, language)) || (item.quote !== undefined && isInside(item.quote, rule.title)))));
  const isWeather = (text: string): boolean => comesByItself(parseDate(text, now, language).rest, language);
  /** Every sentence that names the day of this plan is of one kind. */
  const isOnly = (item: StructureItem, isKind: (text: string) => boolean): boolean => {
    const at = time(item);
    const there = at === null ? [] : said.sentences.filter(({ readings }) => readings.includes(readingOf(at, true)) || readings.includes(readingOf(at, false)));
    return there.length > 0 && there.every(({ text }) => isKind(text));
  };
  for (const item of others) {
    // "Tomorrow it will rain" as "Weather forecast for tomorrow".
    if (isWeather(item.title) || isOnly(item, (text) => text.split(/[,;]/).every(isWeather))) continue;
    // WHY always a question: the rules have read these words too and made no plan of them. "On Monday we went to the notary at ten" became an event of next Monday.
    added.push({ ...item, isDoubtful: true });
  }
  const filled = kept.map(({ rule, own }): StructureItem => {
    // The same words on another day are the same plan, but nothing of that day belongs to it.
    if (own === null) return rule;
    if (isArgued(rule, own)) return { ...rule, isDoubtful: true };
    if (!canBeOne(rule, own)) return rule;
    const isTaken = isElsewhere(rule, own) || !own.allDay && rules.some((other) => other !== rule && !other.allDay && time(other) !== null && time(other) === time(own));
    const isFuller = own.dueAt !== null && !isTaken && (rule.dueAt === null || (rule.allDay && !own.allDay));
    // The rules did not know such a sentence, and the model reads the same plan in it. A guess about an hour is nobody's to settle but the person's.
    const { isDoubtful, isUnknown, ...sure } = rule;
    const isSettled = isDoubtful === true && isUnknown === true && own.isDoubtful !== true && time(rule) === time(own);
    const date = isFuller ? own : rule;
    return {
      // A piece of the talk in the name of the rules, and a name without it that adds no word of its own.
      ...(isSettled ? sure : rule), ...(hasTalk(rule.title, language) && !hasTalk(own.title, language) && own.title.length < rule.title.length && isInside(own.title, rule.title) ? { title: own.title } : {}), dueAt: date.dueAt, allDay: date.allDay, repeat: rule.repeat ?? date.repeat, kind: own.kind === "event" && date.dueAt !== null ? "event" : isFuller ? own.kind : rule.kind,
      // A day or an hour that only the model has seen: "open from 9 to 20, on Saturday buy paint" bought it at nine.
      ...(isFuller ? { isDoubtful: true } : {}),
      minutes: rule.minutes ?? own.minutes ?? null, ...(own.place === undefined ? {} : { place: own.place }),
    };
  });
  return [...filled, ...added].sort((a, b) => (time(a) ?? Infinity) - (time(b) ?? Infinity));
};

/**
 * The model leads: it has read the whole note, so its plans, their names and their dates are the answer, and the rules stand under it.
 * WHY: people do not dictate in clean sentences. "Tomorrow the parcel, it is there until Wednesday, and call mom at seven, probably" became four plans of the rules
 * ("Probably", "It is there"), and a model that had read it right could take none of them away (talk.test.ts).
 * The rules still check every date (one that the text cannot mean is a question), give what the model left empty, and keep a certain plan that it has missed.
 * Only for a model on a server. One in the phone misses more, there the rules lead: `mergePlans`.
 */
export const mergeLed = (model: (StructureItem & { quote?: string })[], rules: StructureItem[], said: SaidDates, now: Date): StructureItem[] => {
  const { language } = said;
  const time = ({ dueAt }: StructureItem): number | null => (dueAt === null ? null : Math.floor(Date.parse(dueAt) / 60_000));
  const day = ({ dueAt }: StructureItem): string | undefined => dueAt?.slice(0, 10);
  const moments = new Set([...said.moments].map((at) => Math.floor(at / 60_000)));
  const isLead = (item: StructureItem): boolean => rules.some((rule) => rule.lead !== undefined && item.dueAt !== null && (time(rule) ?? 0) - rule.lead === time(item));
  const own = model.filter((item) => !isLead(item)).map((item) => ({ ...item, title: planTitle(item.title) }));
  const isNamed = (rule: StructureItem, item: StructureItem & { quote?: string }): boolean =>
    isAlike(rule.title, item.title, language) || isInside(item.title, rule.title) || isInside(rule.title, `${item.title} ${item.quote ?? ""}`) || (item.quote !== undefined && isInside(item.quote, rule.title));
  const isThen = (rule: StructureItem, item: StructureItem): boolean => rule.dueAt !== null && time(rule) === time(item) && rule.allDay === item.allDay;
  const isHalf = (rule: StructureItem, item: StructureItem): boolean => !rule.allDay && !item.allDay && Math.abs((time(rule) ?? 0) - (time(item) ?? 0)) === 12 * 60;
  const isSamePart = (a: StructureItem, b: StructureItem): boolean => isThen(a, b) && a.repeat === b.repeat;
  /** "Every day at ten", from today or from tomorrow. */
  const isRepeated = (rule: StructureItem, item: StructureItem): boolean => rule.repeat === item.repeat && !rule.allDay && !item.allDay && rule.dueAt?.slice(11, 16) === item.dueAt?.slice(11, 16);
  /** "Write to him" and "Write to Sasha" on one day: the verb is enough when the day agrees. */
  const isSameDeed = (rule: StructureItem, item: StructureItem): boolean => {
    const [a, b] = [words(rule.title)[0], words(item.title)[0]];
    return day(rule) !== undefined && day(rule) === day(item) && a !== undefined && b !== undefined && isOneWord(a, b) && startsWithVerb(rule.title, language) && !own.some((other) => other !== item && isNamed(rule, other));
  };
  const heard = said.sentences.flatMap(({ text }) => words(text));
  const isVerbSaid = ({ title }: StructureItem): boolean => { const verb = words(title).at(language === "de" ? -1 : 0); return verb !== undefined && heard.some((word) => isOneWord(word, verb)); };
  const ruleOf = new Map<StructureItem, StructureItem>();
  const items = own.map((item): StructureItem => {
    const [named, then] = [rules.filter((rule) => isNamed(rule, item)), rules.filter((rule) => isThen(rule, item))];
    const rule = named.find((one) => isSamePart(one, item)) ?? named.find((one) => then.includes(one)) ?? rules.find((one) => isSameDeed(one, item)) ?? named.find((one) => day(one) === day(item)) ?? (then.length === 1 && !own.some((other) => other !== item && then.some((one) => isNamed(one, other))) ? then[0] : undefined) ?? named[0]
      // "A date" at seven in the morning is the dinner at seven of the rules.
      ?? rules.find((one) => isHalf(one, item) && !own.some((other) => other !== item && isNamed(one, other)));
    // "Cena alle otto": the rules hear eight in the morning, and a model knows when people dine.
    const isSaid = item.dueAt === null || then.length > 0 || [0, 12 * 60, -12 * 60].some((half) => moments.has((time(item) ?? 0) + half));
    // "Oleh says the gym is good": "sign up" was not said, so it is asked about. "Find the key and send it to me" was.
    if (rule === undefined) return { ...item, ...(isSaid && (item.dueAt !== null || isVerbSaid(item)) ? {} : { isDoubtful: true }) };
    ruleOf.set(item, rule);
    // The rules have glued several plans of the model into one: its date says nothing about any of them.
    // "Phone mom" for "dial mom … pick up the parcel": one common word and the hour of the rule on another day are enough.
    const isGlued = own.some((other) => other !== item && (isNamed(rule, other) || (!rule.allDay && !other.allDay && day(rule) !== day(other) && rule.dueAt?.slice(11, 16) === other.dueAt?.slice(11, 16) && shareWord(rule.title, other.title, language))));
    const isTaken = isGlued || ((item.allDay || !named.includes(rule)) && own.some((other) => other !== item && isThen(rule, other)));
    // The same repeat with another beginning, "in the evening" at six or at seven, nine in the evening for "tomorrow at nine".
    // "The son's pill at 8 pm, mine at 10" is this evening for a model and tomorrow morning for the rules: another day, so the model has a reason.
    const isEvening = isHalf(rule, item) && !startsWithVerb(item.title, language) && (time(item) ?? 0) > (time(rule) ?? 0);
    const isHeardBy = !isEvening && (isHalf(rule, item) || !moments.has(time(item) ?? 0)) && then.length === 0 && (day(rule) === day(item) || (!item.allDay && !rule.allDay && !isSaid) || (item.repeat !== null && item.repeat === rule.repeat)) && rule.isDoubtful !== true;
    // "Call Alice tomorrow. A meeting on Saturday at 11": the hour of the neighbour is not hers.
    const isNeighbours = rule.isDoubtful !== true && !item.allDay && !then.includes(rule) && own.some((other) => other !== item && isThen(other, item) && then.some((one) => isNamed(one, other)));
    // "Dinner with mom at seven": the rules ask which seven, and a model that has picked the morning does not answer for the person.
    const isOpen = isHalf(rule, item) && rule.isDoubtful === true && rule.isUnknown !== true;
    const isFuller = isNeighbours || (isOpen && (time(rule) ?? 0) > (time(item) ?? 0)) || (rule.dueAt !== null && !isTaken && (item.dueAt === null || isHeardBy || (item.allDay && !rule.allDay && day(rule) === day(item)) || (item.repeat !== null && isRepeated(rule, item))));
    const date = isFuller ? rule : item;
    const isAgreed = time(date) === time(rule) && date.allDay === rule.allDay;
    // Both are sure and they do not agree: nobody but the person knows.
    const isDisputed = !isFuller && !isAgreed && !isGlued && !item.allDay && then.length === 0 && rule.dueAt !== null && item.dueAt !== null && rule.isDoubtful !== true && named.includes(rule) && !(rule.allDay && day(rule) === day(item));
    const isAsked = isDisputed || isOpen || (isAgreed && rule.isDoubtful === true && rule.isUnknown !== true) || (!isFuller && !isSaid);
    const { isDoubtful, isUnknown, ...sure } = isAgreed ? { ...rule, ...item } : item;
    const title = isMixed(item.title) || (isInside(item.title, rule.title) && dateSpans(item.title, now).length > dateSpans(rule.title, now).length) ? rule.title : item.title;
    // The plan of the rules is filled, see `fillPlan`. With another name or date it gives way to this one.
    const isSame = title === rule.title && (rule.dueAt === null || (isAgreed && date.repeat === rule.repeat) || (rule.allDay && day(rule) === day(date)));
    return {
      ...sure, planId: isSame ? rule.planId : undefined, title, dueAt: date.dueAt, allDay: date.allDay, repeat: isFuller ? rule.repeat ?? item.repeat : item.repeat,
      kind: date.dueAt === null ? "task" : [rule, item].some(({ kind }) => kind === "event") ? "event" : isFuller ? rule.kind : item.kind,
      minutes: rule.minutes ?? item.minutes ?? null, ...(isAsked ? { isDoubtful: true } : {}),
    };
  });
  const isUsed = (rule: StructureItem): boolean => [...ruleOf.values()].includes(rule);
  /** "Today at eight" beside "every day at eight" are two plans, everything else that the model has in other words is one. */
  // "Every Tuesday and Thursday": two plans with one name, and a model may give one.
  const isThere = (rule: StructureItem): boolean =>
    isUsed(rule) || (rule.repeat !== null && rule.isDoubtful !== true && rules.some((other) => other !== rule && isUsed(other) && other.title === rule.title && other.repeat === rule.repeat) ? items.some((item) => isThen(rule, item)) : (!rules.some((other) => isUsed(other) && isThen(other, rule) && other.repeat !== rule.repeat) && [...own, ...items].some((item) => isNamed(rule, item) || isThen(rule, item) || isHalf(rule, item))));
  // What a model has missed: a certain plan with a date stays, an action is asked about. "Probably" and "it is there" are neither.
  const missed = rules.filter((rule) => !isThere(rule) && ((rule.dueAt !== null && (rule.isDoubtful !== true || model.length === 0)) || (startsWithVerb(rule.title, language) && /\S\s+\S/.test(rule.title)))).map((rule) => (rule.dueAt === null ? { ...rule, isDoubtful: true } : rule));
  return [...items, ...missed].sort((a, b) => (time(a) ?? Infinity) - (time(b) ?? Infinity));
};

/** Words and the moment they were said: "tomorrow" and "in five minutes" count from it, whenever the note is sorted. */
export type Said = { text: string; at: number };
/** `leads`: see `mergeLed`. */
export const mergeSaid = (model: StructureItem[], rules: StructureItem[], parts: readonly Said[], now: Date, leads = false): StructureItem[] => {
  // An hour that was taken back was never said, whoever reads it out.
  const said = parts.map(({ text, at }) => saidDates(settle(withoutMarks(text), new Date(at)).text, new Date(at)));
  const all: SaidDates = { moments: new Set(said.flatMap(({ moments }) => [...moments])), readings: said.flatMap(({ readings }) => readings), either: said.flatMap(({ either }) => either), sentences: said.flatMap(({ sentences }) => sentences), language: said.find((one) => one.language !== undefined)?.language };
  return doubtHours(leads ? mergeLed(model, rules, all, now) : mergePlans(model, rules, all, now), parts.flatMap(({ text }) => unsureHours(text)));
};
/**
 * The plans of an answer that has written the text anew: the person sees one text, and the rules read the plans from that one, not from the words as they were said.
 * WHY: a Russian speech written down by a Ukrainian recogniser is broken words. The person saw the clean text, and beside it plans read from the broken one.
 * Null when the clean text has lost a certain plan with a date (or no longer says that date) or "15 minutes before": then the words stay as they were said, with their plans. `parts`: the words, then the photos.
 */
export const readShown = (model: StructureItem[], cleanText: string, parts: readonly Said[], read: (parts: Said[]) => StructureItem[]): StructureItem[] | null => {
  const [heard, ...photos] = parts;
  if (heard === undefined) return null;
  const now = new Date(Math.max(...parts.map(({ at }) => at)));
  const shown = [{ ...heard, text: withoutMarks(cleanText) }, ...photos];
  // A plan at an unsure hour is not to be lost either. It becomes a question at the end.
  const first = [{ ...heard, text: withoutMarks(heard.text) }, ...photos];
  const plans = mergeSaid(model, read(shown), shown, now, true);
  const minute = ({ dueAt }: StructureItem): number | null => (dueAt === null ? null : Math.floor(Date.parse(dueAt) / 60_000));
  const isLost = mergeSaid(model, read(first), first, now, true).some((one) => (one.dueAt !== null && one.isDoubtful !== true && !plans.some((plan) => plan.isDoubtful !== true && (minute(plan) === minute(one) || (one.allDay && plan.dueAt?.slice(0, 10) === one.dueAt?.slice(0, 10))))) || (one.lead !== undefined && !plans.some(({ lead }) => lead === one.lead)));
  return isLost ? null : doubtHours(plans, unsureHours(heard.text));
};

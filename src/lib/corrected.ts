import { foreignOf, glossed, restored } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import { spellRanges } from "./length";
import { ANY_WEEKDAY, CARDINALS, type DateSpan, EN_HOURS, HALF, parseDate, saidParts, spellOrders, toNumber, W } from "./parse-date";

/** People correct themselves aloud: "at five, oh no, at six". The last said is what they mean, so the first date and the words of the correction are taken out before anything is read. */
const SLIP = "ой|стоп|чекай(?:те)?|стривай(?:те)?|вибач(?:те)?|перепрошую|сорі|сорри|извини(?:те)?|прости(?:те)?|погоди(?:те)?|подожди(?:те)?|sorry|wait|oops|my\\s+bad";
const NO = "(?:(?:хоча|хотя|а|та|но|але|or|oh|well|but)\\s+)?(?:ні|нет|no|nope)";
const RATHER = "(?:(?:а|та|або|чи|или|but|well|or)\\s+)?(?:точніше|вірніше|точнее|вернее|верніше|rather|i\\s+mean[t]?|scratch\\s+that|correction|make\\s+(?:it|that)|(?:я\\s+)?(?:маю\\s+на\\s+увазі|мав\\s+на\\s+увазі|мала\\s+на\\s+увазі|имею\\s+в\\s+виду|имел[аи]?\\s+в\\s+виду|хоті(?:в|ла)\\s+сказати|хотел[аи]?\\s+сказать))";
/** These also join words that correct nothing, so they count only right between two dates. */
const WEAK = "тобто|то\\s+есть|краще|лучше|better|actually|let's\\s+say|нехай|давай(?:те)?|пусть|ладно|окей|okay|ok";
const MARK = new RegExp(`(?<![${W}])(?:(?:${SLIP}|${NO}|${RATHER}|${WEAK})(?![${W}])[\\t ,.…!:–—-]*)+`, "gi");
const ONLY_WEAK = new RegExp(`^(?:(?:${WEAK})(?![${W}])[\\t ,.…!:–—-]*)+$`, "i");
const ONLY_NO = new RegExp(`^(?:ні|нет|no|nope)[\\t ,.…!:–—-]*$`, "i");
/** "Say no at the meeting": this "no" is what has to be said. */
const SAYING = /(?:сказа|скаж|переда|відпов|ответ|говор|(?<![a-z])(?:say|tell|said|told|answer)(?![a-z])|(?<![а-яіїєґё])(?:що|что)(?![а-яіїєґё])).{0,30}$/i;
/** "Не в понеділок а у вівторок": what stands before the date denies it. */
const DENIED = new RegExp(`(?<![${W}])(?:не|not)\\s+$`, "i");
const NEAR = /^[\s,.]*$/;
const INSTEAD = /^[\s,]*(?:а|але|но|but|it's)?[\s,]*$/i;
/** Between the plan and its correction stand a lead, a length, a place. After more words than this the person is asked. */
const FAR = 25;
/** The correction ends here, and what follows is no plan of the corrected hour. */
const ENDS = new RegExp(`^\\s*(?:$|[.,;!?\\n]|(?:і|й|та|а|и|and|also|then|потім|потом|ще|ещё|еще|нагадай|напомни|попередь|предупреди|remind)(?![${W}]))`, "i");

type Settled = { text: string; /** Dates that are only likely to be the meant ones: a plan with these words is asked about. */ doubts: string[] };

const cutOut = (text: string, pieces: { from: number; to: number; put?: string }[]): string =>
  [...pieces].sort((a, b) => b.from - a.from).reduce((rest, { from, to, put = "" }) => {
    const [before, after] = [rest.slice(0, from).trimEnd(), rest.slice(to).trimStart()];
    // The commas and stops around the words that are taken out are no longer needed twice.
    const left = put === "" && /^[.,;!?]/.test(after) ? before.replace(/[\s.,;!?]+$/, "") : before;
    return `${left}${put === "" && /^[.,;!?]/.test(after) ? "" : " "}${put}${put === "" ? "" : " "}${after}`;
  }, text).trim();
/** Pieces that follow one another with nothing but spaces between them. */
const runFrom = (text: string, parts: DateSpan[], start: number): DateSpan[] => {
  const run = parts.slice(start, start + 1);
  for (const part of parts.slice(start + 1)) { if (!NEAR.test(text.slice(run[run.length - 1]?.to, part.from))) break; run.push(part); }
  return run;
};
const isAlike = (a: DateSpan, b: DateSpan): boolean => (a.hasDay && b.hasDay) || (a.hasTime && b.hasTime);
const wordsIn = (text: string): number => text.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;

/** The words of a correction and the first date after them. `denied`: the date that was named once more to be denied, "not tomorrow but on Saturday". */
type Turn = { from: number; to: number; first: number; denied: DateSpan | null; words: string };
const turnsOf = (text: string, parts: DateSpan[], said: (part: DateSpan) => string): Turn[] => {
  const marks = [...text.matchAll(MARK)].flatMap((match): Turn[] => {
    const [from, to] = [match.index, match.index + match[0].length];
    const first = parts.findIndex((part) => part.from >= to);
    const [head, next] = [parts[first], parts[first + 1]];
    if (head === undefined) return [];
    const gap = text.slice(to, head.from);
    const isDenied = /^\s*(?:не|not)\s+$/i.test(gap);
    if (!isDenied && !NEAR.test(gap)) return [];
    // "On Tuesday, no, not on Tuesday, Wednesday": the denied day is said once more before the right one.
    const isAgain = next !== undefined && isAlike(head, next) && INSTEAD.test(text.slice(head.to, next.from)) && (isDenied || parts.some((part) => part.to <= from && said(part) === said(head)));
    if (isDenied && !isAgain) return [];
    return [{ from, to, first: isAgain ? first + 1 : first, denied: isAgain ? head : null, words: match[0] }];
  });
  // "…not tomorrow but on Saturday" without a word of correction.
  const denials = parts.flatMap((part, index): Turn[] => {
    const no = DENIED.exec(text.slice(0, part.from));
    const next = parts[index + 1];
    if (no === null || next === undefined || marks.some(({ from, first }) => from <= no.index && first > index) || !isAlike(part, next)) return [];
    // "On Friday, not Friday, Saturday" needs no "but": the denied day was named before.
    const isNamed = parts.some((other) => other.to <= no.index && said(other) === said(part));
    if (!(isNamed ? INSTEAD : /^[\s,]*(?:а|але|но|but)\s+$/i).test(text.slice(part.to, next.from))) return [];
    return [{ from: no.index, to: part.from, first: index + 1, denied: part, words: no[0] }];
  });
  return [...marks, ...denials].sort((a, b) => a.from - b.from);
};

const PART = new RegExp(`(?<![a-zа-яіїєґё])(?:${HALF})(?![${W}])`, "i");
/** "At seven in the evening, no, at eight": the corrected hour has the part of the day of the hour it replaces, when it names none. "In the evening, no, at eight" is asked about. */
const inPart = (text: string, old: DateSpan, words: string, now: Date): { words: string; isSure: boolean } => {
  const start = Math.max(...[".", "!", "?", "\n"].map((end) => text.lastIndexOf(end, old.from - 2))) + 1;
  const hourOf = (hour: string): number => parseDate(text.slice(start, old.from) + hour, now).dueAt?.getHours() ?? 0;
  const [was, said, first] = [text.slice(old.from, old.to), hourOf(words), Number(/\d+/.exec(words)?.[0] ?? 0)];
  if (PART.test(words) || first > 12 || /^\D*0\d/.test(words)) return { words, isSure: true };
  const before = hourOf(was);
  // "О сімнадцятій" and "17:00" name their part of the day too: "am" changes nothing in them.
  const isNamed = !old.hasHour || PART.test(was) || (before > 12 && !/\d:\d/.test(words) && hourOf(`${was} am`) === before);
  const half = `${words} ${before >= 12 ? "pm" : "am"}`;
  // "At 11 am, no, at one" is not one at night: half a day away nobody can tell which hour is meant.
  if (isNamed && Math.abs(hourOf(half) - before) < 6 && hourOf(half) % 12 === said % 12) return { words: half, isSure: old.hasHour };
  return { words, isSure: Math.abs(said - before) < 6 };
};

const settleOne = (text: string, now: Date): Settled | null => {
  const parts = saidParts(text, now).sort((a, b) => a.from - b.from);
  const said = (part: DateSpan): string => { const { dueAt, allDay } = parseDate(text.slice(part.from, part.to), now); return `${dueAt?.getTime()} ${allDay}`; };
  for (const { from, first, denied, words } of turnsOf(text, parts, said)) {
    const right = runFrom(text, parts, first);
    const [start, end] = [right[0]?.from ?? from, right[right.length - 1]?.to ?? from];
    let kept = text.slice(start, end);
    const before = parts.filter((part) => part.to <= from);
    const alike = before.filter((part) => right.some((one) => isAlike(part, one)));
    const last = alike[alike.length - 1];
    // "At six a run in the morning, no, at seven": the hour is corrected, not the morning after it.
    const hourBefore = last === undefined || last.hasHour || last.hasDay || !right.some((one) => one.hasHour) ? undefined
      : alike.filter((part) => part.hasHour && !/[.!?\n]/.test(text.slice(part.to, last.from))).pop();
    const anchor = (denied === null ? undefined : alike.filter((part) => said(part) === said(denied)).pop()) ?? hourBefore ?? last;
    if (anchor === undefined) {
      if (denied !== null) return { text: cutOut(text, [{ from, to: start }]), doubts: [] };
      continue;
    }
    let at = before.indexOf(anchor);
    while (at > 0 && NEAR.test(text.slice(before[at - 1]?.to, before[at]?.from))) at -= 1;
    const wrong = runFrom(text, before, at);
    const since = before.slice(at);
    const between = text.slice(wrong[wrong.length - 1]?.to, from);
    const isFar = !NEAR.test(between);
    if (isFar) {
      // Another day or hour was said since: nobody can tell which of the two plans is corrected.
      if (denied === null && (since.filter(({ hasDay }) => hasDay).length > 1 || since.filter(({ hasHour }) => hasHour).length > 1)) continue;
      if (ONLY_WEAK.test(words) || SAYING.test(between)) continue;
    }
    const [hasDay, hasHour, hasPart] = [right.some((one) => one.hasDay), right.some((one) => one.hasHour), right.some((one) => one.hasTime && !one.hasHour)];
    const own = isFar ? since : wrong;
    const hours = own.filter((part) => part.hasHour);
    // "Tomorrow morning at seven, no, at eight": the morning stays.
    const drop = own.filter((part) => (part.hasDay && hasDay) || (part.hasTime && (hasPart || (hasHour && (part.hasHour || hours.length === 0)))));
    // WHY: the right date takes the place of the wrong one. Left behind the lead, the length or a full stop, it became a plan of its own, and the wrong one kept its tick.
    // "Not Wednesday but Thursday" said on a Thursday may be today or in a week.
    const isToday = new RegExp(`(?<![${W}])(?:${ANY_WEEKDAY})(?![${W}])`, "i").test(kept) && parseDate(kept, now).dueAt?.getDay() === now.getDay();
    const isSure = !isToday && (!isFar || wordsIn(between) <= FAR && ENDS.test(text.slice(end)) && (denied !== null || !ONLY_NO.test(words) || /[.,;!?–—-]\s*$/.test(text.slice(0, from))));
    const [hour, old] = [right.find((one) => one.hasHour), drop.find((part) => part.hasHour) ?? drop.find((part) => part.hasTime)];
    const put = hour === undefined || old === undefined || hasPart || own.some((part) => part.hasTime && !part.hasHour && !drop.includes(part)) ? null : inPart(text, old, text.slice(hour.from, hour.to), now);
    if (put !== null && hour !== undefined) kept = `${text.slice(start, hour.from)}${put.words}${text.slice(hour.to, end)}`;
    const place = drop[0];
    if (place === undefined) return { text: cutOut(text, [{ from, to: start }]), doubts: [kept] };
    return { text: cutOut(text, [...drop.map((part) => (part === place ? { ...part, put: kept } : part)), { from, to: end }]), doubts: isSure && put?.isSure !== false ? [] : [kept] };
  }
  return null;
};

/** "At 7 pm, no, eight", "28 грудня о 17:00, ой 29": a number alone after a word of correction. */
const BARE = new RegExp(`(${MARK.source})(${CARDINALS}|${EN_HOURS}|\\d{1,2})(?=\\s*(?:$|[.,;!?\\n]))`, "gi");
type Bare = { at: number; near: DateSpan; isHour: boolean };
const readBare = (text: string, mark: string, number: string, at: number, now: Date): Bare | null => {
  const parts = saidParts(text.slice(0, at), now).sort((a, b) => a.from - b.from);
  const near = parts[parts.length - 1];
  if (near === undefined) return null;
  // "Main street no 12", "ok 5" are no corrections, unless they stand right after the date.
  if (!NEAR.test(text.slice(near.to, at)) && (ONLY_WEAK.test(mark) || /(?:ні|нет|no)\s+$/i.test(mark)) && !/[.,;!?–—-]\s*$/.test(text.slice(0, at))) return null;
  const isDay = parts.some((part) => part.hasDay && /\d|(?:ого|его|th|st|nd|rd)(?![a-zа-яіїєґё])/i.test(text.slice(part.from, part.to)));
  return { at, near, isHour: near.hasHour && !isDay && toNumber(number) <= 24 };
};
/** An hour where only an hour can be meant. The rest is asked about, see `unjoined`. */
const spellBare = (text: string, now: Date): string =>
  text.replace(BARE, (words: string, mark: string, number: string, at: number) =>
    readBare(text, mark, number, at, now)?.isHour === true ? `${mark}${/[a-z]/i.test(mark) ? "at" : "о"} ${toNumber(number)}` : words);

const ALONE = /(?:,\s*(?:ні|нет|no|nope)\s*(?=,)|[.,!?;]\s*(?:ні|нет|no|nope)\s*(?=[.!?]|$))/giu;
/** Corrections that found no plan of theirs. The nearest date before each may be the wrong one. */
const unjoined = (text: string, now: Date): string[] => {
  const parts = saidParts(text, now).sort((a, b) => a.from - b.from);
  // "Pool on Saturday at ten, no.", "a pill in two hours, no, in three": it takes something back, and what is not clear.
  const alone = [...text.matchAll(ALONE)].map((match) => ({ from: match.index, words: match[0] }));
  const bare = [...text.matchAll(BARE)].flatMap((match) => {
    const found = readBare(text, match[1] ?? "", match[2] ?? "", match.index, now);
    return found === null ? [] : [text.slice(found.near.from, found.near.to)];
  });
  return [...bare, ...[...turnsOf(text, parts, () => ""), ...alone].flatMap(({ from, words }) => {
    if (ONLY_WEAK.test(words) && !/[.,;!?]\s*$/.test(text.slice(0, from))) return [];
    const near = parts.filter((part) => part.to <= from).pop();
    return near === undefined ? [] : [text.slice(near.from, near.to)];
  })];
};

const MOVED = new RegExp(`(?<![${W}])(?:перен[іе]с|переставил|пересун|moved|postponed|rescheduled|shifted)`, "i");
const FROM = new RegExp(`(?<![${W}])(?:з|із|зі|с|со|from)\\s+`, "gi");
/** "Moved from Monday at ten to Wednesday": the old day and hour are not planned any more. */
const withoutOld = (text: string, now: Date): string =>
  text.split(/(?<=[.!?])\s+|\n/).filter((sentence) => MOVED.test(sentence)).reduce((rest, sentence) => {
    const old = [...sentence.matchAll(FROM)].flatMap((match) => {
      const from = match.index + match[0].length;
      const [said = ""] = sentence.slice(from).split(/\s(?:на|to)\s/i);
      const run = runFrom(said, saidParts(said, now).sort((a, b) => a.from - b.from), 0);
      return run[0]?.from === 0 && from + said.length < sentence.length ? [{ from: match.index, to: from + (run[run.length - 1]?.to ?? 0) }] : [];
    });
    return old.length === 0 ? rest : rest.replace(sentence, () => cutOut(sentence, old));
  }, text);

export const settle = (said: string, now: Date, language: Foreign | null = foreignOf(said)): Settled => {
  if (language === null) return settled(said, now);
  const gloss = glossed(said, language);
  const { text, doubts } = settled(gloss.text, now);
  return { text: text === gloss.text ? said : restored(gloss, text), doubts: doubts.map((words) => restored(gloss, words)) };
};
const settled = (said: string, now: Date): Settled => {
  const spoken = MOVED.test(said) ? withoutOld(said, now) : said;
  if (spoken.search(MARK) < 0 && !/(?<!\p{L})(?:не|not)(?!\p{L})/iu.test(spoken)) return { text: spoken, doubts: [] };
  let result: Settled = { text: spellBare(spellRanges(spellOrders(spoken), now), now), doubts: [] };
  let isChanged = false;
  for (let step = 0; step < 20; step += 1) {
    const next = settleOne(result.text, now);
    if (next === null) break;
    isChanged = true;
    result = { text: next.text, doubts: [...result.doubts, ...next.doubts] };
  }
  // "Only not on Monday": the one day that is not meant.
  const denied = saidParts(result.text, now).filter(({ from }) => DENIED.test(result.text.slice(0, from))).map(({ from, to }) => result.text.slice(from, to));
  return { text: isChanged ? result.text : spoken, doubts: [...result.doubts, ...denied, ...unjoined(result.text, now)] };
};

/** "Ні", "no wait", "точніше": what is left of a correction is no plan. */
export const isOnlyCorrection = (title: string): boolean => title.replace(MARK, "").replace(/(?<!\p{L})(?:не|not|а|але|но|but|on|at)(?!\p{L})/giu, "").replace(/[\s\p{P}]+/gu, "") === "" && title.search(MARK) >= 0;

/** What is left of a correction that was not understood, or a plan that was called off: "never mind", "хоча ні, не треба". */
const LEFT = new RegExp(`(?<![${W}])(?:ой,?\\s+(?:ні|нет)|хоча\\s+ні|хотя\\s+нет|точніше|вірніше|точнее|вернее|no,?\\s+wait|scratch\\s+that|make\\s+that|i\\s+mean|or\\s+rather|never\\s*mind|cancel\\s+that|forget\\s+it|скасуй(?:те)?|скасувати\\s+це|отмени(?:те)?|забудь)(?![${W}])`, "i");
export const isUnsettled = (text: string): boolean => LEFT.test(text);

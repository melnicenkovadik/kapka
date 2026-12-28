import { addDays, addMonths, startOfDay } from "./dates";
import { foreignOf, glossed, placeIn, quoted, restored } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import type { Repeat } from "./types";

/**
 * Offline date understanding for English, Ukrainian and Russian. All of them are always active,
 * because people mix them and speech recognition does not tell which one it heard.
 * Italian, Spanish, French and German come here in the words of the English rules, see languages/gloss.ts. `language` says that a piece belongs to a text in
 * one of them: "alle 10" alone may be two.
 */
export type ParsedDate = {
  dueAt: Date | null;
  allDay: boolean;
  repeat: Repeat | null;
  /** The text without the words that described the date. */
  rest: string;
  /** True when a clock time was said, not only a part of the day. */
  explicitTime: boolean;
  /** Pieces of the original text that were understood, for highlighting. */
  matched: string[];
  /** The words can be read in two ways, or a part of them is not understood: `dueAt` is only the likeliest reading, and the person is asked. */
  isGuess: boolean;
  /** "This morning" said at three: a story, and only a request makes it a plan. This is that plan, for today and without an hour. */
  over?: ParsedDate;
};

export const W = "a-zA-Zа-яА-ЯіїєґІЇЄҐёЁ0-9'’ʼ";
const L = `(?<![${W}])`;
const R = `(?![${W}])`;
const re = (body: string) => new RegExp(`${L}(?:${body})${R}`, "i");

/** Number words by their beginning, longer ones first: "п'ят" must not eat "п'ятнадцятій". The apostrophe is optional, recognisers forget it. */
const NUMBER_STEMS: [string, number][] = [
  ["одинадцят|одиннадцат", 11], ["дванадцят|двенадцат", 12], ["тринадцят|тринадцат", 13], ["чотирнадцят|четырнадцат", 14], ["п'?ятнадцят|пятнадцат", 15],
  ["шістнадцят|шестнадцат", 16], ["сімнадцят|семнадцат", 17], ["вісімнадцят|восемнадцат", 18], ["дев'?ятнадцят|девятнадцат", 19], ["двадцят|двадцат", 20], ["тридцят|тридцат", 30],
  ["сорок", 40], ["п'?ятдесят|пятьдесят", 50], ["нуль|ноль", 0], ["один|одн|перш|перв", 1], ["два|дві|две|пару|друг|втор", 2], ["три|трет", 3], ["чотир|четыр|четверт", 4], ["п'?ят", 5],
  ["шіст|шест|шост", 6], ["сім|сем|сьом|седьм", 7], ["вісім|восем|восьм", 8], ["дев'?ят", 9], ["десят", 10],
];
const EN_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};
/** "January fifth", "the twenty first of March". */
const EN_ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
const EN_DAY = `twenty[\\s-]+(?:${EN_ORDINALS.slice(0, 9).join("|")})|thirty[\\s-]+first|thirtieth|${EN_ORDINALS.join("|")}`;
const toEnDay = (words: string): number => {
  const last = words.toLowerCase().split(/[\s-]+/).pop() ?? "";
  return last === "thirtieth" ? 30 : (/^twenty[\s-]/i.test(words) ? 20 : /^thirty[\s-]/i.test(words) ? 30 : 0) + EN_ORDINALS.indexOf(last) + 1;
};
const ONES = "перш|друг|трет|четверт|п'?ят|шост|сьом|восьм|дев'?ят|перв|втор|шест|седьм";
const TEENS = "десят|одинадцят|дванадцят|тринадцят|чотирнадцят|п'?ятнадцят|шістнадцят|сімнадцят|вісімнадцят|дев'?ятнадцят|одиннадцат|двенадцат|тринадцат|четырнадцат|пятнадцат|шестнадцат|семнадцат|восемнадцат|девятнадцат|двадцят|двадцат";
export const CARDINALS = `одн[ауе]|один|два|дві|две|пару|три|чотири|четыре|п'?ять|шість|шесть|сім|семь|вісім|восемь|дев'?ять|(?:${TEENS})ь`;
const TENS = "двадцять|двадцать|тридцять|тридцать|сорок|п'?ятдесят|пятьдесят";
const NUM = `\\d{1,3}|(?:${TENS})(?:\\s+(?:${CARDINALS}))?|${CARDINALS}|${Object.keys(EN_NUMBERS).sort((a, b) => b.length - a.length).join("|")}`;
/** Digits, one word, or two words such as "двадцять п'ятого". */
export const toNumber = (words: string | undefined): number => (words === undefined ? 1 : /^\d+$/.test(words) ? Number(words) : wordNumber(words) || 1);
/** "Двадцять п'ять" and "three" as a number; NaN for "several". */
export const wordNumber = (words: string): number => words.toLowerCase().split(/[\s-]+/).reduce((sum, word) =>
  sum + (EN_NUMBERS[word] ?? NUMBER_STEMS.find(([stems]) => new RegExp(`^(?:${stems})`).test(word))?.[1] ?? NaN), 0);

/** Beginning of an hour said as an ordinal: "сімнадцят(ій)", "двадцять перш(ій)". */
export const ORDINAL = `(?:двадцять|двадцать)\\s+(?:${ONES})|${TEENS}|${ONES}`;
const DAY_WORDS = `(?:двадцять|двадцать|тридцять|тридцать)\\s+(?:${ONES})(?:ь?ого|его)|(?:${TEENS}|тридцят|тридцат|${ONES})(?:ь?ого|его)`;
/** The same day in the nominative, "сімнадцяте жовтня": only a month proves that it is a day. */
const DAY_NAMED = `(?:(?:двадцять|двадцать|тридцять|тридцать)\\s+)?(?:${TEENS}|тридцят|тридцат|${ONES})(?:е|є|ое|ье|ьє)`;
const BIRTHDAY = "день\\s+(?:рождения|народження)";
/** What is written after the number of a day: "17-те", "17го", "17 те", "3-тє", "17th". */
const DAY_END = "(?:st|nd|rd|th|\\s?-\\s?[а-яіїєґ]{1,3}|ого|го|те|тє|е|є|\\s(?:го|те|тє|ого))";
/** Minutes after an hour: "0 0", "00", "нуль нуль", "30", "тридцять", "сорок п'ять". */
const ENDS = "(?=\\s*(?:$|[,.;!?])|\\s+[а-яіїєґё'-]+(?:ти|тися|тись|ть|ться|чь)(?![а-яіїєґё'-]))";
const MINUTES = `0\\s+0|нуль\\s+нуль|ноль\\s+ноль|[0-5]\\d|(?:${TENS})(?:\\s+п'?ять|\\s+(?:${CARDINALS})${ENDS})?|п'?ятнадцять|пятнадцать|десять${ENDS}`;
const toMinutes = (words: string | undefined): number => (words === undefined || /^(?:0\s*0|нуль|ноль)/i.test(words) ? 0 : toNumber(words));
export const EN_HOURS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
/** "Five fifty", "eight oh five". "At seven ten people come" counts people. */
const EN_MINUTES = `(?:(?:oh|o)[\\s-]+(?:${EN_HOURS})|(?:twenty|thirty|forty|fifty)(?:[\\s-]+(?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen)(?!\\s+(?:people|men|women|kids|children|minutes?|percent|dollars)(?![a-z]))`;
const EN_TEENS = ["thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const toEnMinutes = (words: string): number => { const teen = EN_TEENS.indexOf(words.toLowerCase()); return teen >= 0 ? teen + 13 : toNumber(words.replace(/^oh?[\s-]+/i, "")); };

/**
 * Words by their beginning, with the endings a noun can have. WHY not whole forms: Russian heard by a Ukrainian recogniser, or the other way round,
 * comes with wrong endings and letters, "каждой вторник", "в пятниця", "5 січні", and a repeat that is not read is a reminder that rings once.
 */
const END = "(?:[аяуюыиіїеєо]|[аяоеє]м|[ао]ми|ями|[ая]х|[оеє][їйю])";
const WEEKDAYS: [string, number][] = [
  [`monday|mon|понеділ(?:ок|к${END})|понед[еі]льн[иі]к${END}?`, 1], [`tuesday|tues|tue|вівтор(?:ок|к${END})|вторн[иі]к${END}?`, 2],
  // "Среди" is "among" in Russian, "серед" is the same in Ukrainian.
  [`wednesday|wed|серед${END}|сред(?:[ауыеіо]|о[йю]|[ая][мх])`, 3], ["thursday|thurs|thu|четвер(?:а|у|ом|и)?|четверг(?:[ауеиі]|ом|а[мх])?", 4],
  [`friday|fri|п'?ятниц${END}`, 5], [`saturday|sat|субб?от${END}`, 6], [`sunday|sun|неділ${END}|воскрес[еєі]н[а-яіїєґё]{1,3}`, 0],
];
export const ANY_WEEKDAY = WEEKDAYS.map(([names]) => names).join("|");
const indexOf = (names: [string, number][], word: string): number | undefined => names.find(([stems]) => new RegExp(`^(?:${stems})$`, "i").test(word))?.[1];
const weekdayOf = (word: string): number => indexOf(WEEKDAYS, word) ?? 1;

/** "Маю" is not here: "5 маю" is "I have five". */
const uaMonth = (stem: string): string => `${stem}(?:ень|н(?:[яіюие]|ем))`;
const ruMonth = (stem: string): string => `${stem}(?:[ьяеюиі]|[её]м)`;
const MONTHS: [string, number][] = [
  [`january|jan|${uaMonth("січ")}|${ruMonth("январ")}`, 0], [`february|feb|лют(?:ий|ого|ому|им)|${ruMonth("феврал")}`, 1], [`march|mar|${uaMonth("берез")}|март(?:[ауеі]|ом)?`, 2],
  [`april|apr|${uaMonth("квіт")}|${ruMonth("апрел")}`, 3], [`may|${uaMonth("трав")}|май|ма[яеї]`, 4], [`june|jun|${uaMonth("черв")}|${ruMonth("июн")}`, 5],
  [`july|jul|${uaMonth("лип")}|${ruMonth("июл")}`, 6], [`august|aug|${uaMonth("серп")}|август(?:[ауеі]|ом)?`, 7], [`september|sept|sep|${uaMonth("верес")}|${ruMonth("сентябр")}`, 8],
  [`october|oct|${uaMonth("жовт")}|${ruMonth("октябр")}`, 9], [`november|nov|листопад(?:[ауеі]|ом)?|${ruMonth("ноябр")}`, 10], [`december|dec|груд(?:ень|н[яіюие]|нем)|${ruMonth("декабр")}`, 11],
];
export const ANY_MONTH = MONTHS.map(([names]) => names).join("|");
const monthOf = (word: string): number => indexOf(MONTHS, word) ?? 0;

/** The days and the months as they sound: the vowels that people and recognisers mix up are one letter. */
const sound = (word: string): string => word.toLowerCase().replace(/[ьъ'’ʼ-]/g, "").replace(/[іїыий]/g, "и").replace(/[еёєэ]/g, "е").replace(/[оа]/g, "а");
const heard = (names: string): [string, number][] => names.split(" ").map((name, index) => [sound(name), index]);
const HEARD_DAYS = [...heard("воскресенье понедельник вторник среду четверг пятницу субботу"), ...heard("воскресіння понеділок вівторок середу четвер п'ятницю суботу")];
const HEARD_MONTHS = [...heard("января февраля марта апреля мая июня июля августа сентября октября ноября декабря"), ...heard("січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня")];
/** How many letters are wrong, missing or extra. */
const lettersApart = (one: string, two: string): number => {
  let row = Array.from({ length: two.length + 1 }, (_, index) => index);
  for (const [at, letter] of [...one].entries()) row = row.reduce<number[]>((next, above, index) => [...next, index === 0 ? at + 1 : Math.min(above + 1, (next[index - 1] ?? 0) + 1, (row[index - 1] ?? 0) + (letter === two[index - 1] ? 0 : 1))], []);
  return row[two.length] ?? 0;
};
const NO_DAY = /^(?:[мв]ар|сере?дн|сере?д[иь]?$|спереду|четверт|чвер|п[іо]в?л?тор|субб?отник)/i;
/** A word that is no day we know but sounds like one: "вторгні", "понеділені", "янгоря". Which one it is stays a guess. */
const nearest = (names: [string, number][], word: string): number | undefined => {
  const said = sound(word);
  if (said.length < 5 || NO_DAY.test(word)) return undefined;
  // "Вовторні": the preposition has grown to the word.
  const [best] = names.map(([name, index]) => ({ index, apart: Math.min(lettersApart(said, name), lettersApart(said.replace(/^(?:ва?|у)/, ""), name)) })).sort((a, b) => a.apart - b.apart);
  return best !== undefined && best.apart <= (said.length > 8 ? 3 : said.length > 6 ? 2 : 1) ? best.index : undefined;
};

/** "Every" with any ending. */
export const EACH = "(?:every|each|кажд[а-яіїєґё]{1,3}|кож(?:ен|[её]н|он|н[а-яіїєґё]{1,3}))";
const DAY_WORD = "(?:день|дн(?:[яіюеи]|[её]м))";
/** "Следующий" as each of the recognisers hears it. */
const NEXT = "сл[еі]д(?:ующ|ую?ч|ущ|ч)";
const WEEK_WORD = "(?:тиж(?:день|н(?:[яіюеи]|ем))|недел(?:[юяиіеьї]|ею))";
const MONTH_WORD = "м[іеи]сяц(?:[ьяюіиеа]|[еів]{2}|ем)?";

type DayPart = "morning" | "afternoon" | "evening" | "night";
const PART_HOUR: Record<DayPart, number> = { morning: 9, afternoon: 14, evening: 19, night: 22 };
const PART_END: Record<DayPart, number> = { morning: 12, afternoon: 18, evening: 24, night: 24 };

type State = {
  now: Date;
  day: Date | null;
  /** The exact moment, for "in two hours". */
  moment: Date | null;
  hour: number | null;
  minute: number;
  /** am / pm or a part of the day already fixed the half of the day. */
  exactHour: boolean;
  part: DayPart | null;
  repeat: Repeat | null;
  saidToday: boolean;
  /** "Yesterday", "last Friday": without another day beside it this is a story. */
  isOver: boolean;
  weekday: number | null;
  /** "Next week" was said and its day is still Monday only because no other was named. */
  isWeekOnly: boolean;
  /** For a piece that is read on its own: other words of the text name the day or the hour. */
  isDayNamed: boolean;
  isHourNamed: boolean;
  /** An hour alone, without minutes and without the half of the day. */
  isBare: boolean;
  isGuess: boolean;
};
type Rule = { pattern: RegExp; apply: (match: RegExpExecArray, state: State) => boolean | void };

const nextWeekday = (from: Date, weekday: number, includeToday: boolean): Date => {
  const gap = (weekday - from.getDay() + 7) % 7;
  return addDays(startOfDay(from), gap === 0 && !includeToday ? 7 : gap);
};

const setMonthDay = (state: State, day: number, month: number, year?: number): boolean => {
  if (day < 1 || day > 31 || month < 0 || month > 11) return false;
  const base = startOfDay(state.now);
  const target = new Date(year ?? base.getFullYear(), month, day);
  if (target.getMonth() !== month) return false;
  if (year === undefined && target < base) {
    const gone = base.getTime() - target.getTime();
    target.setFullYear(target.getFullYear() + 1);
    // "17 October" said on 24 December: the one that is over is nearer than the next one, so the person is asked. "5 January" is clear.
    if (state.repeat === null && gone < target.getTime() - base.getTime()) state.isGuess = true;
  }
  state.day = target;
  return true;
};

const setTime = (state: State, hour: number, minute: number, half?: string): boolean => {
  if (state.hour !== null || hour > 24 || minute > 59) return false;
  const mark = half?.toLowerCase().replace(/[.\s]/g, "");
  let value = hour === 24 ? 0 : hour;
  if (mark !== undefined && mark !== "") {
    // Nobody says so: a recogniser that mishears "half past six in the evening" writes "2:30 in the evening".
    if (value >= 1 && value <= 3 && /^(?:веч|ран|утр)/.test(mark)) state.isGuess = true;
    const isPm = /^(?:pm|веч|дня)/.test(mark) || (/^ноч/.test(mark) && value >= 8 && value < 12);
    if (value > 12) return false;
    if (isPm && value < 12) value += 12;
    if (!isPm && value === 12) value = 0;
    state.exactHour = true;
  }
  state.hour = value;
  state.minute = minute;
  state.isBare = minute === 0 && !state.exactHour;
  return true;
};

/** Words before a calendar date. */
const ON = "(?:(?:on|by|from|since|until|till|до|на|к|з|із|с|со|від|от)\\s+)?";
/** The first or the last day of something. */
const BOUND = /^(?:from|since|until|till|by|до|з|із|с|со|від|от)\s/i;
const LAST_DAY = /^(?:until|till|by|до|к)\s/i;

/** The next such day of a month: "the 5th" said on the 24th is in the next one. */
const setDayOfMonth = (state: State, day: number): boolean => {
  if (day < 1 || day > 31) return false;
  let target = new Date(state.now.getFullYear(), state.now.getMonth(), day);
  while (target < startOfDay(state.now) || target.getDate() !== day) target = new Date(target.getFullYear(), target.getMonth() + (target.getDate() === day ? 1 : 0), day);
  state.day = target;
  return true;
};
/** "On Friday 9.05", "every day 9.05": the day is known by another word, so the dotted number is an hour. "Friday, 8.01" is a date when the eighth is a Friday. */
const isClock = (match: RegExpExecArray, state: State): boolean => {
  const [first, second] = [Number(match[1]), Number(match[2])];
  if (first > 24 || second > 59) return false;
  // Every month and every year are said with a date: "щомісяця 5.01".
  if (state.repeat === "monthly" || state.repeat === "yearly") return false;
  // "Every day from 10.01": the first day of the repeat.
  if (BOUND.test(match[0])) return false;
  if (state.repeat !== null || state.isDayNamed) return true;
  if (new RegExp(`\\d\\s+(?:${ANY_MONTH})(?![${W}])|(?<![${W}])(?:${ANY_MONTH})\\s+(?:the\\s+)?\\d{1,2}(?![\\d.])`, "i").test(match.input)) return true;
  const weekday = re(ANY_WEEKDAY).exec(match.input);
  if (weekday === null) return false;
  const date = { ...state };
  return !setMonthDay(date, first, second - 1) || date.day?.getDay() !== weekdayOf(weekday[0]) || /(?:^|\s)на\s+$/i.test(match.input.slice(0, match.index));
};

/** "18:30" and "09:00" are 24-hour times, nothing to guess. "10:30" is the evening only where the evening is named. */
const is24 = (hour: string): boolean => /^(?:0\d|1[3-9]|2\d)$/.test(hour);
export const HALF = "a\\.?m\\.?|p\\.?m\\.?|ранк[уаоі]|веч[еоі]р[аоіу]?|дня|ноч[іи]|утр[аоіу]";
/** Words before a clock time. */
const AT = "(?:at|by|об?|на|до|в|у|к|@)";
/** Those that stand before other things too: "з Олею", "after work". With minutes, or with a half of the day, the number is an hour, and the word goes away with it. */
const AROUND = `(?:${AT}|before|after|until|till|from|since|зі?|із|від|після|по|перед|близько|біля|во|со?|от|после|около)`;
const HOUR_NEXT = `(?:\\d{1,2}(?![\\d/])|(?:${ORDINAL})ь?ій(?![${W}])|(?:${CARDINALS}|${EN_HOURS}|half|quarter|noon|полов|пів|пол)(?![${W}])|пів)`;
const HOUR_BEFORE = `(?<![${W}])об?\\s+(?:\\d{1,2}(?::\\d{2})?|(?:${ORDINAL})ь?ій(?:\\s+годині)?)`;
/** What has a number of its own: "кабінет 12 о 9:30" is no twelfth of the month. */
const NUMBERED = "(?:каб[іи]нет|к[іо]мнат|ауд[иі]тор|палат|в[иі]х[іо]д|вход|буд[иі]н|дом|буд|корпус|кварт[иі]р|кв|оф[иі]с|поверх|этаж|п[іо]д'?[їе]зд|подъезд|пар[аа]дн|секц|в[іи]дд[іи]л|отдел|рейс|автобус|тролейбус|троллейбус|трамва|маршрут|по[їе]зд|потяг|вагон|м[іе]ст?[цо]|ряд|колі|пут[ьи]|плат[фх]орм|перон|терм[іи]нал|гейт|ворот|зал|студ[іи]|школ|сад|л[іи]карн|больниц|пол[іи]кл[іи]н|аптек|станц|л[іи]н[іи]|номер|розм[іи]р|размер|лот|room|exit|house|flat|apartment|apt|flight|bus|ward|gate|platform|studio|floor|terminal|seat|suite|office|building|unit|number|line|train|tram|track|hall|lane|row|table|desk|booth|dock|pier|bay|door|entrance|level|car|coach|carriage|school|clinic|route|size|lot|court|field|стол|стіл|№|#|no\\.)";
const NOT_NUMBERED = `(?<!(?<![${W}])${NUMBERED}[а-яіїєґё']*\\s*(?:№\\s*)?\\d{1,2})`;
/** "On Friday with the agent, Main street 14 at 16:30": the day was named before, and between it and the number stand other words. */
const ALONE = `(?<!(?<![${W}])(?:завтра|п[іо]сл[яеіє]завтра|сьогодні|сегодня|tomorrow|today|${ANY_WEEKDAY})\\s+[^.!?;\\n]*[^\\s.!?;\\d][^.!?;\\n]*\\s\\d{1,2})`;
const hourBefore = (hour: number): number => (hour + 11) % 12 || 12;
/** Minutes that are said beside an hour: "twenty past seven", "в пять минут третьего", "за п'ятнадцять восьма". */
const EN_STEPS = "five|ten|fifteen|twenty(?:[\\s-]five)?|5|10|15|20|25";
const STEPS = `(?:двадцять|двадцать)\\s+(?:${CARDINALS})|${CARDINALS}|[1-5]?\\d`;
/** "Четверть седьмого класса", "десять минут третьего урока": a part of something else. */
const NO_HOUR = "(?!\\s+(?:клас|урок|курс|пар[иы]|раунд|тайм|матч))";
/** "Десять хвилин на першу вправу": without "о" these may count things, so what follows has to be fit for an hour. */
const isFirstThing = (match: RegExpExecArray, hour = ""): boolean =>
  /^(?:перш|друг|трет|втор|перв)/i.test(hour) && !/^(?:об?|во?|у)\s/i.test(match[0]) && !AFTER_HOUR.test(match.input.slice(match.index + match[0].length));
/** "Tomorrow morning", "in the evening". "Slides for the evening meeting" says nothing about when to make them. */
const EN_PART = "(?:(?:in\\s+the|this|early|late|by|before|until)\\s+|(?<=\\s{3,}|^\\s*))";
const PART_WORDS: [string, DayPart][] = [
  [`${EN_PART}morning|зранк[уа]|[ву]ранц[іие]|ранком|з\\s+(?:самого\\s+)?(?:ранку|утра)|(?:рано\\s+)?утром|с\\s+(?:самого\\s+)?утра`, "morning"],
  [`${EN_PART}afternoon|вдень|удень|після\\s+обіду|дн[её]м(?!\\s+(?:народж|рожд|ангел))|после\\s+обеда`, "afternoon"],
  [`${EN_PART}evening|[ву]веч[еі]р[іиею]|веч[оеі]ром|під\\s+вечір|надвечір|(?<=\\s{3,})night`, "evening"],
  ["at\\s+night|[ву]ноч[іи]|перед\\s+сном|ноч[ьі]?ю", "night"],
];

const HOUR_WORDS = "(?:hours?|hrs?|годин[уиіаы]?|год|час(?:[ауиі]|ов|ів)?)";
/** A verb in its plain form, by its ending, and what is asked for: "wake me", "take it". */
export const INFINITIVE = `(?:[а-яіїєґё'-]+(?:ти|тися|тись|ть|ться|чь)|(?:раз|роз)буди|(?:по|пере)?[дз]звони|позвони|забери|набери|отвези|відвези|принеси|напиши)(?:те)?(?![${W}])`;
/** "…and a half", "…and twenty minutes". Without the word "minutes" a number counts only before a verb or the end: "in an hour twenty people come". */
const AND_MINUTES = `(?:\\s+((?:and\\s+a|[зс])\\s+(?:half|половин\\S+))|\\s+((?:and\\s+a|і|й|та|и|з|із|с)\\s+(?:quarter|чверть|чвертю|четверть|четвертью))|(?:,?\\s+(?:and|і|й|та|и))?\\s+(${NUM})\\s+(?:minutes?|mins?|хвилин(?:у|и)?|хв|минут(?:у|ы)?)|\\s+(?:and\\s+|і\\s+|и\\s+)?([1-5]\\d|(?:${TENS}|twenty|thirty|forty|fifty)(?:\\s+(?:п'?ять|пять|five))?|п'?ятнадцять|пятнадцать|fifteen)(?=\\s*(?:$|[,.;!?])|\\s+to\\s|\\s+${INFINITIVE}|\\s+(?!(?:people|men|women|kids|children)(?![a-z])|[a-z-]+s(?![a-z]))[a-z]+))?`;
const tailMinutes = ([half, quarter, minutes, bare]: (string | undefined)[]): number =>
  half !== undefined ? 30 : quarter !== undefined ? 15 : minutes === undefined && bare === undefined ? 0 : toNumber(minutes ?? bare);

/**
 * The plan itself is a dinner or a party: "dinner with Olya at seven". "Order dinner", "the dinner plates" and "buy meat for dinner" are other plans.
 * The nominative says so in Ukrainian; elsewhere only the first words do.
 */
const SAID_FIRST = `^\\s*(?:(?:and|і|й|та|и|а|the|a|our|my|family|romantic|birthday|business|team|сімейна|романтична|святкова|семейный|романтический|праздничный)\\s+)*(?:(?:у|в|к|до|з|із|с|со)\\s+\\S+\\s+)?`;
const EVENING_PLAN = new RegExp(`${SAID_FIRST}(?:вечеря|на\\s+(?:вечерю|ужин)|ужин|dinner|supper|вечірка|вечеринка|вечірня|вечірній|вечерняя|вечерний|вечір|evening|party)(?![${W}])(?!\\s+(?:plates|table|menu|для|for))`, "i");
/** "Dine with mom at seven": nobody has said that it is not the morning, but it hardly is. */
const DINING = new RegExp(`(?<![${W}])(?:(?:по)?вечеряти|(?:по)?ужинать|dine|(?:have|eat|get)\\s+(?:a\\s+)?(?:dinner|supper)|go\\s+(?:out\\s+)?(?:to|for)\\s+(?:dinner|supper)|(?:іти|йти|піти|прийти|поїхати|їхати|идти|пойти|прийти|поехать|ехать)\\s+(?:до\\s+\\S+\\s+|к\\s+\\S+\\s+)?на\\s+(?:вечерю|ужин|вечірку|вечеринку))(?![${W}])`, "i");
const LEAVING = new RegExp(`(?<![${W}])(?:рейс|літак|самол[её]т|виліт|вылет|поїзд|потяг|поезд|flight|plane|train)(?![${W}])`, "i");
const WAKING = new RegExp(`(?<![${W}])(?:вставати|встати|прокинутись|прокинутися|прокидатись|прокидатися|підйом|будильник|сніданок|снідати|вставать|встать|проснуться|просыпаться|подъ[её]м|завтрак|завтракать|wake\\s+(?:me\\s+)?up|get\\s+up|breakfast)(?![${W}])`, "i");
/**
 * The only guess about the half of the day: a bare hour of a plan that is an evening one. At seven it is taken; at eight and later the morning is as good
 * a reading of the number, so the person is asked. An hour with minutes, "ранку", "am" and 24-hour times are never moved.
 */
const guessEvening = (state: State, text: string): void => {
  // Nobody gets up at half past six in the evening.
  if (state.hour !== null && state.part === null && !state.exactHour && state.hour < 12 && WAKING.test(text)) return void (state.part = "morning");
  // A plane or a train leaves at 5:40 of the morning as often as of the evening.
  if (state.hour !== null && state.part === null && !state.exactHour && state.hour >= 4 && state.hour <= 6 && LEAVING.test(text)) {
    // "Виліт о 6:40" is read from a ticket, and a ticket has 24 hours. "The flight is at 6:40" may be either.
    if (state.minute !== 0 && /(?:рейс|літак|самол[её]т|виліт|вылет|поїзд|потяг|поезд)/i.test(text)) state.exactHour = true;
    else state.isGuess = true;
  }
  if (state.hour === null || state.part !== null || state.exactHour || state.hour < 1 || state.hour > 11) return;
  const isDining = DINING.test(text);
  if (!isDining && !EVENING_PLAN.test(text)) return;
  // "Dinner at 7:30" stays at 7:30, and the person is asked. A bare 1 to 6 is the afternoon as it is.
  if (!state.isBare) return void (state.isGuess ||= state.hour > 6);
  state.part = "evening";
  if (state.hour > 7 || (isDining && state.hour === 7)) state.isGuess = true;
};

const repeatRule = (body: string, repeat: Repeat, part?: DayPart): Rule => ({
  pattern: re(body),
  apply: (_, state) => {
    state.repeat = repeat;
    if (part !== undefined) state.part = part;
  },
});
const dayRule = (body: string, offset: number, part?: DayPart): Rule => ({
  pattern: re(body),
  apply: (_, state) => {
    if (state.day !== null) return false;
    state.day = addDays(startOfDay(state.now), offset);
    state.saidToday = offset === 0;
    if (part !== undefined) state.part = part;
  },
});

/** "В два магазини", "в пять коробок": a number of things, not an hour. */
const COUNTED = /^\s+(?:[\p{L}'’ʼ-]*(?:ів|їв|ов|ев|ей|их|іх|ых|ок|ек|ах|ях|ам|ям|ами|ями|[иіыая])|раз|лет|мест|місц\p{L}*|рок\p{L}*|сторін\p{L}*|страниц|хвилин|минут|книг|груп|кімнат|комнат|днів|дней)(?![\p{L}'’ʼ-])/iu;
const NAMED = /^\s+(?:дзвінок|звонок|урок|зустрічі|нарада|вечеря|кава|пара|лекція|лекция|тренировка|встреча|стрижка|репетиція|репетиция|если|якщо|или|або|чи|и|і|\p{L}*(?:буди|бери|вези|неси|веди|звони|купи|пиши|помни|жди))(?![\p{L}'’ʼ-])/iu;
const isCounted = (next: string): boolean => COUNTED.test(next) && !NAMED.test(next);
const EN_COUNTED = /^\s+(?:[a-z'-]*[^s\W]s|people|men|women|kids|children|persons?|[a-z'-]+\s+of)(?![a-z])/i;
/** After "на" and "for", which stand before an hour and before an amount alike: what follows is counted. */
export const isAmount = (next: string): boolean => {
  if (new RegExp(`^\\s+(?:(?:${ANY_MONTH}|числа|a\\.?m|p\\.?m|день|люд\\S*|осіб|человек|штук|тиж\\S*|раз\\S*)(?![${W}]))`, "i").test(next)) return true;
  if (new RegExp(`^\\s+(?:${INFINITIVE}|${ANY_WEEKDAY}|(?:завтра|сьогодні|сегодня|післязавтра|послезавтра|у|в|на|і|й|та|и|за|до|з|щодня|кожного)(?![${W}]))`, "i").test(next)) return false;
  return isCounted(next) || EN_COUNTED.test(next);
};

/** "Buy" in "buy 5 to 7 apples": a verb that waits for its thing. */
export const ENDS_WITH_VERB = new RegExp(`(?<![${W}])(?:${INFINITIVE})\\s*$`, "i");
/** What may follow an hour that no other word proves. */
export const AFTER_HOUR = new RegExp(`^\\s*(?:$|[,.;!?]|(?:в|у|до|з|із|к|с|на)\\s|${INFINITIVE})`, "i");

/** Between a number and an hour even a piece of a month is one: "20 ію", "10 ноя", "5 маю". */
const monthPiece = (word: string): number | undefined => word.length < 2 ? undefined : HEARD_MONTHS.find(([name]) => name.startsWith(sound(word)) || (word.length > 2 && lettersApart(sound(word), name) < 2))?.[1];
const BEFORE_HOUR = `(?=\\s*,?\\s+(?:[іи]\\s+)?(?:at|об?|во?|у)\\s+${HOUR_NEXT})`;
const isDaySaid = (s: State): boolean => s.day !== null || s.weekday !== null || s.moment !== null || s.repeat !== null || s.saidToday || s.isDayNamed;
/** An hour whose day was not understood is not today's: some word that is left sounds like a day. */
const hasHeardDay = (text: string): boolean => (text.match(/[а-яіїєґё'-]{5,}/gi) ?? []).some((word) => nearest(HEARD_DAYS, word) !== undefined || nearest(HEARD_MONTHS, word) !== undefined);

/** "Завтра" with a letter or two misheard: "савтра", "сафтра", "завра". */
const TOMORROW = "(?:[зс]а[вфу]тр[ао]|завра)";

/** "Next week" by itself, with the word before it. */
export const NEXT_WEEK = `(?:(?:from|starting|since|by|for)\\s+)?next\\s+week|(?:(?:на|з|із|від|со?|от|до)\\s+)?(?:наступн|${NEXT})[а-яіїєґё]{1,3}\\s+(?:тижн[яіюеи]|тиждень|недел[еюиіяї])|на\\s+${NEXT}[а-яіїєґё]{1,3}\\s+неділ[іиею]`;

/** Order matters: longer and more specific phrases first, each match is cut out of the text. */
const RULES: Rule[] = [
  // Only languages/gloss.ts writes "qxq": the words are read in two ways there. "Venerdì prossimo" said on a Monday is this Friday for one and the next for another.
  { pattern: re(`(?:on\\s+|by\\s+)?next\\s+(${ANY_WEEKDAY})\\s+qxq`), apply: (m, s) => {
    const monday = nextWeekday(s.now, 1, false);
    s.day = nextWeekday(monday, weekdayOf(m[1] ?? ""), true);
    if (nextWeekday(s.now, weekdayOf(m[1] ?? ""), false) < monday) s.isGuess = true;
  } },
  { pattern: re("qxq"), apply: (_, s) => { s.isGuess = true; } },
  { pattern: re(`(?:поза)?вчора(?:\\s+(?:вранці|зранку|ввечері|увечері|вдень|вночі))?|учора|(?:поза)?вчера|yesterday|(?:(?:у|в|на|on)\\s+)?(?:(?:поза)?минул\\S+|прошл\\S+|last|this\\s+past)\\s+(?:${ANY_WEEKDAY}|night|week|weekend|month|year|тиж\\S+|недел\\S+|м[іе]с\\S+|р[ао]\\S+|год\\S*|вихідн\\S+|выходн\\S+)|(?:${NUM}\\s+)?(?:дні|днів|дня|дней|день|тижні|тижнів|тиждень|недели|недель|неделю|місяц\\S+|месяц\\S*|days?|weeks?|months?)\\s+(?:тому(?!\\s+(?:що|шо))|назад|ago)`), apply: (_, s) => { s.isOver = true; } },
  // "From Monday to Friday" is every working day for a stand-up and one week for a holiday, so the person looks at it. So is "from the 5th to the 10th of January".
  { pattern: re(`(?:з|із|с|від|от|from)\\s+(${ANY_WEEKDAY})\\s+(?:по|до|to|till|until|through)\\s+(${ANY_WEEKDAY})`), apply: (m, s) => {
    const [first, last] = [weekdayOf(m[1] ?? ""), weekdayOf(m[2] ?? "")];
    if (first === 1 && last === 5) s.repeat = "weekdays";
    else s.weekday = first;
    s.isGuess = true;
  } },
  { pattern: re(`(?:з|із|с|від|от|from)\\s+(\\d{1,2})\\s+(?:по|до|to|till|until|through)\\s+\\d{1,2}\\s+(${ANY_MONTH})`), apply: (m, s) => {
    if (!setMonthDay(s, Number(m[1]), monthOf(m[2] ?? ""))) return false;
    s.isGuess = true;
  } },
  // Repeats
  repeatRule(`every\\s+morning|щоран(?:ку|ок|ка|ці)|${EACH}\\s+(?:ран(?:ок|к[уаоі]|ком)|утр(?:[оауеі]|ом))`, "daily", "morning"),
  repeatRule(`every\\s+(?:evening|night)|щовеч[оеі]ра?|${EACH}\\s+веч[еоі]р(?:[аоуиі]|[оа]м)?`, "daily", "evening"),
  repeatRule(`щоноч[іи]|${EACH}\\s+н[іо]ч(?:[ьіи]|[ьі]?ю)`, "daily", "night"),
  repeatRule(`(?:every|each)\\s+(?:weekday|workday|working\\s+day)|(?:on\\s+)?weekdays|(?:по|у|в)\\s+будн(?:[яа][хм]|ім\\s+дням|і(?:\\s+дні)?)|щобудн[яіие]|${EACH}\\s+(?:будн[а-яіїєґё]{1,3}|рабоч[а-яіїєґё]{2,3}|робоч[а-яіїєґё]{2,3})\\s+${DAY_WORD}`, "weekdays"),
  repeatRule(`(?:every|each)\\s+day|everyday|daily|once\\s+a\\s+day|(?:один\\s+)?раз\\s+(?:на|в)\\s+день|щод(?:ень|н[яіюеи])|щоденно|${EACH}\\s+${DAY_WORD}|ежедневн[оаы]`, "daily"),
  // A repeat has no exceptions: without the weekend it is every working day, any other one the person has to look at.
  { pattern: re(`(?:о?крім|кроме|except(?:\\s+(?:for|on))?|but\\s+not(?:\\s+on)?)\\s+(?:(?:в|у|на)\\s+)?(вихідн\\S+|выходн\\S+|(?:the\\s+)?weekends?|(?:${ANY_WEEKDAY})s?(?:(?:\\s*,\\s*|\\s+(?:і|й|та|и|and)\\s+)(?:${ANY_WEEKDAY})s?)*)`), apply: (m, s) => {
    const isWeekend = /вихідн|выходн|weekend/i.test(m[1] ?? "") || (/суб|sat/i.test(m[1] ?? "") && /нед|воскр|sun/i.test(m[1] ?? "") && (m[1] ?? "").split(/[\s,]+/).length === 3);
    if (isWeekend && s.repeat === "daily") s.repeat = "weekdays";
    else s.isGuess = true;
  } },
  { pattern: re(`${EACH}\\s+(?:вихідн\\S+|выходн\\S+|weekend)`), apply: (_, s) => { s.repeat = "weekly"; s.weekday = 6; s.isGuess = true; } },
  // "Кожного першого числа місяця", "on the 1st of every month"
  { pattern: re(`${EACH}\\s+(?:(\\d{1,2})${DAY_END}?|(${DAY_WORDS}|${DAY_NAMED})|(${EN_DAY}))\\s+(?:числ[оа](?:\\s+${MONTH_WORD})?|${MONTH_WORD}|of\\s+(?:the\\s+)?month)|(?:on\\s+)?(?:the\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)|(${EN_DAY}))\\s+(?:day\\s+)?of\\s+(?:every|each)\\s+month`), apply: (m, s) => {
    const words = m[3] ?? m[5];
    if (!setDayOfMonth(s, words !== undefined ? toEnDay(words) : toNumber(m[1] ?? m[2] ?? m[4]))) return false;
    s.repeat = "monthly";
  } },
  // "Каждую неділю" is Russian in the letters of a Ukrainian recogniser, so it is a week; "кожну неділю" is Sunday.
  repeatRule(`(?:every|each)\\s+week|weekly|щотиж(?:день|н[яіюеи]|нево)|${EACH}\\s+${WEEK_WORD}|кажд[а-яіїєґё]{1,3}\\s+неділ[юяиіеї]|ежен[еи]д[еі]льн[оаы]`, "weekly"),
  repeatRule(`(?:every|each)\\s+month|monthly|щом[іи]сяц[яіьюеи]|щомісячно|${EACH}\\s+${MONTH_WORD}|ежемесячн[оаы]`, "monthly"),
  repeatRule(`(?:every|each)\\s+year|yearly|annually|щор(?:оку|ок|ік|ічно)|${EACH}\\s+(?:р[іо]к(?:у|а|ом)?|год(?:а|у|ом)?)|ежегодн[оаы]`, "yearly"),
  {
    pattern: re(`(?:(?:${EACH}|по)\\s+|що)(${ANY_WEEKDAY})|(?:on\\s+)?((?:mon|tues|wednes|thurs|fri|satur|sun)day)s`),
    apply: (match, state) => {
      state.repeat = "weekly";
      state.weekday = weekdayOf(match[1] ?? match[2] ?? "");
    },
  },
  // "Щовівторка" in two words; "сказав, що неділі мало" has no hour after it.
  { pattern: re(`що\\s+(понеділка|вівторка|середи|четверга|п'?ятниці|суботи|неділі)${BEFORE_HOUR}`), apply: (m, s) => { s.repeat = "weekly"; s.weekday = weekdayOf(m[1] ?? ""); s.isGuess = true; } },

  // Exact distance from now
  { pattern: re("(?:in\\s+)half\\s+an\\s+hour|через\\s+(?:пів\\s*години|пол\\s*часа)"), apply: (_, s) => { s.moment = new Date(s.now.getTime() + 30 * 60_000); } },
  { pattern: re(`(?:in\\s+an\\s+hour\\s+and\\s+a\\s+half|через\\s+(?:півтори\\s+години|полтора\\s+часа))${AND_MINUTES}`), apply: (m, s) => { s.moment = new Date(s.now.getTime() + (90 + tailMinutes(m.slice(1))) * 60_000); } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?(?:minutes?|mins?|хвилин[уиіаы]?|хв|м[иі]нут[уыиіа]?)`), apply: (m, s) => { s.moment = new Date(s.now.getTime() + toNumber(m[1]) * 60_000); } },
  // "Через год" is a year in Russian, "через 2 год" is two hours in Ukrainian.
  { pattern: re("через\\s+год"), apply: (_, s) => { s.day = addMonths(startOfDay(s.now), 12); } },
  { pattern: re("через\\s+(?:пів\\s*року|пол\\s*года)"), apply: (_, s) => { s.day = addMonths(startOfDay(s.now), 6); } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?${HOUR_WORDS}${AND_MINUTES}`), apply: (m, s) => {
    s.moment = new Date(s.now.getTime() + toNumber(m[1]) * 3_600_000 + tailMinutes(m.slice(2)) * 60_000);
  } },
  { pattern: re(`(?:in|через)\\s+(${NUM})\\s+(?:and\\s+a\\s+half|[зс]\\s+половин\\S+)\\s+${HOUR_WORDS}`), apply: (m, s) => { s.moment = new Date(s.now.getTime() + (toNumber(m[1]) + 0.5) * 3_600_000); } },
  { pattern: re("(?:in\\s+a\\s+week\\s+and\\s+a\\s+half|через\\s+(?:півтора\\s+тижн[яі]|полтор[аы]\\s+недел[иі]))"), apply: (_, s) => { s.day = addDays(startOfDay(s.now), 10); s.isGuess = true; } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?(?:days?|день|дн(?:[яіюеи]|ів|[еі]й))|(${NUM})\\s+days?\\s+from\\s+(?:now|today)`), apply: (m, s) => {
    s.day = addDays(startOfDay(s.now), toNumber(m[1] ?? m[2]));
    // "Через день" is "every other day" as often as "in a day".
    if (/^через\s+день$/i.test(m[0])) s.isGuess = true;
  } },
  // "За тиждень оплатити оренду": in a week or within it, so the person is asked.
  { pattern: re(`за\\s+тиждень(?=\\s+${INFINITIVE})`), apply: (_, s) => { s.day = addDays(startOfDay(s.now), 7); s.isGuess = true; } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?(?:weeks?|тижнів|${WEEK_WORD}|неділ[юіи])`), apply: (m, s) => { s.day = addDays(startOfDay(s.now), 7 * toNumber(m[1])); } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?(?:months?|${MONTH_WORD})`), apply: (m, s) => { s.day = addMonths(startOfDay(s.now), toNumber(m[1])); } },
  { pattern: re(`(?:in|через)\\s+(?:(${NUM})\\s+)?(?:years?|рік|роки|років|года|лет)`), apply: (m, s) => { s.day = addMonths(startOfDay(s.now), 12 * toNumber(m[1])); } },

  // Named days
  // A recogniser that was given the other language writes "послезавтра" in many ways: "повзавтра", "поскавтра", "повслі завтра". No other word begins and ends so.
  dayRule(`(?:the\\s+)?day\\s+after\\s+tomorrow|п[а-яіїєґё'-]{0,6}(?:завтр|[зс]?а[вфу]тр|[еєияіa]завр)[ао]|п[оіиуеєа](?:в[сз]л?|[сз]л)[іиыеєяй]\\s+${TOMORROW}|п[оіи]вл[іиеєяй]\\s+${TOMORROW}`, 2),
  // "На допусли завтра" is "надо послезавтра": the word before has grown to it. The word stays, and the person is asked.
  { pattern: re(`(?<=[а-яіїєґё]п[оіиуеєа](?:в[сз]л?|[сз]л)[іиыеєяй]\\s+)${TOMORROW}`), apply: (_, s) => { if (s.day !== null) return false; s.day = addDays(startOfDay(s.now), 2); s.isGuess = true; } },
  // "По завтра", "сле завтра": a piece of that word, or of another. "Павлі завтра" is that too, or it is Pavla: the name stays. The person is asked.
  { pattern: re(`(павс?л[іи]|п[оіи]с?|п[оіи]сл?|[оі]?сл[іиеєя])(?=\\s+${TOMORROW})`), apply: (_, s) => { s.isGuess = true; return false; } },
  dayRule(`(?:by\\s+|до\\s+|на\\s+)?(?:tomorrow|tmrw|(?:на|[ув])?${TOMORROW}|завтрашній\\s+день)`, 1),
  // "Засавтра", "слезавтра": the end is tomorrow, and nobody knows what the beginning was.
  { pattern: re("[а-яіїєґё'-]+[зс]а[вфу]тр[ао]"), apply: (_, s) => { if (s.day !== null) return false; s.day = addDays(startOfDay(s.now), 1); s.isGuess = true; } },
  // "This morning" said at noon has already been.
  ...(["morning", "afternoon", "evening"] as const).map((part) => dayRule(`this\\s+${part}`, 0, part)),
  dayRule("tonight|сьогодн[іия]\\s+[ву]веч[еі]р[іие]", 0, "evening"),
  dayRule("(?:by\\s+|до\\s+|на\\s+)?(?:today|сьогодн[іия]|с[еіь]?годн[яіие])", 0),
  {
    pattern: re("(?:on\\s+|at\\s+)?(?:the\\s+|this\\s+)?weekend|(?:на|у|в)\\s+(?:ці\\s+)?вихідн(?:их|і)|(?:на|в)\\s+(?:эти\\s+)?выходны[ех]"),
    apply: (_, s) => { s.day = nextWeekday(s.now, 6, true); },
  },
  { pattern: re(NEXT_WEEK), apply: (_, s) => { if (s.day === null) { s.day = nextWeekday(nextWeekday(s.now, 1, false), s.weekday ?? 1, true); s.isWeekOnly = s.weekday === null; } } },
  { pattern: re("(?:(?:в|у|на)\\s+)?(?:останній|последний)\\s+день\\s+м[іе]сяц[яа]|(?:on\\s+)?the\\s+last\\s+day\\s+of\\s+the\\s+month"), apply: (_, s) => { if (s.day === null) s.day = new Date(s.now.getFullYear(), s.now.getMonth() + 1, 0); } },
  { pattern: re("next\\s+month|наступного\\s+місяця|в\\s+следующем\\s+месяце"), apply: (_, s) => { if (s.day === null) { const d = addMonths(startOfDay(s.now), 1); d.setDate(1); s.day = d; } } },

  // "At 9.05", "в 9.05", "9.05 am": the word beside it says that this is a clock, not the ninth of May
  { pattern: re(`(?:at|@|об?|в|у)\\s*(\\d{1,2})\\.(\\d{2})(?!\\.?\\d)(?:\\s*(${HALF}))?|(?:${AT}\\s*)?(\\d{1,2})\\.(\\d{2})\\s*(${HALF})`), apply: (m, s) => {
    const done = setTime(s, Number(m[1] ?? m[4]), Number(m[2] ?? m[5]), m[3] ?? m[6]);
    if (done) s.isBare = false;
    if (done && is24(m[1] ?? "")) s.exactHour = true;
    return done;
  } },

  // Calendar dates. A dotted number is one of them only when nothing else names the day, see `isClock`.
  { pattern: re("(?:on\\s+)?(\\d{4})-(\\d{2})-(\\d{2})"), apply: (m, s) => setMonthDay(s, Number(m[3]), Number(m[2]) - 1, Number(m[1])) },
  { pattern: re(`${ON}(\\d{1,2})\\.(\\d{2})(?:\\.(\\d{4}|\\d{2}))?`), apply: (m, s) => {
    const year = m[3] === undefined ? undefined : Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
    if (year === undefined && isClock(m, s)) return false;
    const named = s.day;
    if (Number(m[2]) < 1 || Number(m[2]) > 12 || !setMonthDay(s, Number(m[1]), Number(m[2]) - 1, year)) return false;
    // "Tomorrow 9.05": the day is known already and it is another one, so this is a clock.
    if (named === null || year !== undefined || s.day?.getTime() === named.getTime()) return true;
    s.day = named;
    return false;
  } },
  { pattern: re("(?:on\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?"), apply: (m, s) => {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const year = m[3] === undefined ? undefined : Number(m[3]);
    return second > 12 ? setMonthDay(s, second, first - 1, year) : first > 12 ? setMonthDay(s, first, second - 1, year) : setMonthDay(s, second, first - 1, year);
  } },
  { pattern: re(`${ON}(?:the\\s+)?(?:(\\d{1,2})${DAY_END}?|(${DAY_WORDS}|${DAY_NAMED}))\\s+(?:of\\s+)?(${ANY_MONTH})(?:\\s+(?:(\\d{4})(?:\\s+року|\\s+года)?|(наступного\\s+року|следующего\\s+года|next\\s+year)))?`), apply: (m, s) =>
    setMonthDay(s, toNumber(m[1] ?? m[2]), monthOf(m[3] ?? ""), m[4] !== undefined ? Number(m[4]) : m[5] !== undefined ? s.now.getFullYear() + 1 : undefined) },
  { pattern: re(`${ON}(${ANY_MONTH})\\s+(?:the\\s+)?(${EN_DAY})`), apply: (m, s) => setMonthDay(s, toEnDay(m[2] ?? ""), monthOf(m[1] ?? "")) },
  { pattern: re(`${ON}(?:the\\s+)?(${EN_DAY})\\s+(?:of\\s+)?(${ANY_MONTH})`), apply: (m, s) => setMonthDay(s, toEnDay(m[1] ?? ""), monthOf(m[2] ?? "")) },
  { pattern: re(`${ON}(${ANY_MONTH})\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), apply: (m, s) => setMonthDay(s, Number(m[2]), monthOf(m[1] ?? ""), m[3] === undefined ? undefined : Number(m[3])) },
  { pattern: re(`(?:on\\s+|by\\s+)the\\s+(\\d{1,2})(?:st|nd|rd|th)|(?:до\\s+|на\\s+|к\\s+)?(?:(\\d{1,2})(?:${DAY_END}?\\s+числ[ао]|\\s*-?го)|(${DAY_WORDS}|${DAY_NAMED})\\s+числ[ао])|(?:на|до|к)\\s+(\\d{1,2})\\s?-?\\s?(?:те|тє|е|є)(?=\\s*(?:$|[,.;!?])|\\s+${INFINITIVE})`), apply: (m, s) => {
    return setDayOfMonth(s, toNumber(m[1] ?? m[2] ?? m[3] ?? m[4]));
  } },
  // "Тринадцатого день рождения Маши", "п'ятого подзвонити мамі": such a word alone, before a birthday or something to do. "Спросить у первого" and "с первого раза" are no days.
  { pattern: re(`(?<=(?:^|[,.;:])\\s*|\\s(?:и|і|й|та|а)\\s+)(${DAY_WORDS})(?=\\s+(?:${INFINITIVE}|${BIRTHDAY}))|(?<=${BIRTHDAY}(?:\\s+[^\\s,.;]+)?\\s+)(${DAY_WORDS})(?=\\s*(?:$|[,.;!?]))`), apply: (m, s) =>
    // "У травні день народження мами п'ятнадцятого": the month stands apart.
    s.day === null && !re(ANY_MONTH).test(m.input) && setDayOfMonth(s, toNumber(m[1] ?? m[2])) },
  // "Двадцять восьмого о вісімнадцятій", "the 28th at six": beside an hour it is a day of the month. A bare "28 о 18:00" may be a bus, so the person is asked.
  { pattern: re(`(?:до\\s+|на\\s+|к\\s+|the\\s+|(кожного\\s+|каждого\\s+|every\\s+))?(?:(?:(${DAY_WORDS})|(\\d{1,2})(?:st|nd|rd|th)|(${EN_DAY}))(?=\\s+(?:at|об?|в|у)\\s+${HOUR_NEXT})|(\\d{1,2})(?=\\s+(?:at|об?)\\s+${HOUR_NEXT})${NOT_NUMBERED}${ALONE})|(?<=${HOUR_BEFORE}\\s+)(${DAY_WORDS})(?=\\s*(?:$|[,.;!?]))`), apply: (m, s) => {
    // "Завтра о десятій": another word has named the day already.
    if (s.day !== null || !setDayOfMonth(s, m[4] !== undefined ? toEnDay(m[4]) : toNumber(m[2] ?? m[3] ?? m[5] ?? m[6]))) return false;
    if (m[1] !== undefined) s.repeat = "monthly";
    if (m[5] !== undefined) s.isGuess = true;
  } },
  { pattern: re(`(?:on\\s+|by\\s+)?(?:the\\s+)?(${ANY_WEEKDAY})\\s+after\\s+next`), apply: (m, s) => { s.day = addDays(nextWeekday(s.now, weekdayOf(m[1] ?? ""), false), 7); s.isGuess = true; } },
  {
    pattern: re(`(?:on\\s+|by\\s+|до\\s+|у\\s+|во?\\s+|на\\s+)?(?:next|(?:наступн|${NEXT})[а-яіїєґё]{1,3})\\s+(${ANY_WEEKDAY})`),
    apply: (m, s) => {
      // "Next Friday" is the Friday of the next calendar week, whatever today is.
      const monday = nextWeekday(s.now, 1, false);
      s.day = nextWeekday(monday, weekdayOf(m[1] ?? ""), true);
    },
  },
  {
    pattern: re(`(?:on\\s+|by\\s+|from\\s+|since\\s+|until\\s+|till\\s+|this\\s+|у\\s+|во?\\s+|на\\s+|до\\s+|з\\s+|із\\s+|со?\\s+|від\\s+|от\\s+|ко?\\s+|цю\\s+|цього\\s+|цієї\\s+|эту\\s+|этот\\s+)*(${ANY_WEEKDAY})`),
    apply: (m, s) => {
      // "Next week on Wednesday", "у середу наступного тижня": one day, said in two pieces.
      if (s.isWeekOnly && s.day !== null) {
        s.day = nextWeekday(s.day, weekdayOf(m[1] ?? ""), true);
        s.isWeekOnly = false;
        return;
      }
      // "In a week on Tuesday", "Tuesday the 5th" when the 5th is a Monday: two days, and one of them is not meant.
      if (s.day !== null && s.day.getDay() !== weekdayOf(m[1] ?? "")) s.isGuess = true;
      if (s.day !== null || s.weekday !== null) return false;
      s.weekday = weekdayOf(m[1] ?? "");
    },
  },
  // Right before an hour a word that sounds like a day is one: "вторгні в 6:30", "3 янгоря о п'ятій". The nearest day is shown, and the person is asked.
  { pattern: re(`(?:(\\d{1,2})${DAY_END}?|(${DAY_WORDS}|${DAY_NAMED}))\\s+([а-яіїєґё'-]+)${BEFORE_HOUR}`), apply: (m, s) => {
    const month = monthPiece(m[3] ?? "") ?? nearest(HEARD_MONTHS, m[3] ?? "");
    if (isDaySaid(s) || month === undefined || !setMonthDay(s, toNumber(m[1] ?? m[2]), month)) return false;
    s.isGuess = true;
  } },
  { pattern: re(`(?:(${EACH})\\s+|(?:во?|у|на|до|к|(?:наступн|${NEXT})[а-яіїєґё]{1,3})\\s+)*([а-яіїєґё'-]+)${BEFORE_HOUR}`), apply: (m, s) => {
    if (isDaySaid(s)) return false;
    // "Вторгнення" is a word of its own; what happens "во вторгнення о п'ятій" is "во вторник".
    const day = nearest(HEARD_DAYS, m[2] ?? "") ?? (/^(?:во?|у|кож\S+)\s+вторгнен/i.test(m[0]) ? 2 : undefined);
    // "Кожен … о п'ятій": something repeats, and it was not understood what.
    s.isGuess ||= day !== undefined || m[1] !== undefined;
    if (day === undefined) return false;
    s.weekday = day;
    if (m[1] !== undefined) s.repeat = "weekly";
  } },

  // Clock times
  { pattern: re("(?:at\\s+)?(?:noon|midday)|опівдні|в\\s+полдень"), apply: (_, s) => { s.exactHour = true; return setTime(s, 12, 0); } },
  { pattern: re("(?:в|у)\\s+(?:обід|обед)"), apply: (_, s) => setTime(s, 13, 0) },
  { pattern: re("(?:at\\s+)?midnight|опівночі|в\\s+полночь"), apply: (_, s) => { s.exactHour = true; if (setTime(s, 0, 0)) s.day = addDays(s.day ?? startOfDay(s.now), 1); } },
  { pattern: re(`(?:at\\s+)?half\\s+past\\s+(\\d{1,2}|${EN_HOURS})(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, toNumber(m[1]), 30, m[2]) },
  { pattern: re(`(?:at\\s+)?(?:(?:a\\s+)?(quarter)|(${EN_STEPS})(?:\\s+minutes)?)\\s+(?:past|after)\\s+(\\d{1,2}|${EN_HOURS})(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, toNumber(m[3]), m[1] !== undefined ? 15 : toNumber(m[2]), m[4]) },
  // "At ten to seven" and "ten minutes to seven" are an hour. "Tomorrow ten to seven" may be from ten to seven as well, so the person is asked.
  { pattern: re(`(?:(at\\s+)?(?:(?:a\\s+)?(quarter)|(${EN_STEPS})(\\s+minutes)?)|(?<=\\s{3,}|^\\s*)(${EN_STEPS}))\\s+(?:to|till)\\s+(\\d{1,2}|${EN_HOURS})(?:\\s+(${HALF}))?`), apply: (m, s) => {
    const isProved = m[1] !== undefined || m[2] !== undefined || m[4] !== undefined;
    if (!isProved && !/(?:^|\s{3})\s*$/.test(m.input.slice(0, m.index))) return false;
    if (!setTime(s, hourBefore(toNumber(m[6])), 60 - (m[2] !== undefined ? 15 : toNumber(m[3] ?? m[5])), m[7])) return false;
    s.isGuess ||= !isProved;
  } },
  // Half past eight for a Briton, half past seven for a German.
  { pattern: re(`at\\s+half\\s+(${EN_HOURS})(?:\\s+(${HALF}))?`), apply: (m, s) => { if (!setTime(s, toNumber(m[1]), 30, m[2])) return false; s.isGuess = true; } },
  // "О восьмій з половиною", "в семь с половиной". "В 2 с половиной раза" counts something.
  { pattern: re(`(?:об?|во?|у|до|к)\\s+(\\d{1,2}|(?:${ORDINAL})(?:ій|ьій|ої|ьої)|${CARDINALS})(?:\\s+годин[іи]|\\s+час(?:ов|ів|а)?)?\\s+[зс]\\s+половин\\S+(?!\\s+(?:годин|час|раз|м[іе]с|тиж|недел))(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, toNumber(m[1]), 30, m[2]) },
  // "Пів на сьому", "полседьмого", "чверть на сьому", "в пять минут седьмого" are the hour before; "за чверть сьома" and "без пятнадцати семь" too.
  { pattern: re(`(?:(?:об?|в|до|після)\\s+)?(?:пів\\s+(?:на\\s+)?(${ORDINAL})ь?[аоуиїіяює]\\S*|(?:пол\\s*|[вк]\\s+половин[еу]\\s+)(${ORDINAL})(?:ого|ь?его)|(?:(?<=(?:об?|до|після)\\s+)пів\\s+на|[вк]\\s+половин[еу])\\s+(\\d{1,2})(?![\\d:.]))(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, hourBefore(toNumber(m[1] ?? m[2] ?? m[3])), 30, m[4]) },
  { pattern: re(`(?:(?:об?|во?|у)\\s+)?(?:(ч(?:ет)?верть)|(${STEPS})\\s+(?:хвилин[аиу]?|минут[аыу]?)|(?<=об?\\s+)(п'?ять|десять|двадцять(?:\\s+п'?ять)?))\\s+(?:на\\s+(${ORDINAL})[уюя]|(${ORDINAL})(?:ого|ь?его)|(?<=об?\\s+чверть\\s+)на\\s+(\\d{1,2})(?![\\d:.]))${NO_HOUR}(?:\\s+(${HALF}))?`), apply: (m, s) =>
    isFirstThing(m, m[4] ?? m[5]) ? false : setTime(s, hourBefore(toNumber(m[4] ?? m[5] ?? m[6])), m[1] !== undefined ? 15 : toNumber(m[2] ?? m[3]), m[7]) },
  // "Десять по восьмій", "чверть по восьмій", "двадцять хвилин після восьмої" are after the hour itself.
  { pattern: re(`(?:об?\\s+)?(?:(?:(чверть)|(${STEPS})\\s+хвилин[аиу]?)\\s+(?:по|після)|(п'?ять|десять|двадцять(?:\\s+п'?ять)?|5|10|20|25)\\s+по)\\s+(${ORDINAL})(?:ій|ьій|ої|ьої)${NO_HOUR}(?:\\s+(${HALF}))?`), apply: (m, s) =>
    isFirstThing(m, m[4]) ? false : setTime(s, toNumber(m[4]), m[1] !== undefined ? 15 : toNumber(m[2] ?? m[3]), m[5]) },
  // "Купити за 10 другу книжку" is a price.
  { pattern: re(`(?:за|без)\\s+(чверт[ьі]|четверти|(?:двадцати|двадцяти)\\s+п'?яти|десяти|п'?ятнадцат[иі]|п'?ятнадцяти|двадцати|двадцяти|п'?яти|${STEPS})\\s+(?:хвилин[аиу]?\\s+|минут[аыу]?\\s+)?(?:(${ORDINAL})[аяу]|до\\s+(${ORDINAL})(?:ої|ьої)|(${CARDINALS})|(?<=без\\s.{1,30}|за\\s+чверть\\s+)(\\d{1,2})(?![\\d:.]))(?:\\s+(${HALF}))?`), apply: (m, s) =>
    /^за\s+(?:\d+\s+\S+|\S+\s+\S+у)$/i.test(m[0]) && isFirstThing(m, m[2]) ? false : setTime(s, hourBefore(toNumber(m[2] ?? m[3] ?? m[4] ?? m[5])), 60 - (/^ч/i.test(m[1] ?? "") ? 15 : toNumber(m[1])), m[6]) },
  { pattern: re(`(?:${AROUND}\\s*)?(\\d{1,2})[:.](\\d{2})(?:\\s*(${HALF}))?`), apply: (m, s) => {
    const done = setTime(s, Number(m[1]), Number(m[2]), m[3]);
    if (done) s.isBare = false;
    if (done && m[3] === undefined && is24(m[1] ?? "")) s.exactHour = true;
    return done;
  } },
  { pattern: re(`(?:${AT}\\s*)?(\\d{1,2})\\s+(?:год\\S*|час(?:ов|ів|а)?)\\s+(\\d{1,2})\\s+(?:хв\\S*|минут\\S*)(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, Number(m[1]), Number(m[2]), m[3]) },
  { pattern: re(`(?:at|об?|в)\\s+(\\d{1,2})\\s+(${MINUTES})(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, Number(m[1]), toMinutes(m[2]), m[3]) },
  { pattern: re(`(?:${AROUND}\\s*)?(\\d{1,2})(?:\\s*-?\\s*(?:й|ій|тій|мій))?(?:\\s+годині|\\s+години|\\s+годину|\\s+час(?:ов|ів|а)?)?\\s*(${HALF})`), apply: (m, s) => setTime(s, Number(m[1]), 0, m[2]) },
  { pattern: re(`(?:(?:at|by)\\s+)?(${EN_HOURS})(?:\\s+(${EN_MINUTES}))?\\s+(am|pm|a\\.m\\.|p\\.m\\.)`), apply: (m, s) => setTime(s, toNumber(m[1]), m[2] === undefined ? 0 : toEnMinutes(m[2]), m[3]) },
  { pattern: re(`(?:${AT}\\s*)?(\\d{1,2}|${EN_HOURS})\\s+o'?clock`), apply: (m, s) => setTime(s, toNumber(m[1]), 0) },
  { pattern: re(`(?:at|об?)\\s+(\\d{1,2})(?:\\s*-?(?:й|ій))?(?:\\s+год(?:ині|ину|ини|\\.)?)?`), apply: (m, s) => setTime(s, Number(m[1]), 0) },
  { pattern: re(`на\\s+(\\d{1,2})(?:-?(?:у|ту|му))?\\s+(?:годину|год)`), apply: (m, s) => setTime(s, Number(m[1]), 0) },
  { pattern: re(`after\\s+(${EN_HOURS}|\\d{1,2})(?!\\s+(?:minutes?|hours?|days?|weeks?|months?|years?|of|people|times?))(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, toNumber(m[1]), 0, m[2]) },
  { pattern: re(`at\\s+(${EN_HOURS})(?:\\s+(${EN_MINUTES}))?(?:\\s+(${HALF}))?`), apply: (m, s) => setTime(s, toNumber(m[1]), m[2] === undefined ? 0 : toEnMinutes(m[2]), m[3]) },
  { pattern: re(`(?:об?|на|до|після|зі?|із|від|перед)\\s+(${ORDINAL})(?:ій|і|ї|ьій|у|ю|ьої|ої)(?:\\s+годин[іиу])?(?:\\s+(${MINUTES}))?(?:\\s+хвилин)?(?:\\s+(${HALF}))?`), apply: (m, s) => {
    // "До першої зустрічі", "на другу спробу": without "о" an hour is proved by a word that belongs to it, or by what follows: a verb, a place, the end.
    const isProved = /^об?\s/i.test(m[0]) || m[2] !== undefined || m[3] !== undefined || /годин/i.test(m[0]);
    if (!isProved && (/\s(?:перш|друг)/i.test(m[0]) || !AFTER_HOUR.test(m.input.slice(m.index + m[0].length)))) return false;
    return setTime(s, toNumber(m[1]), toMinutes(m[2]), m[3]);
  } },
  // "К девяти приехать"
  { pattern: re(`(?:к|со?|от|до|после)\\s+(дву[мх]|тр[её][мх]|четыр[её][мх]|(?:пят|шест|сем|восьм|девят|десят|одиннадцат|двенадцат)и)(?:\\s+часам)?(?:\\s+(${HALF}))?`), apply: (m, s) =>
    (/час/i.test(m[0]) || m[2] !== undefined || AFTER_HOUR.test(m.input.slice(m.index + m[0].length)) ? setTime(s, /^дву/i.test(m[1] ?? "") ? 2 : toNumber(m[1]), 0, m[2]) : false) },
  { pattern: re(`во?\\s+((?:двадцать|двадцять)\\s+(?:один|два|дві|три))(?:\\s+(${MINUTES}))?`), apply: (m, s) => setTime(s, toNumber(m[1]), toMinutes(m[2])) },
  // Russian "в шесть" and "в 7" may also count things ("в три магазина"), so an hour, a part of the day, a verb or the end has to follow.
  { pattern: re(`(?:во?|к)\\s+(${CARDINALS}|\\d{1,2})(?:(?:\\s+час(?:ов|ів|а|ам)?)?\\s+(${MINUTES})(?:\\s+минут)?(?:\\s+(${HALF}))?|\\s+час(?:ов|ів|а|ам)?(?:\\s+(${HALF}))?|\\s+(${HALF})|(?=\\s*(?:$|[,.;!?])|\\s+${INFINITIVE}))`), apply: (m, s) =>
    setTime(s, toNumber(m[1]), toMinutes(m[2]), m[3] ?? m[4] ?? m[5]) },
  { pattern: re(`на\\s+(${CARDINALS}|\\d{1,2})\\s+(${HALF})`), apply: (m, s) => setTime(s, toNumber(m[1]), 0, m[2]) },
  // Right after a day ("в среду в пять собрание") the number is an hour; the day is spaces by now.
  { pattern: new RegExp(`(?<=\\s{3,}(?:,\\s*)?)[ву]\\s+(${CARDINALS}|\\d{1,2})(?![${W}])(?!\\s+(?:раз|рок|год|дн|місц|мест|магаз|[зс]\\s+половин))`, "i"), apply: (m, s) => setTime(s, toNumber(m[1]), 0) },
  // "На завтра на 16 подзвонити", "tomorrow for 4 to call", "завтра до 12 здати звіт". Before a thing it may be an hour or an amount.
  { pattern: new RegExp(`(?<=\\s{3,})(?:на|for|до|після|после|by|з|с|from)\\s+(\\d{1,2})(?![${W}:/-]|[.]\\d)`, "i"), apply: (m, s) => {
    const next = m.input.slice(m.index + m[0].length);
    if (isAmount(next) || !setTime(s, Number(m[1]), 0)) return false;
    s.isGuess = !/^\s*(?:$|[,.;!?]|to\s|\s{3,})/i.test(next) && !AFTER_HOUR.test(next);
  } },
  { pattern: re("в\\s+час\\s+(дня|ночи)"), apply: (m, s) => setTime(s, 1, 0, m[1]) },
  ...PART_WORDS.map(([body, part]): Rule => ({
    pattern: re(body),
    apply: (_, state) => {
      if (state.part !== null) return false;
      state.part = part;
    },
  })),
  // "At nine buy a cake for the evening": beside an hour these words are about the cake.
  { pattern: re("на\\s+(?:вечір|вечер)"), apply: (_, s) => {
    if (s.part !== null || s.hour !== null || s.moment !== null || s.isHourNamed) return false;
    s.part = "evening";
  } },
];

const resolveHour = (state: State): number => {
  const hour = state.hour ?? 0;
  if (state.exactHour || hour > 12) return hour;
  if (state.part === "morning") return hour === 12 ? 0 : hour;
  if (state.part === "night") return hour >= 6 && hour < 12 ? hour + 12 : hour === 12 ? 0 : hour;
  if (state.part !== null) return hour < 12 ? hour + 12 : hour;
  // Nobody plans a dentist at 3 in the night: a bare 1..6 means the afternoon.
  return hour >= 1 && hour <= 6 ? hour + 12 : hour;
};

/** "Tonight" said at nine: the evening still lasts, so it is a plan. Its hour is ours: the next whole one that is half an hour away, or none when the day has no such hour. */
const restOfPart = ({ now, part, hour, repeat, day, weekday, saidToday }: State): { dueAt: Date; allDay: boolean } | null => {
  if (part === null || hour !== null || repeat !== null || now.getHours() >= PART_END[part] || now.getHours() < PART_HOUR[part]) return null;
  // "Remind me in the morning" said at eleven is about tomorrow; "in the evening" said at nine may be about this one.
  if (!saidToday && (day !== null || weekday !== null || part === "morning")) return null;
  const next = new Date(now.getTime() + 30 * 60_000 + 3_599_999);
  next.setMinutes(0, 0, 0);
  if (next.getDate() === now.getDate()) return { dueAt: next, allDay: false };
  return saidToday ? { dueAt: startOfDay(now), allDay: true } : null;
};

const resolve = (state: State): { dueAt: Date | null; allDay: boolean } => {
  if (state.moment !== null) return { dueAt: state.moment, allDay: false };
  const rest = restOfPart(state);
  if (rest !== null) {
    state.isGuess = true;
    return rest;
  }
  const hasTime = state.hour !== null || state.part !== null;
  const hour = state.hour !== null ? resolveHour(state) : state.part !== null ? PART_HOUR[state.part] : 0;
  const at = (day: Date) => {
    const value = new Date(day);
    value.setHours(hour, state.hour !== null ? state.minute : 0, 0, 0);
    return value;
  };
  const passed = (day: Date) => (hasTime ? at(day) <= state.now : false);

  let day = state.day;
  if (day === null && state.weekday !== null) {
    // WHY: nobody calls today by its weekday, so "by Thursday" said on Thursday is the next one. An hour ahead or a repeat still means today.
    day = nextWeekday(state.now, state.weekday, hasTime || state.repeat !== null);
    if (passed(day)) day = addDays(day, 7);
  }
  if (day === null && (hasTime || state.repeat !== null)) {
    day = startOfDay(state.now);
    if (passed(day)) {
      day = addDays(day, 1);
      // "In the evening" said at half past eleven.
      if (state.hour === null && state.repeat === null && state.part !== "morning") state.isGuess = true;
    }
    if (state.repeat === "weekdays") while (day.getDay() === 0 || day.getDay() === 6) day = addDays(day, 1);
  }
  if (day === null) return { dueAt: null, allDay: false };
  return { dueAt: at(day), allDay: !hasTime };
};

/** "In 5 days or even on the 25th": two ways to say one day leave the word between them, and both dates are spaces by now. */
const BETWEEN = /\s{3,}(?:або|чи|или|or)(?:\s+(?:навіть|краще|даже|лучше|even))?\s{3,}/gi;
/** Drops prepositions and commas that were left hanging when the date was cut out. */
const tidy = (text: string): string =>
  text
    .replace(BETWEEN, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, "")
    .replace(/\s+(?:at|on|by|in|о|об|у|в|во|на|до|к)$/i, "")
    .replace(/^(?:at|on|by|о|об)\s+/i, "")
    .trim();

export const parseDate = (input: string, now: Date, language: Foreign | null = foreignOf(input)): ParsedDate => {
  if (language === null) return readDate(input, now);
  const gloss = glossed(input, language);
  const inOwnWords = ({ over, ...read }: ParsedDate): ParsedDate => ({
    ...read, rest: read.matched.length === 0 ? input.trim() : restored(gloss, read.rest), matched: read.matched.map((phrase) => quoted(gloss, phrase)).filter((phrase) => phrase !== ""),
    ...(over === undefined ? {} : { over: inOwnWords(over) }),
  });
  return inOwnWords(readDate(gloss.text, now));
};
const readDate = (input: string, now: Date): ParsedDate => {
  const state = freshState(now);
  // Same length as the input, so match positions stay valid for both.
  let text = input.replace(/[’ʼ`]/g, "'");
  const matched: string[] = [];
  let isUnsure = false;
  for (const rule of RULES) {
    const match = rule.pattern.exec(text);
    if (match === null || match[0].trim() === "") continue;
    const { day, weekday } = state;
    if (rule.apply(match, state) === false) continue;
    // "Every day until 10 January": there is no last day in a plan, so it starts now and the person looks at it.
    if (state.repeat !== null && LAST_DAY.test(match[0]) && (state.day !== day || state.weekday !== weekday)) Object.assign(state, { day, weekday, isGuess: true });
    matched.push(input.slice(match.index, match.index + match[0].length).trim());
    const known = text.slice(0, match.index).replace(ABOUT_DAY, "");
    const before = known.replace(MAYBE_DAY, "");
    isUnsure ||= before !== known;
    const to = match.index + match[0].length;
    text = before + " ".repeat(to - before.length) + text.slice(to);
  }
  if (isUnsure) state.isGuess = true;
  guessEvening(state, text);
  if (state.hour !== null && !isDaySaid(state) && hasHeardDay(text)) state.isGuess = true;
  const { dueAt, allDay } = resolve(state);
  // The words are the person's own, with the apostrophes they had.
  const rest = matched.length === 0 ? input.trim() : tidy(text.replace(/'/g, (_, at: number) => input[at] ?? "'"));
  if (state.isOver && state.day === null && state.weekday === null && state.moment === null && state.repeat === null && !state.saidToday) {
    return { dueAt: null, allDay: false, repeat: null, rest: input.trim(), explicitTime: false, matched: [], isGuess: false };
  }
  // "Today at 9 I met Oleh" said at noon is a story, not a plan.
  if (dueAt !== null && state.saidToday && !allDay && dueAt < now && state.repeat === null) {
    const over: ParsedDate = { dueAt: startOfDay(now), allDay: true, repeat: null, rest, explicitTime: false, matched, isGuess: true };
    return { dueAt: null, allDay: false, repeat: null, rest: input.trim(), explicitTime: false, matched: [], isGuess: false, ...(state.hour === null ? { over } : {}) };
  }
  return { dueAt, allDay, repeat: state.repeat, matched, isGuess: state.isGuess, rest, explicitTime: state.hour !== null || state.moment !== null };
};

/** "Повзавтра", "у вівторок" as the whole name of a plan: the date was read or cut wrong. */
export const isOnlyDate = (name: string, now: Date): boolean => parseDate(name, now).rest === "" || (!/\s/.test(name) && hasHeardDay(name));

/** `hasTime`: a clock time or a part of the day. `hasHour`: a clock time. */
export type DateSpan = { from: number; to: number; hasDay: boolean; hasTime: boolean; hasHour: boolean };
const freshState = (now: Date): State => ({
  now, day: null, moment: null, hour: null, minute: 0, exactHour: false, part: null, repeat: null, saidToday: false, isOver: false, weekday: null, isWeekOnly: false, isDayNamed: false, isHourNamed: false, isBare: false, isGuess: false,
});
/** "Only tomorrow", "already on Friday": the word is about the day, so it goes with it. "Not only tomorrow" stays whole. */
const ABOUT_DAY = new RegExp(`(?<!(?:не|not)\\s+)${L}(?:тільки|лише|вже|уже|аж|только|лишь|only|already|just)\\s+$`, "i");
const MAYBE = "можливо|мабуть|напевно|може\\s+бути|возможно|наверное|наверно|может\\s+быть|maybe|perhaps|probably|possibly";
/** "Maybe tomorrow at 7": nobody is sure of it, so the person is asked. "Може" is also "can", so after a name ("Юля може завтра") it stays. */
const MAYBE_DAY = new RegExp(`(?:${L}(?:${MAYBE})|(?<=(?:^|[,.;:!?\\n]|${L}(?:і|й|та|а|або|чи|и|или)\\s)\\s*)(?:може|может))[\\s,]+$`, "i");
/** "Tomorrow at 7 maybe to the gym": the same doubt, said about the plan. */
export const isMaybe = (name: string): boolean => new RegExp(`^(?:${MAYBE}|може|может)${R}`, "i").test(name);
const JOINT = /^[\s,]*(?:(?:або|чи|или|or)(?:\s+(?:навіть|краще|даже|лучше|even))?\s+)?$/i;

const OR = /^[\s,]*(?:або|чи|или|or)(?![\p{L}])/iu;
/** Every piece of a date on its own: "tomorrow" and "at 9" are two. */
export const dateParts = (input: string, now: Date, language: Foreign | null = foreignOf(input)): DateSpan[] => inPlace(input, language, (text) => partsOf(text, now));
/** One word may hold a day and a part of it ("Montagabend"), and it is one place in the text. */
const inPlace = (input: string, language: Foreign | null, read: (text: string) => DateSpan[]): DateSpan[] => {
  if (language === null) return read(input);
  const gloss = glossed(input, language);
  return read(gloss.text).filter(({ from, to }) => gloss.text.slice(from, to) !== "qxq").map((span) => ({ ...span, ...placeIn(gloss, span.from, span.to) })).reduce<DateSpan[]>((spans, span) => {
    const last = spans[spans.length - 1];
    if (last === undefined || span.from >= last.to) return [...spans, span];
    return [...spans.slice(0, -1), { from: last.from, to: Math.max(last.to, span.to), hasDay: last.hasDay || span.hasDay, hasTime: last.hasTime || span.hasTime, hasHour: last.hasHour || span.hasHour }];
  }, []);
};
const partsOf = (input: string, now: Date): DateSpan[] => {
  let text = input.replace(/[’ʼ`]/g, "'");
  const found: DateSpan[] = [];
  for (const { pattern, apply } of RULES) {
    for (const match of [...text.matchAll(new RegExp(pattern.source, "gi"))]) {
      const state = { ...freshState(now), isDayNamed: found.some(({ hasDay }) => hasDay), isHourNamed: found.some(({ hasHour }) => hasHour) };
      if (match[0].trim() === "" || apply(match, state) === false) continue;
      const from = match.index + match[0].length - match[0].trimStart().length;
      const to = match.index + match[0].trimEnd().length;
      found.push({ from, to, hasDay: [state.day, state.moment, state.weekday, state.repeat].some((part) => part !== null), hasTime: [state.moment, state.hour, state.part].some((part) => part !== null), hasHour: state.moment !== null || state.hour !== null });
      text = text.slice(0, from) + " ".repeat(to - from) + text.slice(to);
    }
  }
  return found.sort((a, b) => a.from - b.from);
};

/** Every date phrase of a text, however many days it names. Neighbours ("tomorrow" + "at 9") are one phrase. */
export const dateSpans = (input: string, now: Date, language: Foreign | null = foreignOf(input)): DateSpan[] => inPlace(input, language, (text) => spansOf(text, now));
const spansOf = (input: string, now: Date): DateSpan[] =>
  partsOf(input, now).reduce<DateSpan[]>((spans, span) => {
    const last = spans[spans.length - 1];
    if (last === undefined || !JOINT.test(input.slice(last.to, span.from))) return [...spans, span];
    return [...spans.slice(0, -1), { from: last.from, to: span.to, hasDay: last.hasDay || span.hasDay, hasTime: last.hasTime || span.hasTime, hasHour: last.hasHour || span.hasHour }];
  }, []);

const UNSURE_HOUR = new RegExp(`(?<![${W}])(?:(?:во?|у)\\s+(?:${CARDINALS}|\\d{1,2})|at\\s+(?:${EN_HOURS}|\\d{1,2}))(?![${W}])`, "gi");
const ORDER_HOUR = new RegExp(`(?<![${W}])((?:нагадування|нагадувалку|напоминание|нагадай(?:те)?(?:\\s+мені)?|напомни(?:те)?(?:\\s+мне)?|reminder|remind\\s+me))\\s+(?:на|for)\\s+` +
  `(\\d{1,2}|(?:${ORDINAL})(?:у|ю)|(?:${CARDINALS})|${EN_HOURS})(?![${W}:/-]|[.]\\d)`, "giu");
/** "Створи нагадування на 16", "set a reminder for 4 to…": after an order to remind this is the hour of the reminder. */
export const spellOrders = (spoken: string): string => spoken.replace(ORDER_HOUR, (words, order: string, hour: string, at: number) => {
  const value = toNumber(hour);
  const next = spoken.slice(at + words.length);
  return value > 24 || (isAmount(next) && !new RegExp(`^\\s+(?:${HALF})(?![${W}])`, "i").test(next)) ? words : /[a-z]$/i.test(order) ? `${order} at ${value}` : `${order} о ${value}`;
});
/** "О дев'ятій стендап, в одинадцять кол": beside a clear hour a bare "в одинадцять" is an hour too, and says so from here on. */
export const spellHours = (spoken: string, now: Date): string => {
  // "Зранку раненько о шостій тридцять": the word between the two is about the same hour.
  const input = spellOrders(spoken).replace(new RegExp(`(?<![${W}])(зранку|вранці|рано|утром|ввечері|вечером)\\s+(?:пораньше|раненько|раніше|рано|пізненько|попозже)(?=\\s+(?:об?|во?|у)\\s)`, "gi"), "$1");
  const parts = dateParts(input, now);
  if (!parts.some(({ hasTime }) => hasTime)) return input;
  return input.replace(UNSURE_HOUR, (words, at: number) => {
    const to = at + words.length;
    const next = input.slice(to);
    const isKnown = parts.some((part) => part.from < to && at < part.to);
    return isKnown || /^at|\s(?:один|одн\S)$/i.test(words) || !/^\s+\p{L}/u.test(next) || isCounted(next) ? words : `${words} часов`;
  });
};

/** Every piece of a date, with the hours the rules are not sure of. */
export const saidParts = (input: string, now: Date, language: Foreign | null = foreignOf(input)): DateSpan[] => {
  const parts = dateParts(input, now, language);
  if (language !== null) return parts;
  // "Завтра о дев'ятій стендап в одинадцять дзвінок": the rules are not sure of the second hour, the model is asked.
  for (const match of input.matchAll(UNSURE_HOUR)) {
    const to = match.index + match[0].length;
    if (!parts.some((part) => part.from < to && match.index < part.to)) parts.push({ from: match.index, to, hasDay: false, hasTime: true, hasHour: true });
  }
  return parts;
};
export const dateWords = (input: string, now: Date, language: Foreign | null = foreignOf(input)): { days: string[]; times: string[] } => {
  const parts = saidParts(input, now, language);
  const words = (kept: DateSpan[]): string[] => [...new Set(kept.map(({ from, to }) => input.slice(from, to).toLowerCase()))];
  return { days: words(parts.filter(({ hasDay }) => hasDay)), times: words(parts.filter(({ hasDay }) => !hasDay)) };
};
/** "Dinner at seven" is in the evening. For words that are read without their sentence. */
export const withEvening = (phrase: string, sentence: string, language: Foreign | null = foreignOf(sentence)): string => {
  const bare = (language === null ? sentence : glossed(sentence, language).text).replace(/[’ʼ`]/g, "'");
  return DINING.test(bare) ? `dine ${phrase}` : EVENING_PLAN.test(withoutDates(bare)) ? `dinner ${phrase}` : phrase;
};
const withoutDates = (text: string): string => partsOf(text, new Date()).reduce((rest, { from, to }) => rest.slice(0, from) + " ".repeat(to - from) + rest.slice(to), text);
/** "At seven" is 7:00 for one reader and 19:00 for another, and "on Thursday" is this week or the next: one key for all readings of the same words. */
export const readingOf = (at: number, allDay: boolean): string => {
  const date = new Date(at);
  return allDay ? `day ${date.getDay()}` : `${date.getHours() % 12}:${date.getMinutes()}`;
};
/** `moments`: every one the words can mean, a date outside it was never said. `readings`: one for each place in the text that names a day or an hour. `either`: "in five days or even on the 25th", one date said in two ways. */
export type SaidDates = { moments: Set<number>; readings: string[]; either: [number, number][]; /** Each sentence with what it names: a day that is said for one plan is not said for its neighbour. */ sentences: { text: string; readings: string[] }[]; /** One of the four that are read through English, when the text is in it. */ language?: Foreign | undefined };
const saidReadings = (input: string, now: Date, language: Foreign | null): string[] =>
  saidParts(input, now, language).flatMap(({ from, to }) => {
    const { dueAt, allDay } = parseDate(input.slice(from, to), now, language);
    return dueAt === null ? [] : [readingOf(dueAt.getTime(), allDay)];
  });
export const saidDates = (input: string, now: Date, language: Foreign | null = foreignOf(input)): SaidDates => ({
  ...(language === null ? {} : { language }),
  moments: saidMoments(input, now, language),
  readings: saidReadings(input, now, language),
  sentences: input.split(/(?<=[.!?])\s+|\n+/).filter((text) => text.trim() !== "").map((text) => ({ text, readings: saidReadings(text, now, language) })),
  either: dateParts(input, now, language).flatMap((part, index, parts): [number, number][] => {
    const next = parts[index + 1];
    const between = next === undefined ? "" : input.slice(part.to, next.from);
    if (next === undefined || !OR.test(language === null ? between : glossed(between, language).text)) return [];
    const [first, second] = [part, next].map(({ from, to }) => parseDate(input.slice(from, to), now, language).dueAt?.getTime());
    return first === undefined || second === undefined ? [] : [[first, second]];
  }),
});
/** A day, a time, a day with a time. */
const saidMoments = (input: string, now: Date, language: Foreign | null): Set<number> => {
  const { days, times } = dateWords(input, now, language);
  const said = [...days, ...times, ...days.flatMap((day) => times.map((time) => `${day} ${time}`))];
  // Whose evening it is, is not known here: both readings were said.
  const evening = /вечер|вечеря|вечір|ужин|dinner|supper|dine|evening|party/i.test(language === null ? input : glossed(input, language).text) ? said.map((phrase) => `dinner ${phrase}`) : [];
  return new Set([...said, ...evening].flatMap((phrase) => parseDate(phrase, now, language).dueAt?.getTime() ?? []));
};

/** Says nothing about the topic: every note here is a note, and most have plans. */
const EMPTY_TAGS = new Set(["note", "notes", "plan", "plans", "reminder", "reminders", "нотатка", "нотатки", "план", "плани", "нагадування", "заметка", "заметки", "планы", "напоминание", "напоминания",
  "nota", "appunti", "piano", "piani", "promemoria", "notas", "planes", "recordatorio", "recordatorios", "rappel", "rappels", "notiz", "notizen", "pläne", "erinnerung", "erinnerungen"]);
/** A tag a model made up is kept only when it names a topic: "#tomorrow" is wrong the day after. */
export const isTopic = (tag: string, now: Date): boolean => {
  if (tag === "" || EMPTY_TAGS.has(tag)) return false;
  const { dueAt, repeat } = parseDate(tag, now);
  return dueAt === null && repeat === null;
};

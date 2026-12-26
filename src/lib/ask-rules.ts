import type { Wish } from "./ask-all";
import { readForeign } from "./ask-rules-foreign";
import type { Foreign } from "./languages/words";
import { addDays, addMonths, startOfDay } from "./dates";
import { ANY_MONTH, ANY_WEEKDAY, parseDate } from "./parse-date";

/**
 * Reads a request about all notes by its verb, "folder", "tag", "about" and the days, in the words of the person.
 * WHY beside a model: the ones on the phone understood what to do, but lost the topic or the name of the folder in one request of six, and turned "завдаток" into "task" (qa/ASK-EVAL.md).
 * What is not read here stays undefined, and the answer of the model fills it.
 */
export type Read = Partial<Pick<Wish, "do" | "about" | "plans" | "from" | "name" | "old" | "to" | "state">>;
/** What the person says about the notes besides the topic. The code checks it, not the model. */
export type State = { noFolder?: true; inFolder?: string; noTag?: true; hasPlan?: true; /** Written before, written since. */ before?: number; after?: number };

const L = "\\p{L}\\p{N}'";
const rx = (source: string): RegExp => new RegExp(source, "iu");
const rxg = (source: string): RegExp => new RegExp(source, "giu");
const word = (source: string): string => `(?<![${L}])(?:${source})(?![${L}])`;
const FOLDER = "папк(?:а|у|и|ою|і)|папці|папочк[ауи]|folder";
const TAG = "тег(?:ом|и|а)?|мітк(?:а|у|ою)|метк(?:а|у|ой)|tag";
const ABOUT = "про|об?|обо|about|on|regarding|стосу[єю]ться|каса[её]тся|щодо|насч[её]т";
const VERBS: [Wish["do"], RegExp][] = [
  ["remind", rx(word("нагадай(?:те)?|напомни(?:те)?|remind(?:\\s+me)?"))],
  ["trash", rx(word("видал(?:и|іть)|удали(?:те)?|викинь(?:те)?|выброс(?:и|ьте)|выкинь(?:те)?|delete|trash|remove|throw\\s+away|erase|(?:в|у|до|into|to)\\s+(?:the\\s+)?(?:кошик|корзину|trash|bin)"))],
  ["find", rx(`^(?:(?:а|and)\\s+)?${word("знайди|найди|покажи|show|find|where|what|when|do\\s+i|did\\s+i|is\\s+there|anything|де|где|кто|хто|who|which|how|куди|куда|як|как|що|что|який|яка|яке|які|какой|какая|какие|коли|когда|чи|є|есть|what's|where's|who's|when's|(?:(?:в|у|на|з|із|до|для|с|из|к|про|о)\\s+)?(?:яких|яким|якому|якій|якого|якої|каких|каком|какому|каким|какого|кому|кого|чого|чему|чём)|скільки|сколько|search")}`)],
];
const PUT = rx(word("збер(?:и|іть)|собер(?:и|ите)|поклад(?:и|іть)|полож(?:и|ите)|перенес(?:и|іть|ите)|закинь(?:те)?|склад(?:и|іть)|слож(?:и|ите)|розклад(?:и|іть)|разлож(?:и|ите)|створ(?:и|іть)|созда(?:й|йте)|зроб(?:и|іть)|сдела(?:й|йте)|put|move|make|create|collect|gather|хочу|want"));
const MOVE = rx(word("перенес(?:и|іть|ите)|перекинь(?:те)?|пересунь(?:те)?|сдвинь(?:те)?|зсунь(?:те)?|передвинь(?:те)?|відклад(?:и|іть)|отложи(?:те)?|move|push|postpone|shift"));
const OVERDUE = "простроч[\\p{L}]*|просроч[\\p{L}]*|overdue";
/** A question in the words of Ukrainian, Russian or English, whatever language the names in it are from: "Find red hat". */
export const asksToFind = (text: string): boolean => VERBS.some(([does, verb]) => does === "find" && verb.test(text.trim()));
/** Words that ask for something and say nothing about the topic. */
const EMPTY = rx(`^(?:${[
  "я|все|всё|усе|всі|усі|всіх|усіх|всех|всего|весь|старе|старое|старі|старые|old|зайве|лишнее|непотрібне|ненужное|everything|anything|something|all|any|щось|що-небудь|что-нибудь|что-то|the|a|an|my|мої|моя|мои|моє|мені|мне|me|i|us", "нотат(?:ки|ку|ок|ка|ках)|замет(?:ки|ку|ок|ка)|записи?|notes?|things?|справи|дела|reminders?|нагадування|напоминания|plans?",
  "яких|яким|якому|якій|якого|якої|каких|каком|какому|каким|какого|кому|кого|чого|я|меня|лежит|лежить|лежат|лежать|знаходиться|находится|стоїть|стоит|зберігається|хранится|окремо|отдельно|separately|разом|вместе|together|прям[оа]|просто|just|ну|now|зараз|сейчас|also|теж|також|тоже", "туди|туда|there|it|them|і|й|та|и|and|для|for|з|із|с|со|with|from|as|to|в|у|на|до|in|into|of|про|о|об|about|on|що|что|which|that|ту|цю|ones|please|будь|ласка|пожалуйста", "назавжди|навсегда|forever|без|without",
  "окрем[уаі]|отдельн[уа]ю?|separate|own|its|нов[уаі]|новую|new|called|named|мене|в|є|есть|було|было|там|there|писав|писала|писал|записав|записав|записаний|записано|записал|записала|write|wrote|written|have|has|did|do|is|was|were|be",
  "say|says|said|told|tell|казав|казала|сказав|сказала|сказал|говорив|говорил", "по|постав|поставь|познач|пометь|отметь|додай|добавь|add|mark|label", "теб[еі]|you|цього|этого|це|это",
].join("|")})$`);

const WHICH = "(?:(?:які|котрі|що|которые|что|that|which|де|где|where)\\s+)?(?:(?:ще|досі|поки|ещё|еще|пока|до\\s+сих\\s+пор|still|є|есть|have|has|are|is|don't|haven't|do)\\s+)*";
const LATER = "(?:\\s+(?:yet|ще|ещё|еще|досі|пока))?";
const NOT_IN = "(?:не|not(?:\\s+yet)?|aren't|isn't)(?:\\s+(?:ще|ещё|еще|yet|лежать|лежат|лежить|лежит|розкладені|розкладено|разложены|покладені|sorted|filed|put|been))*\\s+(?:in(?:to)?|у|в|по)\\s+(?:(?:жодн\\p{L}+|як\\p{L}+|ни\\s+в?\\s*как\\p{L}+|как\\p{L}+|any|a|the)\\s+)*(?:папк\\p{L}*|папці|папок|folders?)";
const NUMBERS: [RegExp, number][] = [[/^(?:дв|two)/i, 2], [/^(?:тр|three)/i, 3], [/^(?:чотир|четыр|four)/i, 4], [/^(?:п'?[яі]т|пят|five)/i, 5], [/^(?:ш[іе]ст|шест|six)/i, 6]];
const PERIOD = "((?:\\d+|дв\\p{L}+|тр\\p{L}+|чотир\\p{L}+|четыр\\p{L}+|п'ят\\p{L}*|пят\\p{L}*|шест\\p{L}*|шість|шести|two|three|four|five|six|a|one|од\\p{L}+|пів|пол|half\\s+a)\\s*)?(тиж\\p{L}+|недел\\p{L}+|weeks?|місяц\\p{L}+|месяц\\p{L}*|months?|рок\\p{L}+|рік|год\\p{L}*|лет|years?|дн\\p{L}+|день|дней|days?|полгода|півроку)";
const agoOf = (count: string, unit: string, now: Date): number => {
  const many = /^\d/.test(count) ? Number.parseInt(count, 10) : NUMBERS.find(([word]) => word.test(count))?.[1] ?? 1;
  if (/^(?:тиж|недел|week)/i.test(unit)) return addDays(now, -7 * many).getTime();
  if (/^(?:дн|день|day)/i.test(unit)) return addDays(now, -many).getTime();
  const isHalf = /^(?:пів|пол|half)/i.test(count) || /^(?:полгода|півроку)/i.test(unit);
  return addMonths(now, isHalf ? -6 : /^(?:рок|рік|год|лет|year)/i.test(unit) ? -12 * many : -many).getTime();
};
const WROTE = "(?:(?:я\\s+)?(?:напис\\p{L}+|запис\\p{L}+|створен\\p{L}+|додан\\p{L}+|созданн\\p{L}+|written|created|made|added|i\\s+wrote)\\s+)?";
const mondayOf = (now: Date): Date => addDays(startOfDay(now), -((now.getDay() + 6) % 7));
/** "Until the pipes burst", "because they are finished". */
const REASON = ",?\\s+(?:поки|доки|пока|бо|тому\\s+що|потому\\s+что|так\\s+как|оскільки|because|before\\s+(?:the|it|i|we|they)|since\\s+(?:i|we|it|they)|so\\s+that|щоб|чтобы?\\s+(?:не|я|мы|было))\\s+.*$";
const NAMING = "перейменуй(?:те)?|переименуй(?:те)?|назви|назвіть|назови(?:те)?|rename|call";
/** The conditions on the notes, and the request without them. A folder named after "in" is one only when nothing is put there. */
const readState = (text: string, now: Date, isPut: boolean): { rest: string; state: State } => {
  const state: State = {};
  let rest = text;
  const cut = (source: string, set: (match: RegExpExecArray) => void): void => {
    const match = rx(`(?<![${L}])(?:${source})(?![${L}])`).exec(rest);
    if (match === null) return;
    set(match);
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`.replace(/\s+/g, " ").trim();
  };
  // What is not done is what still has a reminder.
  cut("(?:(?:і|й|та|и|and|але|но|but)\\s+)?(?:(?:що|что|which|that|які|которые|я|i|we|так|і|и|й|ще|ещё|еще|досі|still)\\s+)*(?:не|haven't|not|didn't)\\s+(?:(?:ще|ещё|yet)\\s+)?(?:зроб\\p{L}+|сдел\\p{L}+|викон\\p{L}+|выполн\\p{L}+|done|do)(?:\\s+yet)?", () => { state.hasPlan = true; });
  cut(`${WHICH}(?:${NOT_IN}|(?:без|нема(?:є)?|нет|without|no|not\\s+have|with\\s+no)\\s+(?:жодн\\p{L}+\\s+|a\\s+|any\\s+)?(?:папк\\p{L}*|папок|folders?)|нерозкладен\\p{L}+|неразложенн\\p{L}+|unfiled)${LATER}`, () => { state.noFolder = true; });
  cut(`${WHICH}(?:(?:без|не\\s+мають|нема(?:є)?|нет|without|no|not\\s+have|with\\s+no)\\s+(?:жодн\\p{L}+\\s+|a\\s+|any\\s+)?(?:тег\\p{L}*|міт\\p{L}+|мет[ок]\\p{L}+|tags?)|untagged)${LATER}`, () => { state.noTag = true; });
  cut(`${WHICH}(?:(?:з|із|с|with)\\s+(?:a\\s+|an\\s+)?|стоїть\\s+|стоит\\s+|є\\s+|есть\\s+)(?:нагадуванн\\p{L}+|напоминани\\p{L}+|reminders?)`, () => { state.hasPlan = true; });
  cut(`${WHICH}(?:старш\\p{L}+|старіш\\p{L}+|older|earlier)\\s+(?:(?:за|ніж|чем|than)\\s+)?${PERIOD}`, ([, count = "", unit = ""]) => { state.before = agoOf(count, unit, now); });
  cut(`${WHICH}${WROTE}(?:(?:понад|більше|більш\\s+(?:ніж|як)|більше\\s+ніж|более|больше|over|more\\s+than)\\s+)${PERIOD}\\s+(?:тому|назад|ago|old)`, ([, count = "", unit = ""]) => { state.before = agoOf(count, unit, now); });
  cut(`${WHICH}${WROTE}(?:(?:за|from|in|during|within|of)\\s+(?:the\\s+)?)(?:останн\\p{L}+|последн\\p{L}+|last|past)\\s+${PERIOD}`, ([, count = "", unit = ""]) => { state.after = agoOf(count, unit, now); });
  cut(`${WHICH}(?:я\\s+)?(?:(?:напис\\p{L}+|запис\\p{L}+|written|wrote|created)\\s+)?(?:вчора|учора|вчера|yesterday)(?:\\s+(?:напис\\p{L}+|запис\\p{L}+))?|(?:вчорашн|вчерашн)\\p{L}+`, () => { state.after = addDays(startOfDay(now), -1).getTime(); state.before = startOfDay(now).getTime(); });
  cut(`(?:напис\\p{L}+|запис\\p{L}+|written|wrote|created)\\s+(?:сьогодні|сегодня|today)|(?:сьогодні|сегодня)\\s+(?:напис\\p{L}+|запис\\p{L}+)`, () => { state.after = startOfDay(now).getTime(); });
  cut(`(?:напис\\p{L}+|запис\\p{L}+|written|wrote|created)\\s+(?:цього\\s+тижня|на\\s+этой\\s+неделе|this\\s+week)`, () => { state.after = mondayOf(now).getTime(); });
  cut(`${WHICH}(?:лежать\\s+|лежат\\s+)?(?:(?:з|із|зі|из|from|out\\s+of)\\s+(?:the\\s+|my\\s+)?(?:папк\\p{L}+|folder)${isPut ? "" : "|(?:в|у|in|inside)\\s+(?:the\\s+|my\\s+)?(?:папці|папке|folder)"})\\s+${NAME}`, ([, name = ""]) => { state.inFolder = quoted(name); });
  cut(`${isPut ? "from" : "(?:from|in)"}\\s+(?:the\\s+|my\\s+)?${NAME}\\s+folder`, ([, name = ""]) => { state.inFolder = quoted(name); });
  return { rest, state };
};
/** Words that change which notes are meant, or how many. In a topic too: "all about the garden except the greenhouse". */
const LIMITS = rx(word("не|ні|нет|без|крім|окрім|кроме|лише|тільки|только|лишь|not|except|but|only|without|unless|\\p{L}+n't|старі|старі?ш\\p{L}+|старые|старше|нові|новіш\\p{L}+|новые|новее|old|older|newer|recent|останн\\p{L}+|последн\\p{L}+|last|latest|first|перш[іау]|первы[ех]"));
const HELPERS = rx(`^(?:${["того|тій|тієї|тих|тим|тому|тою|цей|цю|цих|цій|цим|цими|цієї|тех|тем|той|том|этим|этих|этой|этом|got|get|gets|getting|(?:по)?клад[иі]\\p{L}*|хай|нехай|пусть|let|let's|should|go|goes|lives?|буде|будет|стане|кудись|куда-то|somewhere|will|would|could|can|можеш|можешь|можна|можно|треба|надо|нужно|need|needs|i'd|i'm|like|ок|окей|ok|okay|hey|так|yes|весь|вся|всю|всею|ціл\\p{L}+|кожн\\p{L}+|кажд\\p{L}+|each|every|both|разом|together|стос\\p{L}+|пов'язан\\p{L}+|связан\\p{L}+|related|kapka|капк[ао]|нов\\p{L}+|назв\\p{L}+|назов\\p{L}+|назван\\p{L}+|під|под|under|up|out|off|away|down|over|одн\\p{L}{1,2}|one|single|своїх|моїх|моих|своих|їх|их|всіма|всему|всьому|тот|той|та|те|ті|ця|ці|эти|этот|эту|these|this|those|its|краще|лучше|instead|вже|уже|already|теги|тегами|tags|tagged|то|неї|нього|них|неё|него|her|him|нибудь|будь|пис\\p{L}+|запис\\p{L}+|напис\\p{L}+|note|notes|перейд\\p{L}+|отут|тут|here"].join("|")})$`);
export const wordsIn = (value: string): string[] => value.toLowerCase().replace(/[’ʼ`]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];
/** Without the ending, which changes with the case: "ремонт", "ремонті", "ремонту". */
export const stemOf = (word: string): string => (word.length <= 4 ? word : word.slice(0, Math.max(4, word.length - 2)));
export const isNear = (a: string, b: string): boolean => a.startsWith(stemOf(b)) || b.startsWith(stemOf(a));
/** Another form of the same word. In a short word only the last letter changes: "Соня", "Соні". */
const isSameWord = (a: string, b: string): boolean => a === b || (a.length > 4 && b.length > 4 && isNear(a, b)) || (Math.min(a.length, b.length) > 3 && Math.abs(a.length - b.length) < 2 && a.slice(0, Math.max(a.length, b.length) - 1) === b.slice(0, Math.max(a.length, b.length) - 1));
/** Words with a meaning that nothing above has taken. */
const unreadOf = (rest: string, { do: does, about = "", name = "", old = "", from = "", to = "", plans }: Read): string[] => {
  const taken = wordsIn(`${about} ${name} ${old} ${from} ${to}`);
  const isTaken = (one: string): boolean => taken.some((word) => isSameWord(word, one));
  const isWord = (one: string): boolean => [EMPTY, HELPERS, rx(`^(?:${FOLDER}|${TAG}|${ABOUT}|${NAMING})$`), ...(from === "" ? [] : [rx(`^(?:завтрашн\\p{L}*|сьогоднішн\\p{L}*|сегодняшн\\p{L}*|\\p{L}+'s|заплан\\p{L}+|план\\p{L}*|planned)$`)]), ...(does === "trash" ? [rx("^(?:прибер\\p{L}+|убер\\p{L}+|кошик\\p{L}*|корзин\\p{L}+|bin|trash|throw|назавжди|навсегда|forever|повз|мимо)$")] : [])].some((known) => known.test(one)) || [PUT, MOVE, ...VERBS.map(([, verb]) => verb)].some((known) => known.test(one)) || (plans === "overdue" && rx(`^(?:${OVERDUE}|зроб\\p{L}+|сдел\\p{L}+|done|did)$`).test(one));
  return (rest.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((one) => !(does === "trash" && /^(?:без|without)$/.test(one)) && (LIMITS.test(one) ? !/^(?:перш|перв|first)/.test(one) || !isTaken(one) : one.length > 1 && !isTaken(one) && !isWord(one)));
};

const quoted = (name: string): string => name.replace(/^["«“]+|["»”.!?,]+$/gu, "").trim();
const strip = (text: string): string => {
  const words = text.split(/\s+/).filter((one) => /[\p{L}\p{N}]/u.test(one));
  while (words[0] !== undefined && (EMPTY.test(words[0].replace(/[,.:?!]+$/, "")) || PUT.test(words[0]) || MOVE.test(words[0]) || VERBS.some(([, verb]) => verb.test(words[0] ?? "")))) words.shift();
  while (words.length > 0 && (EMPTY.test((words.at(-1) ?? "").replace(/[,.:?!]+$/, "")) || PUT.test(words.at(-1) ?? "") || MOVE.test(words.at(-1) ?? ""))) words.pop();
  return words.join(" ").replace(/[\s,.:;?!]+$/, "");
};
/** What the request is about: after "about" when it is said, else what is left without the empty words. */
const topicOf = (text: string): string => {
  const said = rx(`^.*?${word(ABOUT)}\\s+(.+)$`).exec(text)?.[1];
  return strip(said ?? text);
};
/** Up to three words, before the next part of the sentence begins. */
const NAME = `(["«“][^"»”]{1,40}["»”]|(?!${word("все|всё|усе|всі|про|для|for|о|об|і|й|та|и|and|with")})[${L}-]+(?:\\s+(?!${word(`і|й|та|и|and|для|for|з|із|with|на|все|всё|усе|всі|про|о|to|${ABOUT}`)})[${L}-]+){0,2})`;

/** "О сьомій", "об 11": there "о" is a time, not a topic. */
const AN_HOUR = "(?:\\d|(?:перш|друг|трет|четверт|п'ят|шост|сьом|восьм|дев'ят|десят|одинадцят|дванадцят|перв|втор|пят|шест|седьм|девят|одиннадцат|двенадцат)(?:ій|ой|ьей)(?!\\p{L})|пів|половин)";

const WEEK = "(?:цього|наступного)\\s+тижня|(?:на\\s+)?(?:цьому|наступному)\\s+тижні|на\\s+(?:этой|следующей)\\s+неделе|(?:на\\s+)?(?:цих\\s+)?вихідних|на\\s+выходных|(?:this|next)\\s+week|(?:this|on\\s+the)\\s+weekend";
/** The days of a week that was named, or null: the end is the first day after it. */
export const weekOf = (phrase: string, now: Date): [from: number, to: number] | null => {
  if (!rx(`^(?:${WEEK})$`).test(phrase.trim())) return null;
  const monday = addDays(mondayOf(now), /наступ|следующ|next/i.test(phrase) ? 7 : 0);
  return /вихідн|выходн|weekend/i.test(phrase) ? [addDays(monday, 5).getTime(), addDays(monday, 7).getTime()] : [monday.getTime(), addDays(monday, 7).getTime()];
};
const readDates = (text: string, now: Date, isAny = false): { rest: string; from: string; to: string; isOverdue: boolean } => {
  const isDate = (phrase: string): boolean => parseDate(phrase, now).dueAt !== null;
  let rest = text;
  let to = "";
  // The last "to ..." that is a day goes to the end of the request.
  for (const match of [...text.matchAll(new RegExp(`(?<![${L}])(?:на|до|to|till|until|for)\\s+`, "giu"))].reverse()) {
    const phrase = text.slice(match.index);
    const days = phrase.slice(match[0].length);
    if (!isDate(phrase) && !isDate(days)) continue;
    to = isDate(phrase) ? phrase : days;
    rest = text.slice(0, match.index);
    break;
  }
  let from = "";
  if (isAny) {
    const week = rx(word(WEEK)).exec(rest);
    if (week !== null) { from = week[0]; rest = rest.replace(week[0], " "); }
    else {
      const day = rx(`(?<![${L}])(?:(?:на|у|в|во|on|for)\\s+)?((?:(?:наступн|следующ|ближайш|найближч|next|this|ц|эт)\\p{L}*\\s+)?(?:${ANY_WEEKDAY}|сьогодні|сегодня|завтра|післязавтра|послезавтра|today|tonight|tomorrow)|\\d{1,2}(?:-?(?:го|те|е|th|st|nd|rd))?\\s+(?:of\\s+)?(?:${ANY_MONTH})|(?:${ANY_MONTH})\\s+\\d{1,2})(?![${L}])`).exec(rest);
      if (day?.[1] !== undefined && isDate(day[1])) { from = day[1]; rest = `${rest.slice(0, day.index)} ${rest.slice(day.index + day[0].length)}`; }
    }
  }
  const cut = (pattern: RegExp, day: (match: RegExpExecArray) => string): void => {
    const match = from === "" ? pattern.exec(rest) : null;
    if (match === null || !isDate(day(match))) return;
    from = day(match);
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`;
  };
  cut(rx(word("сьогоднішн[\\p{L}]*|сегодняшн[\\p{L}]*|today'?s?")), () => "today");
  cut(rx(word("завтрашн[\\p{L}]*|tomorrow'?s")), () => "tomorrow");
  cut(rx(`${word("(monday|tuesday|wednesday|thursday|friday|saturday|sunday)'s")}`), (match) => match[1] ?? "");
  cut(rx(`(?<![${L}])(?:із|зі|з|со|с|from)\\s+([${L}]+)`), (match) => match[1] ?? "");
  cut(rx(`(?<![${L}])(?:що|что|that\\s+is|that's)\\s+(?:на|for|on)\\s+([${L}]+)`), (match) => match[1] ?? "");
  const isOverdue = rx(word(OVERDUE)).test(rest);
  return { rest: rest.replace(rx(word(OVERDUE)), " ").replace(rx(word("те|то|those")), " "), from, to, isOverdue };
};

export const readRequest = (request: string, now: Date, language: Foreign | null = null): Read => {
  if (language !== null) return readForeign(request, now, language);
  const text = request.replace(/[’ʼ`]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const isPut = PUT.test(text) || rx(word("хай|нехай|пусть|should|belongs?")).test(text);
  const { rest, state } = readState(text, now, isPut && !VERBS.some(([, verb]) => verb.test(text)));
  const read = readRest(rest, now);
  return { ...read, state };
};
/** Words of the request with a meaning that neither the rules nor the model has taken: `read` is all that was understood. Empty when everything was. */
export const unreadIn = (request: string, now: Date, read: Read): string[] => {
  const text = request.replace(/[’ʼ`]/g, "'").replace(/\s+/g, " ").trim();
  const { rest } = readState(text, now, read.do === "folder");
  // "I quit swimming. Delete everything about it": a sentence without the request is only a reason.
  const parts = rest.split(/[.!?;]\s+|\s[—–-]\s/);
  const isAsking = (part: string): boolean => [PUT, MOVE, ...VERBS.map(([, verb]) => verb), rx(word(`${FOLDER}|${TAG}|${NAMING}`))].some((known) => known.test(part));
  const asking = parts.filter(isAsking);
  return unreadOf((asking.length === 0 ? parts : asking).join(" ").replace(rx(REASON), " "), read);
};
const readRest = (whole: string, now: Date): Read => {
  const text = whole.replace(rx(REASON), "");
  const [, folderOld = "", folderNew = ""] = rx(`^(?:the\\s+)?(?:${FOLDER})\\s+(.+?)\\s+(?:${NAMING})\\s+(?:(?:краще|лучше|тепер|теперь|now|на|в|як|как|to|as)\\s+)*(.+)$`).exec(text) ?? [];
  if (folderNew !== "") return { do: "rename_folder", old: quoted(folderOld), name: quoted(folderNew) };
  const renamed = rx(`^(?:перейменуй(?:те)?|переименуй(?:те)?|rename)\\s+(?:the\\s+|my\\s+)?(${FOLDER}|нотатку|заметку|note)\\s+(.+?)\\s+(?:на|в|у|to|as)\\s+(.+)$`).exec(text);
  if (renamed !== null) {
    const [, what = "", old = "", name = ""] = renamed;
    return rx(`^(?:${FOLDER})$`).test(what) ? { do: "rename_folder", old: quoted(old), name: quoted(name) } : { do: "rename_note", about: topicOf(old), name: quoted(name) };
  }
  const [, noted = "", named = ""] = rx("^rename\\s+(?:the\\s+|my\\s+)?(.+?)\\s+note\\s+(?:to|as)\\s+(.+)$").exec(text) ?? [];
  if (noted !== "") return { do: "rename_note", about: topicOf(noted), name: quoted(named) };
  const verb = VERBS.find(([, pattern]) => pattern.test(text))?.[0];
  if (verb === "remind") {
    const [, when = "", topic = ""] = rx(`^\\S+(?:\\s+me)?\\s*(.*?)\\s*(?<![${L}])(?:про(?:\\s+те,?\\s+(?:що|щоб))?|about|обо|об?(?!\\s+${AN_HOUR})|что(?:бы)?|щоб?|that)\\s+(.+)$`).exec(text) ?? [];
    if (topic === "") return { do: "remind" };
    if (when !== "") return { do: "remind", about: strip(topic), to: when };
    return { do: "remind" };
  }
  if (verb === "trash") {
    const about = topicOf(text.replace(rx(word("прибер(?:и|іть)|убер(?:и|ите)|перенес(?:и|іть|ите)|put|move")), " ").replace(rx(word("(?:без|повз|мимо|в|у|до|into|to|without)\\s+(?:the\\s+)?(?:кошика?|корзин[уы]|trash|bin)")), " ").replace(rx(word("назавжди|навсегда|forever")), " "));
    return { do: "trash", about };
  }
  if (verb === "find") {
    // "What is on Thursday", "show what is overdue": chosen by the day, when nothing else is said.
    const { rest, from, to, isOverdue } = readDates(text, now, true);
    const day = from === "" ? to : from;
    if (isOverdue || day !== "") return { do: "find", about: topicOf(rest.replace(rx(word("заплан\\p{L}+|planned|план\\p{L}*|happening|має|мають|должн\\p{L}+")), " ")), plans: isOverdue ? "overdue" : "day", from: day };
    return { do: "find", about: topicOf(text) };
  }

  const tag = rx(`${word(TAG)}\\s+${NAME}`).exec(text);
  const isEnglishTag = /^(?:please\s+)?tag\s/i.test(text);
  if (isEnglishTag) {
    const [, topic = "", name = ""] = rx(`^(?:please\\s+)?tag\\s+(.+?)\\s+(?:with|as)\\s+(?:the\\s+tag\\s+)?${NAME}$`).exec(text) ?? [];
    return name === "" ? { do: "tag", about: topicOf(text.replace(/^(?:please\s+)?tag\s/i, "")) } : { do: "tag", about: topicOf(topic), name: quoted(name) };
  }
  if (tag !== null) {
    // "Тег подарунки до ідей", "тег срочно на просроченное": one word, unless it is in quotes.
    const said = tag[1] ?? "";
    const name = /^["«“]/.test(said) ? said : said.split(" ")[0] ?? "";
    const at = tag.index + tag[0].length - said.length + name.length;
    const { rest, isOverdue } = readDates(`${text.slice(0, tag.index)} ${text.slice(at)}`, now);
    return { do: "tag", name: quoted(name), about: topicOf(rest), plans: isOverdue ? "overdue" : "none" };
  }
  if (rx(`^${word("познач(?:те)?|пометь(?:те)?|отметь(?:те)?|додай(?:те)?|добавь(?:те)?|постав(?:те)?|поставь(?:те)?|add|mark|put")}.*${word(TAG)}$`).test(text)) return { do: "tag", about: topicOf(text.replace(rx(word(TAG)), " ")) };
  const folder = rx(`(?:${word("в|у|до|to|into|in")}\\s+)?(?:${word("окрему|отдельную|нову|новую|a|the|new|its|own|separate")}\\s+)*${word(FOLDER)}(?:\\s+(?:called|named|з\\s+назвою|с\\s+названием))?(?:\\s+${NAME})?`).exec(text);
  if (folder !== null && (PUT.test(text) || MOVE.test(text) || rx(word("хай|нехай|пусть|should|belongs?|goes?|(?:в|у|до)\\s+(?:папку|папки)")).test(text))) {
    const name = quoted(folder[1] ?? "");
    const rest = `${text.slice(0, folder.index)} ${text.slice(folder.index + folder[0].length)}`.replace(rx(word("(?:та|і|й|и|and)?\\s*(?:поклади|склади|збери|положи|сложи|собери|put)?\\s*(?:туди|туда|there)")), " ");
    const about = topicOf(rest.replace(rxg(`${PUT.source}|${MOVE.source}|${word("хай|нехай|пусть|should|belongs?|goes?|лежить|лежат|лежать|лежит|буде|будет|окремо|отдельно")}`), " "));
    // "Create a folder Sonia and put everything about her there".
    const isPronoun = rx("^(?:не[їе]|неё|нього|него|них|her|him|them)$").test(about);
    return { do: "folder", about: isPronoun ? name : about, ...(name === "" ? {} : { name }) };
  }
  if (MOVE.test(text) || rx(`^(?:(?:все|всё|усе|everything|all)\\s+)?${word(OVERDUE)}`).test(text)) {
    const { rest, from, to, isOverdue } = readDates(text, now);
    // Without a day it is asked for, see `answered`.
    if (to !== "" || isOverdue) return { do: "move_plans", to, from, about: strip(rest), plans: isOverdue ? "overdue" : from === "" ? "none" : "day" };
  }
  // "Put my book notes into Reading": the name of a folder without the word "folder".
  const into = PUT.test(text) ? rx(`^(.+)\\s+(?:в|у|до|into|to)\\s+${NAME}$`).exec(text) : null;
  return into === null ? {} : { do: "folder", about: topicOf(into[1] ?? ""), name: quoted(into[2] ?? "") };
};

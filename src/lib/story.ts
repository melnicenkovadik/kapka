import { parseDate, W } from "./parse-date";

/** "On Monday we went to the notary at ten": told, not planned. A verb in the past is known by its ending, and the things with the same ending are listed. */
const word = (body: string): string => `(?<![${W}])(?:${body})(?![${W}])`;
const LETTERS = "[а-яіїєґё']";
const THINGS = "(?:журнал|канал|матер[іи]ал|вокзал|зал|сил|скал|могил|мил|т[іе]л|сел|д[іе]л|сал|одеял|зеркал|дзеркал|сер[іи]ал|ф[іи]нал|квартал|персонал|кап[іи]тал|метал|бокал|шкал|стр[іе]л|сигнал|терминал|термінал|оригинал|оригінал|потенц[іи]ал|интеграл|спектакл|генерал|пенал|подвал|перевал|интервал|інтервал|идеал|ідеал|крил|вил|кобил|горил|тил|пил|стил|профіл|мобіл|автомобіл|неділ|п[іе]тл|бджіл|данил|михайл|кирил|гаврил|самуїл|даниїл|акварел|модел|готел|отел|мотел|картопл|земл|хвил|вугілл|весілл)";
const CYRILLIC = `(?!(?:начало|мало|немало|чимало)(?![${W}]))(?!${THINGS}(?:[аио]|${LETTERS}{0,2})(?![${W}]))(?:${LETTERS}*[аиіїуюяеєё]л(?:[аио]|ася|ась|ися|ись|ося|ось|ся)?|${LETTERS}{2,}(?:зл|сл|гл|ш[ёе]л|йшл)(?:[аио]|ася|ась|ися|ись)?|${LETTERS}+(?:[аую]вся|ивсь|ивс[яь]|авсь)|${LETTERS}{3,}(?:(?<!рук|уст|спр|прич)ав|(?<!мот|кред|акт|пас|позит|колект|арх|перспект|нал)ив|нув))`;
const IRREGULAR = "went|met|took|got|gave|said|told|bought|paid|sent|drove|ran|came|left|made|saw|ate|spent|found|forgot|lost|won|wrote|did|broke|fell|felt|flew|slept|swam|rode|brought|caught|taught|thought|knew|had|was|were|woke|sold|heard|drank|sat|stood";
const ED = "(?!(?:need|speed|feed|seed|bleed|breed|shed|red|bed|embed|hundred|wicked|naked|sacred|indeed|proceed|succeed|exceed)(?![a-z]))[a-z]{2,}ed";
const WHO = "i|we|he|she|they|you|it|everyone|everybody|nobody";
const TOLD = new RegExp(`${word(`(?:${CYRILLIC})`)}|${word(`(?:${WHO})\\s+(?:(?:all|just|also|both|already|finally|really|never)\\s+)?(?:${ED}|${IRREGULAR})`)}|^(?:(?:and|so|then|already|finally|just)\\s+)*(?:${ED}(?=\\s+(?:the|an?|my|our|his|her|it|them|with|to|at|in|for|all)\\s|$)|(?:${IRREGULAR})(?![${W}]))|${word("was|were|had|came|went|gave|told|said|bought|drove|ate|wrote|broke|fell|slept|brought|caught|forgot|knew|sold|heard|drank")}`, "i");
/** "Booked a table for Friday", "записала маму до лікаря в понеділок": done already, and what it was done for is ahead. */
const ARRANGED = new RegExp(word(`(?:${LETTERS}*(?:запис|домов|договор|призначи|назначи|заплан|запланир|заброн|перен[іе]с|запроси|приглас|замов|заказа|обіця|обеща|попроси|сказа|казал|каза|проси|нагад|напом|перенес)${LETTERS}*|квитк[а-яіїєґё]*|билет[а-яіїєґё]*|booked|scheduled|arranged|planned|confirmed|reserved|agreed|moved|invited|tickets?|promised|asked|said|told|postponed|rescheduled|signed\\s+up)`), "i");
const AHEAD = /^(?:на|for|до|by)\s|завтр|[зс]а[вфу]тр|tomorrow|next|наступн|следующ|^(?:через|in)\s|(?:from now|from today)$|будущ|цього|этот|эту|this(?!\s+(?:morning|afternoon|evening))/i;

/** Null: nothing is told here. `isPlanned`: something is told about a plan, and only the person knows which. */
export const readStory = (text: string, matched: readonly string[]): { isPlanned: boolean; /** It begins with what was done. */ isFirst: boolean } | null =>
  !TOLD.test(text.replace(/[’ʼ`]/g, "'")) || matched.some((phrase) => AHEAD.test(phrase)) ? null : { isFirst: text.replace(/[’ʼ`]/g, "'").search(TOLD) === 0, isPlanned: ARRANGED.test(text) || new RegExp(word("буд(?:е|уть|ем|ет|ут)|will|must|should|треба|надо|нужно|потрібно|need"), "i").test(text) };

const GOES = "(?:у|ю|еш|ешь|е|є|емо|ем|имо|им|ет|ёт|ём|ете|ит|ить|ут|уть|ют|ють|ят|ять)(?:ться|ся|сь)?";
/** "Не піду", "won't be there", "немає": it does not take place, or without the person. "Не забути" and "не пізніше" are plans. */
const NEGATED = `не\\s+(?:(?:буд|п[іо]й?д|по[їе]д|при(?:й|[їе])?д|приход|[їеи]д|йд|ід|зайд|змож|смож|смог|мож|відбуд|состо|вийд|выйд|виход|выход|получ|успе|успева|встиг|встига|зустріча|встреча|планую|планиру)${GOES}(?!\\s+(?:дочек|дожд))|планую|варто|стоит|треба|потрібн[оаі]|нужн[оаы]|надо)` +
  "|немає|нема|нету|(?:am|is|are|i'm|we're|he's|she's|they're|it's)\\s+not\\s+(?:going|coming|attending|able|happening|doing)|not\\s+(?:going|coming|attending|happening)" +
  "|(?:won't|will\\s+not|can't|cannot|isn't|aren't)\\s+(?:be|come|go|going|coming|happening|make|happen|attend|join|have|meet|work)|(?:don't|doesn't|do\\s+not)\\s+(?:come|go|need|have|meet|work)";
const CANCELLED = "(?<!(?:не|not)\\s)(?:скасова?н[оаіи]|скасу(?:вал[аи]|вав)|скасовується|відмін(?:ил[аи]|ив|ен[оаиі]|яють|яється)|отмен(?:ил[аи]?|ен[аоы]?|ён|яется|яют)|cancell?ed|called\\s+off)";
const NONE = `(?:there(?:'s|\\s+is|\\s+will\\s+be)\\s+)?no\\s+(?!(?:later|earlier|more|less|matter|problem|at|on|in|to|the|and|or|that|it)(?![${W}]))(?=[a-z])|нет\\s+(?=[а-яіїєґё])`;
const OFF = new RegExp(`${word(`${NEGATED}|${CANCELLED}`)}|(?<![${W}])(?:${NONE})`, "i");
const FIRST = new RegExp(`^(?:(?:ні|нет|no|oh|ой|well)[\\s,.]+(?=\\S+\\s))?(?:(?:я|ми|мы|він|вона|вони|он|она|они|i|we|he|she|they|it|the[ny])\\s+(?:(?:have|has|had|am|is|are)\\s+)?)?(?:${word(`${NEGATED}|${CANCELLED}`)}|(?:${NONE}))`, "i");
const LAST = new RegExp(`${word(`${NEGATED}|${CANCELLED}`)}$`, "i");
/** `text` without its dates. "off": nothing is planned. "ask": something in it is called off, and only the person knows what is left. */
export const readOff = (text: string): "off" | "ask" | null => {
  const bare = text.replace(/[’ʼ`]/g, "'").trim();
  if (!OFF.test(bare)) return null;
  // "I'm not going to the cinema but to a concert at seven" has a plan in it. "Нет" may be a word of correction said without a comma.
  return (FIRST.test(bare) || LAST.test(bare)) && !/^нет\s/i.test(bare) && !/\S\s*[,;:]\s*\S|\s(?:а|але|но|but|and|і|та|й|и)\s/i.test(bare.replace(/^(?:ні|нет|no|oh|ой|well)[\s,.]+/i, "")) ? "off" : "ask";
};
/** "The meeting on Wednesday was cancelled, a call on Thursday at 12": what goes on after it is another plan. */
export const splitCancelled = (sentence: string, now: Date): string[] => {
  const match = new RegExp(`${word(CANCELLED)}[\\s,]*(?=\\S)`, "i").exec(sentence);
  if (match === null || parseDate(sentence.slice(0, match.index), now).dueAt === null && !match[0].includes(",")) return [sentence];
  const end = match.index + match[0].length;
  return [sentence.slice(0, end).replace(/[\s,]+$/, ""), ...splitCancelled(sentence.slice(end), now)];
};
/** "It was cancelled" about the plan of the sentence before. */
export const isCancelled = (text: string): boolean => new RegExp(word(CANCELLED), "i").test(text);

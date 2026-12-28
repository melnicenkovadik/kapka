import { keepMarks } from "./unsure-hours";

const words = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
/** From this many words the same end and beginning are a repeat, not a coincidence. */
const OVERLAP = 3;

/** Words that are never names. Anything else with a capital may be one, so it stays. */
const PLAIN = new Set((
  "а або але б би бо в вам вас ваш весь вже ви від він вона воно вони все всі всіх вчора втім де для до його йому її їй їх з за завжди завтра замість зараз зі зранку і із інший ж же й кожен коли котрий крім куди ледве ми мені мене мій моя моє мої моєї моєму може можна на навіть навіщо над нам нас наш не немає нехай нема ні ніби ніколи о об один одна одне ось оце пізніше під по поки потім потрібно при про просто проте раз разом сам свій своя своє свої себе собі скільки сьогодні та так також там те тебе теж ти тим тих то тобі того тоді той тому треба тут у увечері ввечері хай хіба хочу хоча хто це цей ця ці цього цьому цих цим через чи чий чому що щоб ще якби який яка яке які якщо як післязавтра є буде було бути був була були " +
  "нагадай нагадати створи додай купи зроби запиши подзвони постав наступний наступна наступного щодня щотижня понеділок вівторок середу середа четвер п'ятницю п'ятниця суботу субота неділю неділя січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня " +
  "без был была были было быть вам вас весь во вот все всегда вы где да даже его ее её если есть еще ещё ему завтра зачем здесь из или им их к как какой когда который кто ли лучше меня мне мой мы надо нам нас нет ни но нужно он она они оно от очень после потом потому почему сегодня сейчас себе себя со так также там твой тебе тебя то тогда того тоже только ты уже утром вечером хочу что чтобы это этот эта эти этого этому напомни сделай добавь создай купи позвони понедельник вторник среду четверг пятницу субботу воскресенье января февраля марта апреля июня июля августа сентября октября ноября декабря " +
  "a an and are as at be because but by for from he if in is it my not of on or our she so that the then there they this to tomorrow today tonight was we were what when where which who why with you your remind buy call"
).split(" "));
const VERB = /^[а-яіїєґ'’]{3,}(?:ти|тися|тись)$/;

/** Recognisers write "п'ятницю" with a straight mark, while every page of the app says "П’ятниця". Only for words that nobody typed. */
export const curlApostrophes = (text: string): string => text.replace(/(?<=\p{L})['ʼ`](?=\p{L})/gu, "’");
/**
 * "В шесть" comes back from a recogniser as "в 06:00", and that is surely the morning for everything that reads it. Nobody has said so: the hour is written as it was heard, "в 6".
 * Only after a word with which a bare number is read as an hour: "from 9", "з 9", "à 9" may be anything, and the hour was lost. An hour that Kapka's own pack has marked with "(?)" stays as it is.
 */
const HEARD_HOUR = /(?<=(?<![\p{L}\p{N}])(?:в|во|о|об|к|до|після|после|на|at|by|after|around|about|alle|dalle|entro le|a las|um|gegen|ab|bis|avant) )(?:0([1-9])|([1-9]|1[01])):([0-5]\d)(?![\d:]|\s*\(\?\)|\s*[-–—])/giu;
const saidHours = (text: string): string => text.replace(HEARD_HOUR, (_, short: string | undefined, long: string | undefined, minutes: string) => `${short ?? long}${minutes === "00" ? "" : `:${minutes}`}`);
/** What a recogniser wrote, as the app keeps it. */
export const asSaid = (text: string): string => saidHours(curlApostrophes(text));
/** What a model or a rule writes about a text has the apostrophes of that text: a person who types straight ones keeps them. */
export const withApostrophesOf = (source: string, text: string): string => (source.includes("'") ? text : curlApostrophes(text));

/** Recognisers start every piece of a sentence with a capital letter: "Про Те що", "А через". */
export const calmCapitals = (text: string): string =>
  curlApostrophes(text).replace(/(?<![\p{L}\p{N}'’])\p{Lu}[\p{Ll}'’]*(?![\p{L}\p{N}])/gu, (word, at: number) => {
    const before = text.slice(0, at).trimEnd();
    const small = word.toLowerCase();
    if (before === "" || /[.!?…:]["»”)]*$/.test(before) || /\n\s*$/.test(text.slice(0, at)) || !(PLAIN.has(small.replace("’", "'")) || VERB.test(small))) return word;
    return small;
  });

/**
 * Joins two pieces of one dictation.
 * WHY: iOS 18 sends the last phrase as final more than once (each pause, then the end of the session), so the same words arrive again.
 */
export const joinSpeech = (said: string, next: string): string => {
  const [a, b] = [asSaid(said.trim()), asSaid(next.trim())];
  const [left, right] = [words(a), words(b)];
  if (right.length === 0) return calmCapitals(a);
  if (left.length === 0) return calmCapitals(b);
  const meets = (count: number): boolean => right.slice(0, count).every((word, index) => word === left[left.length - count + index]);
  if (right.length <= left.length && meets(right.length)) return calmCapitals(a);
  if (left.length < right.length && left.every((word, index) => word === right[index])) return calmCapitals(b);
  for (let count = Math.min(left.length, right.length) - 1; count >= OVERLAP; count -= 1) {
    if (!meets(count)) continue;
    // The repeated words are cut from the first piece: the second one heard them again, with what follows.
    let kept = a;
    for (let dropped = 0; dropped < count; dropped += 1) kept = kept.replace(/[^\p{L}\p{N}]*[\p{L}\p{N}]+[^\p{L}\p{N}]*$/u, "");
    return calmCapitals(`${keepMarks(a, kept)} ${b}`.trim());
  }
  return calmCapitals(`${a} ${b}`);
};

import { settle } from "./corrected";
import { toOffsetIso } from "./dates";
import { detectLanguage, isStartingFolder, type Language, structureText, withoutTalk, type StructureInput, type StructureItem, type StructureResult } from "./heuristic";
import { foreignOf, FOREIGN, glossed, wordsOf } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import { readLength, spellRanges } from "./length";
import { isMixed, mergePlans } from "./new-plans";
import { dateWords, isTopic, parseDate, saidDates, withEvening } from "./parse-date";
import { withoutTwins } from "./tags";
import type { ItemKind } from "./types";
import { doubtHours, unsureHours, withoutMarks } from "./unsure-hours";

/**
 * What a model on the phone is asked about a note, and what of its answer is believed.
 * Two short questions instead of one long: plans, then the place of the note. No React and no native code here:
 * the check in eval/ asks the same questions of the same models on a Mac.
 */
export type Message = { role: "user" | "assistant"; content: string };
export type Question = { system: string; examples: Message[]; input: string; /** JSON schema of the answer. */ schema: object };
export type Ask = (question: Question) => Promise<string>;
type RawPlan = { quote: string; title: string; kind: ItemKind; day: string; time: string };

const LANGUAGES: Record<string, string> = { uk: "Ukrainian", ru: "Russian", en: "English", it: "Italian", es: "Spanish", fr: "French", de: "German" };
// The language has to be named: told "in the language of the note", the largest model titled English notes in Spanish.
const languageName = (code: string): string => LANGUAGES[code] ?? "the language of the note";
const NONE = "none";

type Example = { text: string; plans: RawPlan[] };
type Native = Exclude<Language, Foreign>;
/** The examples of the languages that are read through English stand beside their words, see languages/. */
const isForeign = (language: Language): language is Foreign => FOREIGN.some((one) => one === language);
const NO_PLANS: Record<Native, Example> = {
  en: { text: "we walked along the river yesterday and it was lovely the light was so soft", plans: [] },
  uk: { text: "вчора гуляли біля річки і було дуже гарно таке м'яке світло", plans: [] },
  ru: { text: "вчера гуляли у реки и было очень красиво такой мягкий свет", plans: [] },
};
const PLANS: Record<Native, Example[]> = {
  en: [
    { text: "tomorrow at nine call the bank on Wednesday appointment with the lawyer at 4 pm and buy printer paper", plans: [
      { quote: "tomorrow at nine call the bank", title: "Call the bank", kind: "reminder", day: "tomorrow", time: "at nine" },
      { quote: "on Wednesday appointment with the lawyer at 4 pm", title: "Appointment with the lawyer", kind: "event", day: "on wednesday", time: "at 4 pm" },
      { quote: "buy printer paper", title: "Buy printer paper", kind: "task", day: NONE, time: NONE }] },
    NO_PLANS.en,
    { text: "maybe the shop should have a small reading corner with tea", plans: [] },
  ],
  uk: [
    { text: "завтра о дев'ятій подзвонити в банк у середу прийом у юриста о 16 і купити папір для принтера", plans: [
      { quote: "завтра о дев'ятій подзвонити в банк", title: "Подзвонити в банк", kind: "reminder", day: "завтра", time: "о дев'ятій" },
      { quote: "у середу прийом у юриста о 16", title: "Прийом у юриста", kind: "event", day: "у середу", time: "о 16" },
      { quote: "купити папір для принтера", title: "Купити папір для принтера", kind: "task", day: NONE, time: NONE }] },
    NO_PLANS.uk,
    { text: "післязавтра надо отвезти ковдру в хімчистку", plans: [{ quote: "післязавтра надо отвезти ковдру в хімчистку", title: "Відвезти ковдру в хімчистку", kind: "reminder", day: "післязавтра", time: NONE }] },
  ],
  ru: [
    { text: "завтра в девять утра позвонить в банк в среду приём у юриста в 16 00 и купить бумагу для принтера", plans: [
      { quote: "завтра в девять утра позвонить в банк", title: "Позвонить в банк", kind: "reminder", day: "завтра", time: "в девять утра" },
      { quote: "в среду приём у юриста в 16 00", title: "Приём у юриста", kind: "event", day: "в среду", time: "в 16 00" },
      { quote: "купить бумагу для принтера", title: "Купить бумагу для принтера", kind: "task", day: NONE, time: NONE }] },
    NO_PLANS.ru,
    { text: "післязавтра надо отвезти ковдру в хімчистку", plans: [{ quote: "післязавтра надо отвезти ковдру в хімчистку", title: "Отвезти одеяло в химчистку", kind: "reminder", day: "післязавтра", time: NONE }] },
  ],
};

const plansPrompt = (language: string, about: string): string =>
  `You find plans in a dictated note: what the person still has to do or attend. Reply with JSON {"plans": [...]}. Each plan has:
"quote": the exact words of the note about this plan.
"title": a short title in ${languageName(language)}: what to do and with whom or what, naming the things ("Buy milk, bread and eggs", not "Buy groceries"). Without the date, the time and "remind me".
"kind": "event" for something the person attends at a time (meeting, visit to a doctor, flight, concert, class), "reminder" for an action with a day or time, "task" for an action without them.
"day" and "time": the words from the lists that belong to this plan, or "${NONE}". A day said once can belong to several plans that follow it.
Two different actions are two plans; things to buy together are one plan. A bare list of goods, things that already happened, ideas, opinions, quotes and facts are not plans: then "plans" is [].` + aboutLine(about);

const aboutLine = (about: string): string => (about.trim() === "" ? "" : `\nThe person about themselves: ${about.trim().slice(0, 400)}`);

/** Its own line, and stronger than the rest: it is what the person asked for. */
const wishLine = (wishes: string): string => (wishes.trim() === "" ? "" : `\nHow the person wants notes sorted, more important than the rules above: ${wishes.trim().slice(0, 300)}`);

const plansInput = (text: string, now: Date, own: Foreign | null): string => {
  const { days, times } = dateWords(text, now, own);
  return `Days: ${days.join(" | ") || NONE}\nTimes: ${times.join(" | ") || NONE}\nNote: ${text}`;
};
export const plansQuestion = (text: string, language: Language, now: Date, about = ""): Question => {
  const own = isForeign(language) ? language : null;
  const { days, times } = dateWords(text, now, own);
  const string = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
  return {
    system: plansPrompt(language, about),
    examples: (isForeign(language) ? wordsOf(language).examples.plans : PLANS[language]).flatMap((example) => [
      { role: "user" as const, content: plansInput(example.text, now, own) },
      { role: "assistant" as const, content: JSON.stringify({ plans: example.plans }) },
    ]),
    input: plansInput(text, now, own),
    schema: {
      type: "object", required: ["plans"], additionalProperties: false,
      properties: { plans: { type: "array", maxItems: 12, items: {
        type: "object", required: ["quote", "title", "kind", "day", "time"], additionalProperties: false,
        properties: { quote: string(300), title: string(120), kind: { type: "string", enum: ["event", "reminder", "task"] }, day: { type: "string", enum: [...days, NONE] }, time: { type: "string", enum: [...times, NONE] } },
      } } },
    },
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Believes only what can be checked: words that are in the note and dates the rules can read. A bad plan is dropped, the others stay. */
export const readPlans = (answer: string, text: string, now: Date, language: Foreign | null = foreignOf(text)): (StructureItem & { quote: string })[] => {
  const raw: unknown = JSON.parse(answer);
  const source = plain(text);
  const seen = new Set<string>();
  return (isRecord(raw) && Array.isArray(raw.plans) ? raw.plans : []).filter(isRecord).flatMap((plan): (StructureItem & { quote: string })[] => {
    const title = textOf(plan.title).replace(/\.$/, "");
    const quote = plain(textOf(plan.quote));
    if (title === "" || quote === "" || !source.includes(quote)) return [];
    const { days, times } = dateWords(text, now, language);
    const [day, time] = [textOf(plan.day), textOf(plan.time)];
    /** The words stand in the quote or right beside it. */
    const isHere = (said: string): boolean => [quote, `${plain(said)} ${quote}`, `${quote} ${plain(said)}`].some((near) => ` ${source} `.includes(` ${near} `) && ` ${near} `.includes(` ${plain(said)} `));
    const hasTime = times.includes(time) && isHere(time);
    // "Tomorrow at nine stand-up, at eleven call": a day said once also covers a later hour, but not a plan without any date of its own.
    const hasDay = days.includes(day) && (isHere(day) || (hasTime && source.indexOf(plain(day)) < source.indexOf(quote)));
    const words = [...(hasDay ? [day] : []), ...(hasTime ? [time] : [])];
    const { dueAt, allDay, repeat, isGuess } = parseDate(withEvening(words.join(" "), quote, language), now, language);
    const key = `${title.toLowerCase()} ${dueAt?.getTime() ?? ""}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const kind: ItemKind = dueAt === null ? "task" : plan.kind === "event" ? "event" : allDay ? "task" : "reminder";
    return [{ quote, kind, title: title.charAt(0).toUpperCase() + title.slice(1), dueAt: dueAt === null ? null : toOffsetIso(dueAt), allDay, repeat, ...(isGuess ? { isDoubtful: true } : {}), ...(kind === "event" && !allDay ? { minutes: readLength(quote, language).minutes } : {}) }];
  });
};

/** In the language of the note: a small model never picks an English "none" among folders with Ukrainian names. */
const NO_FOLDER: Record<Native, string> = { en: "No folder", uk: "Без папки", ru: "Без папки" };
const noFolder = (language: Language): string => (isForeign(language) ? wordsOf(language).examples.noFolder : NO_FOLDER[language]);
/**
 * A few filed notes teach a small model more than any description. One has no folder: without it the model never answers "none".
 * The first one in English and Russian speaks of several days: without it a week was called "Tomorrow's tasks". In Ukrainian the names were right, and the same example made the smaller model write "for the day" (eval/title.ts).
 */
const FILED: Record<Native, [text: string, folder: string, title: string, tags: string[]][]> = {
  en: [["Tomorrow pay the electricity bill, on Thursday at nine the dentist, and on Saturday pick up the parcel", "To do", "Electricity bill, dentist and parcel", ["bills", "health"]], ["Tomatoes, cheese, shampoo", "Shopping", "Tomatoes, cheese, shampoo", ["groceries"]], ["What if the shop had a small reading corner", "Ideas", "Reading corner in the shop", ["shop", "books"]], ["Tomorrow at three meeting with the designer about the logo", "Work", "Meeting about the logo", ["design", "logo"]], ["The code for the front door is 2580", "Personal", "Front door code", ["codes"]], ["Boil an egg for seven minutes, then cold water", NO_FOLDER.en, "How to boil an egg", ["recipes"]]],
  uk: [["Оплатити світло й записатися до стоматолога", "Справи", "Світло й стоматолог", ["рахунки", "здоров'я"]], ["Помідори, сир, шампунь", "Покупки", "Помідори, сир, шампунь", ["продукти"]], ["А якби в магазині був куточок для читання", "Ідеї", "Куточок для читання в магазині", ["магазин", "книжки"]], ["Завтра о третій зустріч з дизайнером щодо логотипа", "Робота", "Зустріч щодо логотипа", ["дизайн", "логотип"]], ["Код від вхідних дверей 2580", "Особисте", "Код вхідних дверей", ["коди"]], ["Яйце варити сім хвилин, потім у холодну воду", NO_FOLDER.uk, "Як варити яйце", ["рецепти"]]],
  ru: [["Завтра оплатить свет, в четверг в девять стоматолог, а в субботу забрать посылку", "Дела", "Свет, стоматолог и посылка", ["счета", "здоровье"]], ["Помидоры, сыр, шампунь", "Покупки", "Помидоры, сыр, шампунь", ["продукты"]], ["А если бы в магазине был уголок для чтения", "Идеи", "Уголок для чтения в магазине", ["магазин", "книги"]], ["Завтра в три встреча с дизайнером насчёт логотипа", "Работа", "Встреча насчёт логотипа", ["дизайн", "логотип"]], ["Код от входной двери 2580", "Личное", "Код входной двери", ["коды"]], ["Яйцо варить семь минут, потом в холодную воду", NO_FOLDER.ru, "Как варить яйцо", ["рецепты"]]],
};
const filed = (language: Language) => (isForeign(language) ? wordsOf(language).examples.filed : FILED[language]);
// Without the marks of a checklist: with them a list of books went to "Work".
const unmarked = (text: string): string => text.replace(/^\s*- \[[ x]\] /gim, "");
const placeInput = (folders: string[], text: string): string => `Folders: ${folders.join(", ")}\nNote: ${unmarked(withoutTalk(text))}`;
/** German nouns begin with a capital. */
const small = (language: Language): string => (language === "de" ? "" : "lowercase ");
export const placeQuestion = (text: string, language: Language, folders: string[], about = "", isLong = false, wishes = ""): Question => ({
  system:
    `You file personal notes. For each note reply with JSON: "folder" is the folder from the list that fits best, or "${noFolder(language)}" when the note is about something else, the topic decides, and a folder for tasks is only for a bare list of errands, not for every note with a plan in it, "title" is ${isLong ? "a detailed title of up to twelve words" : "a title of two to five words"} that names the things and people themselves, never a general word like "plans", "tasks", "reminder" or "note", "tags" are one to three single ${small(language)}words about the topic, people in it included. ` +
    `Write the title and the tags in ${languageName(language)}. Use only what the note says.` + aboutLine(about) + wishLine(wishes),
  examples: filed(language).flatMap(([note, folder, title, own]) => [
    { role: "user" as const, content: placeInput(filed(language).map(([, name]) => name), note) },
    { role: "assistant" as const, content: JSON.stringify({ folder, title, tags: own }) },
  ]),
  input: placeInput([...folders, noFolder(language)], text),
  schema: {
    type: "object", required: ["folder", "title", "tags"], additionalProperties: false,
    properties: { folder: { type: "string", enum: [...folders, noFolder(language)] }, title: { type: "string", minLength: 1, maxLength: isLong ? 100 : 60 }, tags: { type: "array", maxItems: 3, items: { type: "string", maxLength: 20 } } },
  },
});
/**
 * "родини" becomes "родина" when that one is in use. WHY here and not in the question: a small model that sees
 * the tags in use puts them on everything, "documents" on a note about milk.
 */
const inUse = (tag: string, tags: readonly string[]): string => {
  const low = tag.toLowerCase();
  const stem = low.slice(0, Math.max(4, tag.length - 2));
  return tags.find((used) => used.toLowerCase() === low) ?? (tags.find((used) => used.toLowerCase().startsWith(stem) && Math.abs(used.length - tag.length) <= 2) ?? tag);
};
const readTags = (raw: unknown, { text, now, tags: known = [] }: Pick<SortInput, "text" | "now" | "tags">): string[] => {
  const tags = (Array.isArray(raw) ? raw : []).map((tag) => textOf(tag).replace(/^#/, "").replace(/_/g, " ")).filter((tag) => tag.toLowerCase() !== NONE && isTopic(tag.toLowerCase(), now) && !isMadeUp(tag, text));
  return withoutTwins(tags.map((tag) => inUse(tag, known))).slice(0, 3);
};
const MEETING = /зустріч|встреч|meeting|riunione|reuni[óo]n|réunion|besprechung/i;
/** Words a meeting is said with, in any of the languages: a stand-up or an appointment may be called one. */
const MEETS = /зустр|встре[чт]|meet|нарад|совещ|збори|собрани|(?<![а-яіїєґё])кол(?![а-яіїєґё])|созвон|зідзвон|дзвінок|звонок|call with|стендап|stand-?up|прийом|при[её]м|appointment|interview|співбесід|собесед|рев[ʼ'’]?[юь]|review/i;
/** WHY by code and not by the question: asked not to, a model still made "a meeting with Olena" of "take Olena to work" (eval/invent.ts). */
const isMadeUp = (word: string, text: string): boolean => {
  if (!MEETING.test(word) || MEETS.test(text)) return false;
  const language = foreignOf(text);
  return language === null || !MEETS.test(glossed(text, language).text);
};
const stems = (text: string): string[] => plain(text).split(" ").filter((word) => word.length > 3).map((word) => word.slice(0, 4));
/** The whole note is one plan, and the name has words nobody said: "Olena's daily routine" on "every Tuesday take Olena to work". The plan has a name already, in the person's own words. */
const isGuessed = (title: string, text: string, { items: [only, ...others] }: StructureResult): boolean => {
  if (only === undefined || others.length > 0 || plain(only.quote ?? "").length < 0.8 * plain(text).length) return false;
  const said = stems(text);
  return stems(title).some((stem) => !said.includes(stem));
};
/** "A reminder about meetings", "plans for tomorrow" say nothing about the note. The second kind may be what the person has said: "a renovation plan". */
const REMINDER = /нагадуван|напоминани|reminder|promemoria|recordatorio|rappel|erinnerung/i;
const GENERAL = /(?<!\p{L})(?:план(?:и|ы|ів|ов)?|справи|дела|завдання|задач[іи]|нотатк\p{L}+|заметк\p{L}+|plans?|tasks?|notes?|to-?dos?|piani|planes|pläne|notizen)(?!\p{L})/iu;
const isEmptyName = (title: string, text: string): boolean => REMINDER.test(title) || (GENERAL.test(title) && !GENERAL.test(text));
/** About what a row of the list holds. */
const ROW = 36;
/** The plans of the note, as many as fit in one row: "Забрати посилку, подзвонити Олі". */
const planNames = ({ title, items: [first, ...others], language }: StructureResult): string =>
  first === undefined ? title : others.reduce((all, item) => {
    const longer = `${all}, ${language === "de" ? item.title : item.title.charAt(0).toLowerCase() + item.title.slice(1)}`;
    return longer.length > ROW ? all : longer;
  }, first.title);
type Place = Pick<StructureResult, "title" | "tags" | "folderId" | "newFolderName">;
/** `isSmall`: the smallest model knows folders worse than the rules do (qa/ACTIONS-EVAL.md), so it only names one when they have none. */
export const readPlace = (answer: string, base: StructureResult, { text, folders, now, tags: known = [] }: Pick<SortInput, "text" | "folders" | "now" | "tags">, isSmall = false): Place => {
  const raw: unknown = JSON.parse(answer);
  if (!isRecord(raw)) return base;
  const folder = folders.find(({ name }) => name === raw.folder);
  // The right folder was deleted: a small model then names one of the starting folders instead of "none".
  const chosen = folder === undefined || (base.newFolderName !== null && isStartingFolder(folder.name)) || (isSmall && base.folderId !== null) ? null : folder.id;
  const title = textOf(raw.title);
  return {
    title: title === "" || isMixed(title) || isMadeUp(title, text) || isGuessed(title, text, base) ? base.title : isEmptyName(title, text) ? planNames(base) : title, tags: readTags(raw.tags, { text, now, tags: known }),
    folderId: chosen ?? base.folderId, newFolderName: chosen === null && base.folderId === null ? base.newFolderName : null,
  };
};

const NATIVE = ["en", "uk", "ru"] as const;
/**
 * The language to ask about folders in: that of their names. WHY: asked in Russian about "Дім" and "Покупки", the strong model answered "no folder" to six notes of seven,
 * and asked in Ukrainian it put the same notes right. The names decide only when it is clear, otherwise the note does.
 */
export const folderLanguage = (names: readonly string[], language: Language): Language => {
  const known = [...NATIVE, ...FOREIGN].map((one) => ({ one, count: names.filter((name) => filed(one).some(([, folder]) => folder === name)).length }));
  const most = Math.max(...known.map(({ count }) => count));
  if (most > 0) return known.find(({ one, count }) => count === most && one === language)?.one ?? known.find(({ count }) => count === most)?.one ?? language;
  const all = names.join(" ");
  const isCyrillic = /[а-яіїєґё]/i.test(all);
  if (isCyrillic !== (language === "uk" || language === "ru")) return detectLanguage(all, "");
  return !isCyrillic ? language : /[іїєґ]/i.test(all) ? "uk" : /[ыэъё]/i.test(all) ? "ru" : language;
};

export type SortInput = StructureInput & { tags?: string[] | undefined; about?: string | undefined; wishes?: string | undefined; longTitles?: boolean | undefined };
const languageOf = (code: string): Language => (code === "ru" || code === "en" ? code : (FOREIGN.find((one) => one === code) ?? "uk"));
/** A folder as "Tidy up" offers it, with titles of notes that are in it. */
export type Shelf = { id: string; name: string; notes: readonly string[] };
const shelves = (own: [name: string, notes: string[]][]): Shelf[] => own.map(([name, notes]) => ({ id: name, name, notes }));
/** The cat goes to the folder of the cat, an invoice to "Work". What is about none of the folders stays outside: "Personal" is not for everything. */
const SHELVED: Record<Native, { folders: Shelf[]; filed: [text: string, folder: string, tags: string[]][] }> = {
  en: {
    folders: shelves([["To do", ["Pay the electricity bill", "Return the parcel"]], ["Work", ["Meeting about the logo", "Texts for the site"]], ["Luna the cat", ["What Luna eats", "New carrier"]], ["Choir", ["Songs for spring", "Rehearsal room"]], ["Personal", ["My first school", "A letter to grandma"]]]),
    filed: [["Vaccination\nThe clinic is open until six, take her passport", "Luna the cat", ["vaccination"]], ["Tomatoes, cheese, shampoo", NO_FOLDER.en, ["groceries"]], ["Invoice for the translator\nAdd the second page of the site", "Work", ["bills"]], ["Second voice\nQuieter in the last verse", "Choir", ["music"]], ["Exchange rate\nBuy euros when it falls", NO_FOLDER.en, ["money"]], ["How I learned to swim\nDad held my hand", "Personal", ["childhood"]]],
  },
  uk: {
    folders: shelves([["Справи", ["Оплатити світло", "Повернути посилку"]], ["Робота", ["Зустріч щодо логотипа", "Тексти для сайту"]], ["Кішка Луна", ["Що їсть Луна", "Нова переноска"]], ["Хор", ["Пісні на весну", "Зал для репетицій"]], ["Особисте", ["Моя перша школа", "Лист бабусі"]]]),
    filed: [["Щеплення\nКлініка працює до шостої, взяти її паспорт", "Кішка Луна", ["щеплення"]], ["Помідори, сир, шампунь", NO_FOLDER.uk, ["продукти"]], ["Рахунок від перекладача\nДодати другу сторінку сайту", "Робота", ["рахунки"]], ["Другий голос\nТихіше в останньому куплеті", "Хор", ["музика"]], ["Курс валют\nКупити євро, коли впаде", NO_FOLDER.uk, ["гроші"]], ["Як я вчився плавати\nТато тримав за руку", "Особисте", ["дитинство"]]],
  },
  ru: {
    folders: shelves([["Дела", ["Оплатить свет", "Вернуть посылку"]], ["Работа", ["Встреча насчёт логотипа", "Тексты для сайта"]], ["Кошка Луна", ["Что ест Луна", "Новая переноска"]], ["Хор", ["Песни на весну", "Зал для репетиций"]], ["Личное", ["Моя первая школа", "Письмо бабушке"]]]),
    filed: [["Прививка\nКлиника работает до шести, взять её паспорт", "Кошка Луна", ["прививка"]], ["Помидоры, сыр, шампунь", NO_FOLDER.ru, ["продукты"]], ["Счёт от переводчика\nДобавить вторую страницу сайта", "Работа", ["счета"]], ["Второй голос\nТише в последнем куплете", "Хор", ["музыка"]], ["Курс валют\nКупить евро, когда упадёт", NO_FOLDER.ru, ["деньги"]], ["Как я учился плавать\nПапа держал за руку", "Личное", ["детство"]]],
  },
};
const shelved = (language: Language) => {
  if (!isForeign(language)) return SHELVED[language];
  const { examples } = wordsOf(language);
  return { folders: shelves(examples.shelves), filed: examples.shelved };
};
const shelfInput = (folders: readonly Shelf[], text: string): string =>
  `Folders:\n${folders.map(({ name, notes }) => `- ${name}${notes.length === 0 ? "" : `: ${notes.join("; ")}`}`).join("\n")}\nNote: ${unmarked(text)}`;
export const shelfQuestion = (text: string, language: Language, folders: readonly Shelf[], about = "", wishes = ""): Question => ({
  system:
    `You file personal notes. The folders are given with some notes that are already in them. Reply with JSON: "tags" are one to three single ${small(language)}words in ${languageName(language)} about the topic, "folder" is the folder whose notes are about the same thing, place or project, or "${noFolder(language)}" when the note is about something else. Use only what the note says.` + aboutLine(about) + wishLine(wishes),
  examples: shelved(language).filed.flatMap(([note, folder, tags]) => [{ role: "user" as const, content: shelfInput(shelved(language).folders, note) }, { role: "assistant" as const, content: JSON.stringify({ tags, folder }) }]),
  input: shelfInput(folders, text),
  schema: {
    type: "object", required: ["tags", "folder"], additionalProperties: false,
    properties: { tags: { type: "array", minItems: 1, maxItems: 3, items: { type: "string", maxLength: 20 } }, folder: { type: "string", enum: [...folders.map(({ name }) => name), noFolder(language)] } },
  },
});
/**
 * For "Tidy up": a note that is already here. Folders with `notes` are the person's own, names alone are for new ones.
 * WHY without the folder of the rules: theirs is "Personal" when they know nothing, and a note outside folders is better than one in a wrong place.
 */
export const placeNote = async (ask: Ask, input: Omit<SortInput, "folders"> & { folders: readonly (Omit<Shelf, "notes"> & Partial<Shelf>)[] }): Promise<Pick<StructureResult, "folderId" | "tags">> => {
  const language = languageOf(structureText({ ...input, folders: [] }).language);
  const { folders, about, wishes } = input;
  const text = withoutMarks(input.text);
  const own = folders.flatMap(({ notes, ...folder }) => (notes === undefined ? [] : [{ ...folder, notes }]));
  const names = folders.map(({ name }) => name);
  const named = folderLanguage(names, language);
  const raw: unknown = JSON.parse(await ask(own.length > 0 ? shelfQuestion(text, named, own, about, wishes) : placeQuestion(text, named, names, about, false, wishes)));
  // Tags come in the language of the question. In another language than the note has they are worse than none.
  return isRecord(raw) ? { folderId: folders.find(({ name }) => name === raw.folder)?.id ?? null, tags: named === language ? readTags(raw.tags, input) : [] } : { folderId: null, tags: [] };
};
/** Both questions with the rules under them: whatever the model answers, nothing the rules found is lost. */
export const sortNote = async (ask: Ask, input: SortInput, isSmall = false): Promise<StructureResult> => {
  const base = structureText(input);
  const language = languageOf(base.language);
  const own = isForeign(language) ? language : null;
  // The model has nothing to say about an hour that was not heard, and the mark only stands in its way.
  const written = withoutMarks(own === null ? input.text : input.text.normalize("NFC"));
  const text = spellRanges(settle(written, input.now, own).text, input.now, undefined, own);
  const plans = readPlans(await ask(plansQuestion(text, language, input.now, input.about)), text, input.now, own);
  const names = input.folders.map(({ name }) => name);
  const named = folderLanguage(names, language);
  const [answer, about] = [await ask(placeQuestion(written, language, names, input.about, input.longTitles, input.wishes)), { ...input, text: written }];
  const first = readPlace(answer, base, about, isSmall);
  // The title and the tags are right in the language of the note, the folder in that of the folders, so it is asked about once more.
  const place = named === language ? first : { ...readPlace(await ask(placeQuestion(written, named, names, input.about, false, input.wishes)), base, about, isSmall), title: first.title, tags: first.tags };
  return { ...base, ...place, items: doubtHours(mergePlans(plans, base.items, saidDates(text, input.now, own), input.now), unsureHours(input.text)) };
};

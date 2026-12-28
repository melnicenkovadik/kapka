import { isOnlyCorrection, isUnsettled, settle } from "./corrected";
import { DAY, isSameDay, startOfDay, toOffsetIso } from "./dates";
import { foreignOf, glossed, type Gloss, quoted, restored, withoutFiller, wordsOf, FOREIGN } from "./languages/gloss";
import type { Foreign } from "./languages/words";
import { hasDistance, readAhead, readLead, readLength, spellRanges, UNSURE_RANGE } from "./length";
import { ANY_WEEKDAY, spellHours, dateSpans, dateWords, isMaybe, isOnlyDate, NEXT_WEEK, ORDINAL, parseDate, type ParsedDate } from "./parse-date";
import { foldRepeats, unfold } from "./repeats";
import { isCancelled, readOff, readStory, splitCancelled } from "./story";
import type { ItemKind, NoteSource, Repeat } from "./types";
import { cleanFrom, doubtHours, unsureHours, withoutMarks } from "./unsure-hours";

export type StructureInput = {
  text: string;
  locale: string;
  now: Date;
  timezone: string;
  source: NoteSource;
  folders: { id: string; name: string }[];
};
export type StructureItem = { kind: ItemKind; title: string; dueAt: string | null; allDay: boolean; repeat: Repeat | null; /** How long an event takes, when it was said. */ minutes?: number | null; place?: string; /** Minutes ahead of an event, when they were said. */ lead?: number; /** Nobody is sure of this plan or of its hour: it is offered, and the person decides. */ isDoubtful?: boolean; /** Doubtful only because the rules do not know such a sentence: a model that sees the same plan settles it. */ isUnknown?: boolean; /** The rules have made this plan already: a model fills it and does not make another. */ planId?: string; /** The words of the note this plan was read from, its date with them: one place in the text is one plan, whatever it is called. */ quote?: string; /** The person has changed these words in the note, and this plan of theirs moves with them. */ movesId?: string };
export type StructureResult = {
  title: string;
  cleanText: string;
  summary: string | null;
  folderId: string | null;
  newFolderName: string | null;
  tags: string[];
  items: StructureItem[];
  language: string;
};

type Topic = "shopping" | "work" | "ideas" | "todo" | "personal";
type TagTopic = { en: string; uk: string; stems: string[] };

const OWN_NAMES: Record<Topic, string[]> = {
  shopping: ["shopping", "покупки", "groceries", "магазин"],
  work: ["work", "робота", "работа", "job", "офіс"],
  ideas: ["ideas", "ідеї", "идеи", "idea"],
  todo: ["to-do", "todo", "справи", "дела", "tasks", "завдання"],
  personal: ["personal", "особисте", "личное", "life", "приватне"],
};
const namesOf = (topic: Topic): string[] => [...OWN_NAMES[topic], ...FOREIGN.flatMap((language) => wordsOf(language).folders[topic])];
const FOLDER_NAMES: Record<Topic, string[]> = { shopping: namesOf("shopping"), work: namesOf("work"), ideas: namesOf("ideas"), todo: namesOf("todo"), personal: namesOf("personal") };

// Beginnings of words: "купи" covers купити, купила, купить. A space at the end means the whole word:
// "йог" also began "його" and gave notes about anything the tag "sport".
const FOLDER_STEMS: Record<Exclude<Topic, "todo">, string[]> = {
  shopping: [
    "buy", "qxxbuy", "purchase", "grocer", "supermarket", "store ", "shop", "milk", "bread ", "eggs", "butter ", "cheese",
    "купи", "куплю", "придба", "магазин", "супермаркет", "сільпо", "атб ", "молок", "хліб", "хлеб", "яйц", "сир ", "сиру ", "масло ", "масла ", "овоч", "овощ", "фрукт", "продукт", "ринок ", "рынок ", "картопл", "картошк",
  ],
  work: [
    "work ", "meeting", "client", "project ", "projects ", "deadline", "report ", "reports ", "invoice", "presentation", "office ", "colleague", "manager", "boss ", "standup", "sprint", "budget", "contract ", "team ",
    "робота ", "роботу ", "роботі ", "роботи ", "роботою ", "робоч", "работа ", "работу ", "работе ", "работы ", "рабоч", "зустріч", "встреч", "нарад", "совещан", "клієнт", "клиент", "проєкт", "проект", "дедлайн", "звіт", "отчет", "отчёт", "рахунок ", "презентац", "офіс", "офис", "колег", "коллег", "менеджер", "начальник", "договір", "договор ", "бюджет", "команда ", "команді ", "команди ", "команду ", "командою ", "співбесід", "собеседован",
    "созвон", "мітинг", "митинг", "стендап", "реліз", "релиз", "документац", "макет", "launch", "landing page",
  ],
  ideas: [
    "idea ", "ideas ", "imagine", "what if ", "concept", "brainstorm", "startup",
    "ідея ", "ідею ", "ідеї ", "ідей ", "идея ", "идею ", "идеи ", "придума", "що якщо ", "что если ", "концепц", "стартап", "а якби ",
  ],
  personal: [
    "mom ", "mom's ", "mum ", "dad ", "wife", "husband", "kids ", "friend", "birthday", "doctor", "dentist", "gym ", "family", "feel", "dream", "home ", "vacation", "holiday",
    "мама ", "маму ", "мамі ", "мами ", "мамою ", "маме ", "мамы ", "тато ", "тата ", "тату ", "татом ", "татові ", "папа ", "папе ", "папу ", "дружин", "чоловік", "діти ", "дітей ", "дітям ", "дети ", "детей ", "друзі", "друзя", "подруг", "народження", "рождени", "лікар", "врач", "стоматолог", "спортзал", "сім'", "родин", "відчува", "сон ", "сни ", "дім ", "дому ", "додому ", "вдома ", "дома ", "домой ", "відпустк", "отпуск", "бабус",
  ],
};

const TAG_TOPICS: TagTopic[] = [
  { en: "health", uk: "здоров'я", stems: ["doctor", "dentist", "pill ", "pills ", "medicine", "hospital", "vitamin", "лікар", "врач", "стоматолог", "пігулк", "таблетк", "ліки ", "лекарств", "аптек", "вітамін", "витамин", "аналізи ", "анализы "] },
  { en: "family", uk: "родина", stems: ["mom ", "mom's ", "mum ", "dad ", "wife", "husband", "kids ", "son ", "daughter", "family", "мама ", "маму ", "мамі ", "мами ", "мамою ", "маме ", "мамы ", "тато ", "тата ", "тату ", "татом ", "татові ", "папа ", "папе ", "папу ", "дружин", "син ", "сина ", "сину ", "сином ", "сына ", "сыну ", "доньк", "дочк", "діти ", "дітей ", "дітям ", "детей ", "бабус", "дідус", "родин"] },
  { en: "travel", uk: "подорож", stems: ["flight", "ticket", "hotel", "trip ", "airport", "train ", "travel", "passport", "рейс", "квиток ", "квитк", "билет", "готел", "отель ", "поїзд", "поезд ", "аеропорт", "аэропорт", "подорож", "літак", "самолет", "паспорт"] },
  { en: "money", uk: "гроші", stems: ["pay ", "bill ", "bills ", "invoice", "bank ", "tax ", "taxes ", "rent ", "budget", "сплат", "заплат", "оплат", "рахунок ", "рахунк", "банк ", "банку ", "податк", "податок ", "оренд", "аренд", "бюджет", "комунал"] },
  { en: "food", uk: "їжа", stems: ["recipe", "cook ", "dinner", "lunch", "breakfast", "milk", "bread ", "рецепт", "приготув", "вечеря ", "вечерю ", "вечері ", "обід ", "обіду ", "сніданок ", "молок", "хліб", "хлеб", "яйц"] },
  { en: "sport", uk: "спорт", stems: ["gym ", "workout", "training ", "run ", "yoga", "swim", "спортзал", "тренуван", "трениров", "пробіжк", "пробежк", "йога ", "йогу ", "йоги ", "йогою ", "басейн", "бассейн"] },
  { en: "study", uk: "навчання", stems: ["learn", "course ", "courses ", "exam ", "exams ", "lesson", "homework", "book ", "books ", "вивч", "выуч", "курси ", "курсів ", "курс ", "екзамен", "экзамен", "іспит", "урок", "книг", "книж", "лекц"] },
  { en: "car", uk: "авто", stems: ["car ", "garage", "fuel ", "tire ", "tires ", "авто ", "автомоб", "машин", "бензин", "шини ", "гараж"] },
  { en: "home", uk: "дім", stems: ["clean ", "cleaning ", "repair", "laundry", "plumber", "furniture", "прибра", "прибир", "ремонт", "прання ", "сантехнік", "меблі ", "квартир"] },
  { en: "meeting", uk: "зустріч", stems: ["meeting", "appointment", "interview", "интервью", "інтерв'ю", "зустріч", "встреч", "нарад", "совещан", "співбесід", "собеседован", "прийом "] },
];

const W = "a-zа-яіїєґё0-9'";
const JOINS = "and|also|then|і|й|та|а|ще|також|потім|и|да|еще|ещё|также|потом";
const hasStem = (text: string, stem: string): boolean => {
  const at = ` ${text} `.search(new RegExp(`(?<![${W}])${stem.trimEnd()}${stem.endsWith(" ") ? `(?![${W}])` : ""}`));
  return at >= 0;
};
const score = (text: string, stems: string[]): number => stems.filter((stem) => hasStem(text, stem)).length;

const normalise = (text: string): string => text.toLowerCase().replace(/[’ʼ`]/g, "'");
const capitalise = (text: string): string => (text === "" ? text : text.charAt(0).toUpperCase() + text.slice(1));
/** "And an interview" is called "Interview" in a plan. The last "а" is Cyrillic. */
export const planTitle = (text: string): string => capitalise(text.replace(/^(?:(?:and|і|й|та|и|а)\s+)?(?:(?:then|after\s+that|потім|потом|після\s+цього|после\s+этого)[,\s]+)?(?:(?:ще|еще|ещё)[,\s]+(?!раз))?(?:(?:мне|мені|нам|me),\s*)?(?:(?:an?|the)\s+)?(?=\S)/i, "").replace(/(?<=\S)\s+(?:is|are)$/, ""));

/** What the rules read: the text itself, or its gloss. */
const inEnglish = (text: string, language: Foreign | null): string => (language === null ? text : glossed(text, language).text);
/** A verb of a gloss, see languages/gloss.ts. In German it stands at the end: "den Müll rausbringen". */
const GLOSSED_VERB = /^qx|^(?!(?:.*\s)?(?:wants|that|if|when|maybe|is|was|because|went|booked|said|need to)\s).*\sqxx\S+$/;
const RUSSIAN_WORDS = /(?<![а-яіїєґё'])(?:что|как|это|надо|нужно|завтра\s+(?:утром|вечером)|напомни|и|или|если|был[аои]?|есть|его|её|ее|мне|меня|сегодня|вчера|после|утром|вечером|неделю|час(?:а|ов)?|день\s+рождения|купить|позвонить|забрать|сделать|деньги|пожалуйста|пять|шесть|семь|восемь|девять|десять|двадцать|тридцать|четыре)(?![а-яіїєґё'])/gi;
const UKRAINIAN_WORDS = /(?<![а-яіїєґё'])(?:що|як|це|треба|потрібно|нагадай|й|та|або|якщо|було|був|була|його|мені|мене|сьогодні|вчора|після|вранці|зранку|ввечері|тиждень|годин[аиу]|о|об|купити|подзвонити|забрати|зробити|гроші|будь\s+ласка)(?![а-яіїєґё'])/gi;
/** Ukrainian and Russian share most letters: the letters of one alphabet count double, common words settle the rest. An even mix is Ukrainian. */
export type Language = "en" | "uk" | "ru" | Foreign;
export const detectLanguage = (text: string, fallback: string): Language => {
  const foreign = foreignOf(text, fallback);
  if (foreign !== null) return foreign;
  const count = (pattern: RegExp): number => (text.match(pattern) ?? []).length;
  const cyrillic = count(/[а-яіїєґё]/gi);
  const latin = count(/[a-z]/gi);
  if (cyrillic === latin) return fallback.toLowerCase().startsWith("uk") ? "uk" : "en";
  if (latin > cyrillic) return "en";
  const more = 2 * count(/[ыэъё]/gi) + count(RUSSIAN_WORDS) - 2 * count(/[іїєґ]/gi) - count(UKRAINIAN_WORDS);
  // Nothing in the words tells: "к стоматологу, болит зуб" is in the language it was spoken in.
  return more > 0 || (more === 0 && fallback.toLowerCase().startsWith("ru")) ? "ru" : "uk";
};

const FILLER = new RegExp(`(?<![${W}])(?:um+|uh+|erm+|hmm+|you know|е-е+|ем+|ну от|коротше|короче|типу|так би мовити|значить|значит)(?![${W}]),?\\s*`, "gi");
/** Said about the saying, not about the plan: "I repeat once more", "нагадую". "Повторюю дієслова" is something to do. */
const AGAIN = "(?:i\\s+repeat|повтор(?:юю|яю)(?:\\s+(?:ще|еще|ещё)(?:\\s+раз)?|(?=\\s*[,:]))|(?:ще|еще|ещё)\\s+раз|нагадую|напоминаю)";
const OPENERS = new RegExp(`^(?:(?:ok(?:ay)?|ah|oh|ach\\s+ja|ах\\s+да|ой|ага|(?:а|не)(?=,)|блин|смотри|so|well|hey|hi|hello|please|привіт|привет|слухай|слушай|так|отже|ну|окей|ок|будь ласка|пожалуйста|коротше|короче|значить|значит|${AGAIN})(?:[\\s,:.]+|$))+`, "i");
/** "I have a birthday today": the plan is the birthday. */
const MINE = /^(?:(?:and|і|й|та|а|и|ще|ещё|еще)\s+)*(?:(?:у|в)\s+(?:мене|меня|нас)|i\s+have|i've\s+got|we\s+have)\s+(?!to\s)(?:є\s+|есть\s+)?/i;
/** For a model: from "Повторяю ще … Олену на роботу" it made "a repeated meeting with Olena". */
export const withoutTalk = (text: string): string => text.replace(OPENERS, "") || text;
/** "Need" with any gender. */
const NEED = "(?:треба|потріб(?:но|ен|на|ні)|надо|нужно|нуж(?:ен|на|ны|ни|но))";
/** "Маму на вокзал нужно": the same order, said at the end. In "зробити те, що треба" the word belongs to the sentence. */
const NEED_LAST = new RegExp(`(?<!(?:^|[\\s,])(?:не|що|шо|что|як|как|скільки|сколько|коли|когда|де|где|кому|якщо|если|все|всё|усе))[\\s,]+${NEED}(?:\\s+(?:буде|будет))?[.!?;,\\s]*$`, "i");
/** The rules left a piece of the talk in the name, and a model that has a cleaner one may give it. */
export const hasTalk = (name: string, language: Foreign | null = foreignOf(name)): boolean => talksIn(inEnglish(name, language));
const talksIn = (title: string): boolean => new RegExp(`(?<![${W}])(?:${AGAIN}|${NEED}|коротше|короче|значить|значит|кажд[а-яіїєґё]{1,3}|кож(?:ен|н[а-яіїєґё]{1,3})|remind)(?![${W}])`, "i").test(title);
const PLAN_WORD = "(?:нагадування|нагадувалку|завдання|задачу|подію|напоминание|событие)";
/** "Нагадай о 16", "о дев'ятій": this "о" belongs to the hour. In "напомни о 2 вещах" it means "about". */
const ABOUT = `об?(?!\\s+(?:\\d{1,2}(?!\\s+\\S+[ая]х)|(?:${ORDINAL})ь?ій))`;
/** A direct order to remind: wherever it stands, a new plan begins. */
const ORDER =
  "(?:please\\s+)?(?:remind\\s+me(?:\\s+(?:to|about|that))?|(?:create|add|set|make)\\s+(?:me\\s+)?(?:a\\s+|another\\s+|one\\s+more\\s+)?reminder(?:\\s+(?:to|about|that|for))?|don'?t\\s+forget(?:\\s+to)?)" +
  // "Завтра мне напомни…", and "мне напомнит завести": what a recogniser makes of it. "Оля мне напомнит" is about Olya, so only a day may stand before it.
  "|(?<=(?:^|[.,;!?]|завтра|сегодня|сьогодні|вранці|утром|ввечері|вечером)\\s*)(?:мені|мне)\\s+(?:нагадай(?:те)?|напомни(?:те)?|(?:напомнит|нагадає)(?=\\s+[а-яіїєґё'-]+(?:т[иь]|чь)(?:с[яь])?(?![а-яіїєґё'])))" +
  // "Сделай, чтобы…" before the order, and "наповни мені": "напомни мне" as a Ukrainian recogniser hears it.
  "|(?:будь\\s+ласка,?\\s+|пожалуйста,?\\s+)?(?:(?:зроби|сделай)(?:\\s+так)?,?\\s+(?:щоб[иы]?|чтобы?|шоб[иы]?)\\s+)?(?:наповни(?=\\s+мен[іи])|нагадай(?:те)?|нагадати|напомни(?:те)?|напомнить)(?:\\s+(?:мені|мне))?(?:\\s+(?:про|що|" + ABOUT + "|что))?" +
  `|(?:створи|додай|постав|зроби|запиши|создай|добавь|поставь|сделай|запиши)(?:\\s+(?:мені|мне))?(?:\\s+(?:ще|еще|ещё))?(?:\\s+(?:\\d|одне|одну|одно))?\\s+${PLAN_WORD}(?:\\s+(?:про|на|${ABOUT}))?` +
  `|не\\s+забу(?:дь(?:те)?)(?:\\s+(?:про|${ABOUT}))?`;
const TRIGGER = new RegExp(
  `^(?:(?:${JOINS})\\s+)*(?:${ORDER}` +
    "|(?:please\\s+)?(?:(?:i\\s+)?(?:need|have|want|must|should|gotta)(?:\\s+to)?|remember\\s+to|to-?do:?)" +
    "|(?:про\\s+|о\\s+)?(?:те|том),?\\s+(?:що|щоб|что|чтобы)" +
    `|(?:мені\\s+|мне\\s+)?(?:${NEED}|варто)(?:\\s+бы?(?=\\s))?(?:\\s+(?:буде|будет))?|(?:я\\s+)?(?:маю|мушу|хочу|должен|должна)|не\\s+заб(?:ути|уть|ыть)|запиши(?:\\s+(?:мені|мне))?|додай|добавь)(?:[\\s,:]+|$)`,
  "i",
);
const ORDER_ANYWHERE = new RegExp(`(?<![${W}])(?:${ORDER})(?![${W}])`, "gi");
/** "Make me a note about…" is said to the app. It is a note, not a thing to do. */
const NOTE_ORDER = /^(?:(?:please\s+)?(?:make|create|add|take|write)\s+(?:me\s+)?(?:a\s+)?(?:new\s+)?note|(?:будь ласка,?\s+)?(?:зроби|створи|додай|запиши|сделай|создай|добавь)(?:\s+(?:мені|мне))?(?:\s+(?:нову|новую))?\s+(?:нотатку|замітку|заметку|запис|запись))(?:\s+(?:about|that|to|про те,?\s+що|про|що|о том,?\s+что|о|что))?[\s,:]+/i;
const EVENT = ["поминан", "поминк", "похорон", "річниц", "годовщин", "весілл", "свадьб", "wedding", "funeral", "anniversary", "meeting", "appointment", "interview", "интервью", "інтерв'ю", "flight", "birthday", "party", "concert", "dinner with", "lunch with", "зустріч", "нарад", "прийом", "співбесід", "рейс", "день народження", "день рождения", "встреч", "совещан", "собеседован", "вечірк", "концерт", "вечеря з", "обід з",
  "тренуван", "трениров", "workout", "gym", "yoga", "стендап", "standup", "созвон", "мітинг", "митинг", "кол з", "call with", "дзвінок з", "звонок с", "поїзд", "поезд", "train to", "самолет", "літак", "батьківські збори", "собрание", "родительское собрание", "виступ", "выступлени", "лікар", "врач", "стоматолог", "dentist", "doctor", "стрижк", "haircut", "movie", "вистава", "спектакл", "обед с", "ужин с", "екзамен", "экзамен", "іспит", "exam"];
/** "Today's workout was great" happened already. */
const PAST = /(?<![а-яіїєґёa-z'])(?:був|була|було|були|был|была|было|были|was|were|had|went)(?![а-яіїєґёa-z'])/i;
/** "Ran 5 km in 28 minutes" tells how long it took. */
const DONE = /^(?:(?:i|we)\s+)?(?:ran|swam|rode|drove|slept|wrote|walked|cycled|hiked|jogged|finished|cleaned|cooked|worked)(?![a-z])/i;
const EN_VERBS = new Set(
  "buy call send pay book write email text finish check pick take bring clean fix order cancel renew prepare visit meet submit review schedule ask tell get make do go wash cook print sign read learn update plan pack water feed return drop turn wake start stop message reply invite reserve confirm collect find try add create complete move set".split(" "),
);
// Infinitives (-ти, -тися) and a few polite imperatives people dictate. Russian infinitives only from a list:
// their ending is also the Ukrainian "болить", "сидить", "десять".
const RU_VERBS = "разбуди(?:ть)?|розбуди(?:ти)?|набрать|купить|позвонить|перезвонить|забрать|отправить|написать|оплатить|заплатить|сделать|проверить|записаться|встретить(?:ся)?|приготовить|помыть|убрать|отнести|отвезти|взять|выбросить|погулять|покормить|полить|постирать|заказать|вернуть|починить|подготовить(?:ся)?|сходить|съездить|поехать|лечь|выпить|принять|закрыть|открыть|поздравить|найти|прочитать|посмотреть|скачать|выучить|помочь|спросить|договориться|выпустить|протестировать|забронировать|поменять|обновить|посетить|сдать|закончить|собрать|отдать|позаниматься";
const UK_VERB = new RegExp(`^(?:не\\s+)?(?:[а-яіїєґ'-]+(?:ти|тися|тись)|${RU_VERBS}|купи|подзвони|позвони|надішли|запиши|оплати|забери|перевір|проверь|напиши|зроби|сделай|замов)(?![а-яіїєґ'])`, "i");
const UK_NOT_VERBS = /^(?:діти|дети|пути|дві\s+третини|частоти|мати\s+(?:сказала|подзвонила)|гості|почти)(?![а-яіїєґ'])/i;
/** With a date beside it any Russian infinitive is a plan. */
const RU_INFINITIVE = /^(?!п'?ять|дев|дес|дв|тр|опять|есть)[а-яё]{2,}(?:[аяеиуыо]ть(?:ся)?|чь|сти)(?![а-яіїєґ'])/i;

const stripTrigger = (text: string): { text: string; triggered: boolean } => {
  let rest = text.replace(OPENERS, "").trim();
  let triggered = false;
  for (let match = TRIGGER.exec(rest); match !== null; match = TRIGGER.exec(rest)) {
    triggered = true;
    rest = rest.slice(match[0].length).replace(OPENERS, "").trim();
  }
  if (NEED_LAST.test(rest)) return { text: rest.replace(NEED_LAST, "").trim(), triggered: true };
  return { text: rest, triggered };
};

export const startsWithVerb = (text: string, language: Foreign | null = foreignOf(text)): boolean => {
  const clean = normalise(inEnglish(text, language)).replace(new RegExp(`^(?:${JOINS})\\s+`, "i"), "").trim();
  if (GLOSSED_VERB.test(clean)) return true;
  if (EN_VERBS.has(clean.split(/[\s,.!]/)[0] ?? "")) return true;
  return UK_VERB.test(clean) && !UK_NOT_VERBS.test(clean);
};

/** Words with the ending of an infinitive that are things: "завтра після роботи", "завтра звіти". */
const THINGS = /^(?:діти|мати|звіти|візити|квіти|роботи|хати|кімнати|лопати|плати|оплати|зарплати|витрати|втрати|результати|автомати|формати|адвокати|чати|квадрати|сертифікати|банкомати|халати|кандидати|салати|солдати|аромати|ліміти|кредити|депозити|маршрути|інститути|хвороти|свят[аи]|тести|листи|пости|гості|мости|частоти|квоти|турботи|нагороти|коти|торти|борти|сорти|старти|карти|жарти|почти|пути|дети|гости|сети|кости|части|области|новости|скорости|п'яти|дев'яти|десяти|пяти|девяти|шести)$/i;
const ANY_UK_VERB = new RegExp(`(?<![${W}])(?:[а-яіїєґ'-]{2,}(?:[аяиіїуо]ти|сти|зти|гти|рти|тися|тись)|${RU_VERBS})(?![${W}])`, "gi");
/** "Йдуть" and "болить" end like a Russian infinitive, so this one is only for a Russian sentence. */
const ANY_RU_VERB = new RegExp(`(?<![${W}])(?!(?:опять|пять|шесть|девять|десять|есть|чуть|мать|печать|кровать|путь|суть)(?![${W}]))[а-яё]{2,}(?:[аяеиуыо]ть(?:ся)?|сти)(?![${W}])`, "gi");
/** In English a verb looks like a thing ("a book", "the order"), so only a place or a person may stand before it: "at school bring the money". */
const EN_PLACE = /^(?:(?:in|at|to|on|for|from|with|before|after)\s+(?:(?:the|my|our|a)\s+)?[a-z'-]+\s+){1,2}/i;
/** "В школу принести гроші": the action is not the first word. For a sentence with a date ahead. */
const hasVerb = (title: string): boolean => {
  const clean = normalise(title);
  if (PAST.test(clean) || /(?<![а-яіїєґё'])(?:буд[а-яіїєґё]+|не)(?![а-яіїєґё'])/.test(clean)) return false;
  const verbs = [...(clean.match(ANY_UK_VERB) ?? []), ...(detectLanguage(clean, "uk") === "ru" ? (clean.match(ANY_RU_VERB) ?? []) : [])];
  // "Думаю, що варто зробити…" is a thought: what stands before the action is short and joins nothing.
  const isNear = (verb: string): boolean => {
    const before = clean.slice(0, clean.indexOf(verb)).split(/[^\p{L}'-]+/u).filter((word) => word !== "");
    return before.length <= 4 && !before.some((word) => /^(?:що|щоб|чи|бо|якщо|якби|як|або|что|чтобы|если|как|или)$/.test(word));
  };
  // "Per Marco comprare un regalo"
  const glossedAt = clean.split(/\s+/).findIndex((word) => word.startsWith("qx"));
  if (glossedAt >= 0 && glossedAt < 6 && !NOT_YET.test(clean)) return true;
  return verbs.some((verb) => !THINGS.test(verb) && isNear(verb)) || startsWithVerb(clean.replace(EN_PLACE, ""));
};

const NOT_YET = /(?<!\p{L})(?:wants to|maybe|if|that|when|he said)(?!\p{L})/u;
const PREPOSITION = /^(?:в|у|во|на|до|к|ко|з|із|зі|с|со|від|от|для|по|через|після|после|перед|біля|возле)$/;
/** Words that say whose plan it is, or that it is not one yet: "хоче", "їде", "обіцяли", "можливо". An adverb or a thing before the action says neither. */
const OTHERS = /^(?:можливо|може|мабуть|возможно|может|наверное|.*(?:є|[уюаяиі]ть|їть|[её]т|ит|[аиіуяе]л[аио]?|[аиіуя]в|че|де|чу|жу|шу|лю))$/;
/** "Oleh wants to buy a car", "maybe I can help": an action that somebody else takes, or that nobody has decided on. */
const isOthers = (title: string): boolean => {
  const clean = normalise(title);
  if (startsWithVerb(clean)) return false;
  if (/(?:^|\s)qx/.test(clean)) return NOT_YET.test(clean);
  const verb = (clean.match(ANY_UK_VERB) ?? clean.match(ANY_RU_VERB) ?? []).find((word) => !THINGS.test(word));
  const before = (verb === undefined ? "" : clean.slice(0, clean.indexOf(verb))).split(/[^\p{L}'-]+/u).filter((word) => word !== "");
  // What a preposition leads is a place or a person of the plan: "в школу принести".
  const free = before.filter((word, at) => !PREPOSITION.test(word) && !PREPOSITION.test(before[at - 1] ?? ""));
  return free.length > 0 && (before.length > 4 || free.some((word) => OTHERS.test(word)));
};
/** A piece of a date that the rules left in the name: "на 16", "and a quarter". */
const UNREAD = new RegExp(`(?<![${W}])(?:(?:на|о|об|в|у|at|for)\\s+\\d{1,2}(?=\\s*$)|(?:and\\s+a|з|із|і|й|с|и)\\s+(?:quarter|чверт\\S+|четверт\\S+)(?![${W}])|^чверть(?![${W}])|(?<![${W}])(?:з|із|с|від|от|from)\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:до|по|to|till|until)(?![${W}]))`, "i");

const SENTENCE = /(?<=[!?;])\s+|(?<=[^\d]\.)\s+|(?<=\d\.)\s+(?=[A-ZА-ЯІЇЄҐ])|\n+/;
const CONNECTOR = /,?\s+(?:and then|and also|after that|then|а також|а ще|і ще|та ще|а потім|і потім|потім|після цього|а также|а потом|и потом|потом|после этого)\s+/i;
const JOINER = /,\s+(?:and\s+|і\s+|й\s+|та\s+|а\s+|и\s+)?|\s+(?:and|і|й|та|а(?!\s+не\s+(?!забу))|и)\s+/gi;

const TO_ME = /^(?:мне|мені|нам|me|i)$/i;
/** "On Wednesday before lunch pick up the parcel": what is done begins after these words. */
const PART_FIRST = /^(?:до|к|before)\s+(?:обеда|обіду|вечера|вечора|lunch|noon|evening)\s+/i;
/** "Buy milk tomorrow and call mom on friday" is two plans: split only where both sides stand alone. */
const splitJoined = (segment: string, now: Date): string[] => {
  const stands = (part: string) => {
    const { text, triggered } = stripTrigger(part);
    return triggered || startsWithVerb(parseDate(text, now).rest || text);
  };
  const startsWithDate = (part: string) => {
    const first = parseDate(part, now).matched.map((phrase) => part.indexOf(phrase)).filter((at) => at >= 0);
    return first.length > 0 && Math.min(...first) === 0;
  };
  const joints = [...segment.matchAll(JOINER)].map((joint) => ({ left: segment.slice(0, joint.index), right: segment.slice(joint.index + joint[0].length) }));
  const dated = joints.filter(({ left, right }) => {
    const plan = parseDate(right, now);
    const first = parseDate(left, now);
    // "Maybe on Saturday, at five …": a day alone is no plan, the hour after the comma is its hour.
    // "Then in the evening, at seven, …" as well: "then" plans nothing.
    return first.dueAt !== null && first.rest.replace(LEAD, "").replace(TO_ME, "") !== "" && plan.dueAt !== null && plan.rest !== "";
  });
  // WHY: in "buy milk and bread, and on friday call mom" both sides of the first "and" hold a date too,
  // so the joint where a new plan really begins must win over the first one.
  const best = joints.find(({ left, right }) => stands(left) && stands(right)) ?? dated.find(({ right }) => startsWithDate(right)) ?? dated[0];
  return best === undefined ? [segment] : [...splitJoined(best.left, now), ...splitJoined(best.right, now)];
};

const THEN_FIRST = /^(?:(?:and|ну|і|й|та|и|а)\s+)?(?:then|after\s+that|потім|потом|після\s+цього|после\s+этого)(?=[\s,])/i;
const LEAD = new RegExp(`^(?:[\\s,]+|(?:${JOINS})(?=\\s|$))+`, "i");
const JOINED = new RegExp(`(?:,|(?<![${W}])(?:${JOINS}))\\s*$`, "i");
/** "Call Ann so that tomorrow…": the date belongs to what follows, the sentence is not over. */
const UNFINISHED = /(?:^|\s)(?:щоб|що|коли|якщо|бо|чтобы|что|когда|если|to|that|when|if|because)\s*$/i;

const YESTERDAY = /^(?:(?:і|й|та|а|и|and|so)\s+)?(?:вчора|учора|позавчора|вчера|позавчера|yesterday|last\s+(?:night|week))(?!\p{L})/iu;

/** What goes on after an hour and belongs to the same plan: "at nine in the office", "о дев'ятій з Іваном". */
const GOES_ON = /^(?:in|at|on|with|to|from|for|by|near|and|until|till|is|will|в|у|на|з|із|зі|с|со|до|від|от|біля|возле|для|про|по|та|і|й|и|буд\p{L}*|при\p{L}*)(?!\p{L})/iu;
/**
 * Speech has no full stops: "tonight remind me to … tomorrow remind me to … and in 3 days …" arrives as one sentence.
 * A new plan begins where a second date or an order to remind meets a plan that is already complete.
 */
const splitSpeech = (segment: string, now: Date): string[] => {
  // "Yesterday I talked to Bob tomorrow call Alice": the story ends where the first day ahead is named.
  if (YESTERDAY.test(segment)) {
    const ahead = dateSpans(segment, now).find(({ from, hasDay }) => hasDay && from > 0);
    // "Yesterday Pasha said that the car will be ready on Monday": the day belongs to what was said.
    if (ahead !== undefined && !/(?<!\p{L})(?:що|что|that)(?!\p{L})/iu.test(segment.slice(0, ahead.from)) && parseDate(segment.slice(ahead.from), now).rest !== "") return [segment.slice(0, ahead.from).replace(JOINED, "").trim(), ...splitSpeech(segment.slice(ahead.from), now)];
  }
  const dates = dateSpans(segment, now);
  const orders = [...segment.matchAll(ORDER_ANYWHERE)].map((match) => ({ from: match.index, to: match.index + match[0].length }));
  const marks = [...dates.map((span) => ({ ...span, isOrder: false })), ...orders.map((span) => ({ ...span, hasDay: false, hasTime: false, isOrder: true }))].sort((a, b) => a.from - b.from);
  if (marks.length < 2) return [segment];
  const bare = dates.reduce((text, { from, to }) => text.slice(0, from) + " ".repeat(to - from) + text.slice(to), segment);
  /** What is planned between two places, without dates, orders, joining words and the mark that ends the sentence: "… on Saturday evening." ends with its date. */
  const content = (from: number, to: number): string => stripTrigger(bare.slice(from, to).replace(LEAD, "")).text.replace(LEAD, "").replace(JOINED, "").replace(/[\s.!?…]+$/, "");
  const cuts = [0];
  const hours = marks.filter((mark) => mark.hasTime);
  const lastHour = hours[hours.length - 1];
  /** "Standup at nine, call at eleven": every hour stands after its plan. */
  const isAfter = hours.length > 1 && lastHour !== undefined && content(lastHour.to, segment.length) === "" && content(0, hours[0]?.from ?? 0) !== "";
  let start = 0;
  let hasDay = false;
  let hasTime = false;
  const begin = (at: number, day: boolean, time: boolean): void => {
    if (at > start) cuts.push(at);
    start = at;
    hasDay = day;
    hasTime = time;
  };
  for (const [index, mark] of marks.entries()) {
    const said = content(start, mark.from);
    // "The 3 pm call on Friday": an article plans nothing.
    const isOpen = said === "" || /^(?:the|an?|my|our|your|this|that)$/i.test(said) || UNFINISHED.test(segment.slice(start, mark.from));
    if (mark.isOrder) {
      if (!isOpen) begin(mark.from, false, false);
      continue;
    }
    const next = marks[index + 1];
    const isOrdered = next?.isOrder === true && content(mark.to, next.from) === "";
    const after = content(mark.to, next === undefined || isOrdered ? segment.length : next.from);
    const fits = !(hasDay && mark.hasDay) && !(hasTime && mark.hasTime);
    const isNew = isOrdered || startsWithVerb(after.replace(PART_FIRST, "")) || EVENT.some((stem) => normalise(after).startsWith(stem));
    if (isOpen || after === "") {
      hasDay ||= mark.hasDay;
      hasTime ||= mark.hasTime;
    } else if ((JOINED.test(segment.slice(start, mark.from)) && (hasDay || hasTime || startsWithVerb(said))) || (!fits && isNew)) {
      begin(mark.from, mark.hasDay, mark.hasTime);
    } else if (isNew && mark.hasDay && startsWithVerb(said) && content(start, marks.find(({ from }) => from >= start)?.from ?? start) === "") {
      // "In the evening at seven call mom on Wednesday pick up the parcel": the first plan began with its date, so does the second.
      begin(mark.from, mark.hasDay, mark.hasTime);
    } else if (isAfter && mark.hasTime && !GOES_ON.test(after)) {
      begin(mark.to, false, false);
    } else if (hasTime && mark.hasTime && !isAfter) {
      // The second hour is never a part of the first plan.
      begin(mark.from, mark.hasDay, mark.hasTime);
    } else if (isNew && (isOrdered || marks.slice(index + 1).some((other) => other.hasDay || (mark.hasTime && other.hasTime)))) {
      begin(mark.to, false, false);
    } else {
      hasDay ||= mark.hasDay;
      hasTime ||= mark.hasTime;
    }
  }
  return cuts.map((from, index) => segment.slice(from, cuts[index + 1]).replace(JOINED, "").trim()).filter((part) => part !== "");
};

const splitClauses = (segment: string, now: Date): string[] => splitSpeech(segment, now).flatMap((part) => splitJoined(part, now));

/** Speech is often cut off in the middle: "milk, bread, and". */
const dropTail = (text: string): string => text.replace(/[.!?;,\s]+$/, "").replace(/[,\s]+(?:and|or|і|й|та|або|а|и|или)$/i, "").trim();

const DANGLING = /(?:^|[,\s]+)(?:and|or|but|on|at|in|to|for|the|a|by|with|і|й|та|або|а|але|о|об|в|у|на|до|з|із|для|про|щоб)$/i;
/** "buy milk, bread, and on friday at": the last plan was never said, so its loose words must not become an item. */
const dropCutOff = (sentence: string, now: Date): string => {
  const bare = (text: string): string => {
    let rest = text.replace(/[.!?;,…\s]+$/, "");
    while (DANGLING.test(rest)) rest = rest.replace(DANGLING, "").replace(/[,\s]+$/, "");
    return rest;
  };
  const rest = bare(sentence);
  const loose = sentence.slice(rest.length);
  if (!/[^.!?;,…\s]/.test(loose)) return sentence;
  const last = [...rest.matchAll(JOINER)].pop();
  const tail = last === undefined ? null : parseDate(rest.slice(last.index + last[0].length), now);
  if (last !== undefined && tail !== null && tail.dueAt !== null && bare(tail.rest) === "") return bare(rest.slice(0, last.index));
  // "Turn the lights on" is complete; only a joining word at the end proves that something was cut.
  return /(?:^|[\s,])(?:and|or|but|і|й|та|або|а|але)(?=[\s,]|$)/i.test(loose) ? rest : sentence;
};

/** "Tomorrow there will be a check of the meters": the words before what will be. */
const WILL_BE = /^(?:(?:там\s+)?буд(?:е|уть)|будет|будут|there\s+(?:is|will\s+be)|(?:it\s+)?(?:is|will(?:\s+be)?)|it'?s|there'?s|обіцяють|обещают|передають|передают)\s+(?:(?:a|an|the)\s+)?/i;
const STARTS = /^(?:початок|начало|start(?:s|ing)?|it\s+(?:starts|begins)|begins|beginning)$/i;
/** Weather, a day off, "a hard day": it comes by itself, there is nothing to do. Whole titles, so a greenhouse ("теплиця") and hot yoga are not weather. */
const BY_ITSELF = new RegExp(`^(?:[${W}]+\\s+)?(?:дощ(?:і|ик|ить|итиме)?|дожд(?:ь|и|ик|ливо)|сніг(?:опад)?|снег(?:опад)?|мороз(?:и|но)?|гроз[аи]|(?:силь\\S+\\s+)?віт(?:ер|ряно)|вет(?:ер|рено)|спека|спекотно|жар(?:а|ко)|холодно|тепло|хмарно|облачно|сонячно|солнечно|туман(?:но)?|ожеледь|гололед|погода|rain(?:s|y|ing)?|snow(?:s|y|ing)?|sunny|cloudy|windy|stormy?|cold|warm|hot|fog(?:gy)?|weather|вихідн(?:ий|і)|выходн(?:ой|ые)|day\\s+off|holiday|день|day)(?:\\s+(?:мінус|минус|minus|плюс|plus|до|to|і|й|та|и|and|with|з|із|с)\\s.*)?$`, "i");
/** Nothing to do about it, whether the rules or a model have made a plan of it. */
export const comesByItself = (title: string, language: Foreign | null = foreignOf(title)): boolean => isByItself(inEnglish(title, language));
const isByItself = (title: string): boolean => !startsWithVerb(title) && BY_ITSELF.test(title.replace(WILL_BE, "")) && !/народжен|рожден|birth/i.test(title);
/**
 * "The day after tomorrow remind me not to feed the cat tonight" names two days for one plan. The first one is its date, the other stays in its name
 * with its hour, and the person is asked. WHY: a mix of both rang at an hour that nobody had said for that day.
 */
const twoDays = (text: string, now: Date): ParsedDate | null => {
  const [first, second] = dateSpans(text, now).filter(({ hasDay }) => hasDay);
  if (first === undefined || second === undefined) return null;
  const [date, other] = [parseDate(text.slice(first.from, first.to), now), parseDate(text.slice(second.from, second.to), now)];
  if (date.dueAt === null || other.dueAt === null || date.repeat !== null || other.repeat !== null || isSameDay(date.dueAt, other.dueAt)) return null;
  return { ...date, rest: `${text.slice(0, first.from)} ${text.slice(first.to)}`.replace(/\s{2,}/g, " ").replace(/^[\s,.:;–-]+/, "").trim(), isGuess: true };
};
/** "To check whether it sells, because there will be…": the reason and the talk after it are not the name of a plan. Only a name that is too long for a row loses them. */
const LONG_NAME = 45;
const REASON = /,?\s+(?:бо|тому\s+що|оскільки|адже|потому\s+что|так\s+как|поскольку|ведь|because|since|cause)\s/i;
/** A long talk without full stops: a wish begins a piece of its own, or the plan is lost among the words before it. */
const TALK = 40;
const ASIDE = new RegExp(`\\s+(?=(?:(?:(?:до\\s+речі|кстати|by\\s+the\\s+way|which\\s+means|тому|поэтому|so|oh\\s+and)\\s+)?(?:(?:мені|мне|i)\\s+)?(?:${NEED}|need\\s+to|have\\s+to)|(?:(?:і|и|and)\\s+)?(?:(?:ще|ещё|еще)\\s+)?не\\s+забу(?:ти|ть))(?![${W}]))`, "i");
const splitTalk = (sentence: string, now: Date): string[] => {
  if (sentence.split(/\s+/).length < TALK) return [sentence];
  // "In two days I need to…", "about that I need to…": the wish goes on from the words before it.
  return sentence.split(ASIDE).reduce<string[]>((pieces, piece) => {
    const last = pieces[pieces.length - 1];
    const isOpen = last !== undefined && (UNFINISHED.test(last) || dateSpans(last, now).at(-1)?.to === last.length);
    return isOpen ? [...pieces.slice(0, -1), `${last} ${piece}`] : [...pieces, piece];
  }, []);
};
const withoutReason = (title: string): string => {
  const at = title.length > LONG_NAME ? title.search(REASON) : -1;
  return at < 10 ? title : dropTail(title.slice(0, at));
};
/** The date stands far behind the first words of a long talk: it may belong to something else that was said in between. */
const isFarFrom = (name: string, segment: string, [first = ""]: readonly string[]): boolean => name.length > 90 && segment.toLowerCase().indexOf(first.toLowerCase()) > 60;
const toItem = (segment: string, now: Date): StructureItem | null => {
  const noted = segment.replace(OPENERS, "").trim();
  const isNote = NOTE_ORDER.test(noted);
  const { text, triggered } = stripTrigger(noted.replace(NOTE_ORDER, "").replace(MINE, ""));
  const length = readLength(text.replace(WHICH_REPEATS, "$1"));
  const said = twoDays(length.rest, now) ?? parseDate(length.rest, now);
  // "Call Bob today at 7" said at ten: the morning is over, so it is the evening. A story ("today at 9 I met Oleh") stays a story.
  const later = said.dueAt === null && said.matched.length === 0 ? parseDate(`${length.rest} ввечері`, now) : said;
  const isAsked = (rest: string): boolean => { const inner = stripTrigger(rest); return triggered || inner.triggered || startsWithVerb(inner.text); };
  const dated: ParsedDate = said.over !== undefined && isAsked(said.over.rest) ? said.over : later !== said && later.explicitTime && startsWithVerb(stripTrigger(later.rest).text) ? { ...later, isGuess: true } : said;
  // "Buy bread for 20 minutes" without a date is not a length of anything.
  const minutes = dated.explicitTime ? length.minutes : null;
  const date = minutes === null && length.minutes !== null ? parseDate(text, now) : dated;
  const inner = stripTrigger(date.rest.replace(MINE, ""));
  // "Remind me tomorrow to call": the date stood between the order and its "to".
  const whole = dropTail(triggered || inner.triggered ? inner.text.replace(/^to\s+/i, "") : inner.text);
  // Another hour that is left there belongs to something else: a name with a wrong time in it is worse than a short one.
  const second = date.explicitTime ? dateSpans(whole, now).find(({ from, hasHour }) => hasHour && from > 0) : undefined;
  const named = planTitle(withoutReason(second === undefined ? whole : dropTail(whole.slice(0, second.from))));
  // "Write down: the code of the door is 4512" is kept in the note, there is nothing to do.
  if (/^запиши[\s:,]/i.test(noted) && date.dueAt === null && !startsWithVerb(named)) return null;
  if (named === "" || IS_STATE.test(named) || isOnlyCorrection(named) || (!triggered && !inner.triggered && comesByItself(named))) return null;
  const title = date.dueAt === null ? named : planTitle(named.replace(WILL_BE, ""));
  if (title === "") return null;
  const lower = normalise(title);
  const isAhead = date.dueAt !== null && (date.repeat !== null || date.dueAt.getTime() >= startOfDay(now).getTime() + (date.allDay ? DAY : 0));
  const isAction = triggered || inner.triggered || startsWithVerb(title) || (date.dueAt !== null && RU_INFINITIVE.test(title));
  const isEvent = EVENT.some((stem) => hasStem(lower, stem)) && date.dueAt !== null && (date.explicitTime || !PAST.test(lower));
  // "I'm not going to the party on Saturday", "the call on Friday is cancelled": nothing to remind of.
  // "Tomorrow at six tell Olha that I'm not coming" is a plan to tell her, as long as the date is not a part of what is told.
  const [order = ""] = noted.split(/[,\s]+(?:що|что|that|якщо|если|if)\s/i);
  const off = date.dueAt === null ? null : readOff(withoutReason(dropTail(parseDate(isAction && parseDate(order, now).dueAt !== null ? order : noted, now).rest)));
  const isTold = triggered || inner.triggered;
  if (off === "off" && !isTold && (!startsWithVerb(title) || /^\S+\s+(?:is|are|was|were|has|will)\s/i.test(title))) return null;
  const story = date.dueAt === null || date.repeat !== null || isAction ? null : readStory(title, date.matched);
  if (story !== null && !story.isPlanned && (!isEvent || story.isFirst)) return null;
  // "The shop works from nine to twenty" are its hours, and nobody has to be there.
  if (!isAction && date.dueAt !== null && minutes !== null && OPEN_HOURS.test(title)) return null;
  const isSure = isAction || isEvent || (date.dueAt !== null && date.explicitTime) || (isAhead && hasVerb(title));
  // "Today was a good day" names a date but plans nothing. A day ahead that the rules make nothing of is asked about: a plan with a date never goes silently.
  if (!isSure && (!isAhead || PAST.test(lower) || dateSpans(title, now).some(({ from, to }) => from === 0 && to === title.length) || !dateSpans(text, now).some(({ hasDay, hasHour }) => hasDay || hasHour))) return null;
  const isDoubtful = !isSure || (off !== null && !isTold) || story !== null || date.isGuess || isOnlyDate(title, now) || (date.dueAt !== null && (isMaybe(title) || DONE.test(title) || UNSURE_RANGE.test(segment) || (!isAction && isOthers(title)) || UNREAD.test(title) || hasDistance(title) || isFarFrom(whole, segment, date.matched)));
  // A long story that happens to begin with a verb is not a plan; a reminder that was asked for is never dropped for its length.
  const isLong = title.length > 160;
  if (isLong && (isNote || (!triggered && !inner.triggered && date.dueAt === null))) return null;
  const kind: ItemKind = (isEvent && !isAction) || minutes !== null ? "event" : date.dueAt !== null && !date.allDay ? "reminder" : "task";
  return {
    kind,
    quote: segment,
    title: title.length > 90 ? cut(title, 80) : title,
    dueAt: date.dueAt === null ? null : toOffsetIso(date.dueAt),
    allDay: date.allDay,
    repeat: date.repeat,
    ...(minutes === null ? {} : { minutes }),
    ...(isDoubtful ? { isDoubtful } : {}),
    ...(!isSure && !date.isGuess && !isOthers(title) ? { isUnknown: true } : {}),
  };
};

/** "See what is charged every month": the repeat belongs to what is charged, not to the plan. */
const WHICH_REPEATS = new RegExp(`((?:^|\\s)(?:что|що|котор\\S*|which|what)\\s[^.!?]*?)\\s+(?:кажд\\S+|кожн\\S+|every)\\s+(?:день|дня|недел\\S*|тиж\\S*|месяц\\S*|місяц\\S*|day|week|month)(?![${W}])`, "i");
/** "I leave at 6:40, up at four": before a morning departure four is the morning too, not the afternoon. */
const GETS_READY = /^(?:выехать|выезжать|выйти|встать|виїхати|виїжджати|вийти|встати|leave|get up|wake up)(?!\p{L})/iu;
/** "I am busy", "it is there": how things are on that day, and nothing to do. "He arrives" is asked about. */
const IS_STATE = new RegExp(`^(?:я|ты|ти|он|она|оно|они|мы|він|вона|воно|вони|ми|i|it|he|she|they|we)(?:'m|'s|'re)?\\s+(?:(?:там|тут|уже|вже|ещё|еще|ще|буду|будет|буде|am|is|are|will\\s+be)\\s+)*(?:лежит|лежить|занят[аы]?|зайнят[ийаі]+|свобод[а-яё]+|вільн[а-яії]+|busy|free|there|here)[.!]?$`, "i");
const OPEN_HOURS = new RegExp(`(?<![${W}])(?:працю(?:є|ють)|работа(?:ет|ют)|відкрит\\S*|открыт\\S*|(?:is|are)\\s+open|opens?|opening\\s+hours|works)(?![${W}])`, "i");
const LIST_VERB = new RegExp(`(?<![${W}])(buy|get|pick up|grab|order|купити|придбати|замовити|взяти)\\s+(.+)$`, "i");

/** Words of a text that did not get into its rest: the date, wherever it stood. */
const wordsLeftOut = (text: string, rest: string): string => {
  const plain = (word: string): string => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const kept = rest.split(/\s+/).map(plain).filter((word) => word !== "");
  return text.split(/\s+/).filter((word) => { if (plain(word) !== kept[0]) return plain(word) !== ""; kept.shift(); return false; }).join(" ").replace(/[.,;:!?]+$/, "");
};
/** "Buy milk, bread and eggs tomorrow" becomes "Buy tomorrow:" and a checklist; anything shorter than three things stays a sentence. */
const asChecklist = (spoken: string, now: Date): string | null => {
  const text = stripTrigger(dropCutOff(spoken, now)).text;
  const { rest } = parseDate(text, now);
  const match = LIST_VERB.exec(dropTail(rest));
  if (match === null) return null;
  const things = (match[2] ?? "").split(/,\s*(?:and\s+|і\s+|й\s+|та\s+)?|\s+(?:and|і|й|та)\s+/i).map((thing) => thing.trim()).filter((thing) => thing !== "");
  if (things.length < 3 || things.some((thing) => thing.split(/\s+/).length > 4 || startsWithVerb(thing) || parseDate(thing, now).dueAt !== null)) return null;
  const head = [rest.slice(0, match.index).trim(), (match[1] ?? "").toLowerCase(), wordsLeftOut(text, rest)].filter((part) => part !== "").join(" ");
  return `${capitalise(head)}:\n${things.map((thing) => `- [ ] ${capitalise(thing)}`).join("\n")}`;
};

const cut = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const short = text.slice(0, max);
  const space = short.lastIndexOf(" ");
  return `${short.slice(0, space > max / 2 ? space : max).replace(/[\s,;:.\-–]+$/, "")}…`;
};

type AppLanguage = "en" | "uk" | Foreign;
const SUGGESTED: Record<Exclude<Topic, "todo">, Record<"en" | "uk", string>> = {
  shopping: { en: "Shopping", uk: "Покупки" }, work: { en: "Work", uk: "Робота" }, ideas: { en: "Ideas", uk: "Ідеї" }, personal: { en: "Personal", uk: "Особисте" },
};
const suggested = (topic: Exclude<Topic, "todo">, language: AppLanguage): string =>
  language === "en" || language === "uk" ? SUGGESTED[topic][language] : capitalise(wordsOf(language).folders[topic][0] ?? "");
type Place = { folderId: string | null; newFolderName: string | null };
const inFolder = (folderId: string | null): Place => ({ folderId, newFolderName: null });
/** One of the starting folders: a small model puts a note there when nothing fits. */
export const isStartingFolder = (name: string): boolean => Object.values(FOLDER_NAMES).flat().includes(normalise(name).trim());

type Folders = StructureInput["folders"];
const folderOf = (topic: Topic, folders: Folders): string | null => folders.find((folder) => FOLDER_NAMES[topic].includes(normalise(folder.name)))?.id ?? null;
/** The folder that words of the text point at, or null when they say nothing. */
const folderByWords = (text: string, language: AppLanguage, folders: Folders): Place | null => {
  // A folder the user created and names out loud beats every guess.
  const known = Object.values(FOLDER_NAMES).flat();
  const named = folders.find((folder) => {
    const name = normalise(folder.name).trim();
    return name.length >= 3 && !known.includes(name) && hasStem(text, name.length > 5 ? name.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  });
  if (named !== undefined) return inFolder(named.id);
  const ranked = (Object.keys(FOLDER_STEMS) as (keyof typeof FOLDER_STEMS)[])
    .map((topic) => ({ topic, points: score(text, FOLDER_STEMS[topic]) * (topic === "ideas" ? 2 : 1) }))
    .sort((a, b) => b.points - a.points);
  const best = ranked[0];
  if (best !== undefined && best.points > 0) {
    const folder = folderOf(best.topic, folders);
    // WHY: the folder for this topic was deleted. Hiding a note about work in "Personal" looks like losing it, so it stays outside folders and the folder is offered again.
    return folder === null ? { folderId: null, newFolderName: suggested(best.topic, language) } : inFolder(folder);
  }
  return null;
};
/** Folders of the person are looked for in their own words, topics in both. */
const withGloss = (text: string, language: Foreign | null): string => normalise(language === null ? text : `${text}\n${glossed(text, language).text}`);
/** For "Tidy up", which keeps a note outside folders when nothing in it names one. */
export const saidFolder = (text: string, folders: Folders): string | null => folderByWords(withGloss(text, foreignOf(text)), "en", folders)?.folderId ?? null;
/** "Personal" and "To do" take a note about anything, so a note that fits one of them may still belong elsewhere. */
export const isCatchAll = (name: string): boolean => [...FOLDER_NAMES.personal, ...FOLDER_NAMES.todo].includes(normalise(name).trim());
/** The topic decides. "To do" is for a bare list of errands about nothing in particular: a story that happens to hold a plan is not one. `isErrands`: every sentence is something to do, and none is an event: a dinner with parents is life, not an errand. */
const pickFolder = (text: string, language: AppLanguage, { folders }: StructureInput, isErrands: boolean): Place =>
  folderByWords(text, language, folders) ?? inFolder(folderOf(isErrands ? "todo" : "personal", folders));

const pickTags = (raw: string, text: string, language: AppLanguage): string[] => {
  const hashtags = [...raw.matchAll(/#([\p{L}\p{N}_-]{2,30})/gu)].map((match) => (match[1] ?? "").toLowerCase());
  // Tags of the rules are never saved (services/pipeline.ts), only those that were asked for: no names for the four languages of languages/.
  const topics = language !== "en" && language !== "uk" ? [] : TAG_TOPICS.map((topic) => ({ name: topic[language], points: score(text, topic.stems) }))
    .filter((topic) => topic.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, 3)
    .map((topic) => topic.name);
  return [...new Set([...hashtags, ...topics])].slice(0, 6);
};

const LIST_HEAD = /^([^\n]*):[ \t]*\n(?=\s*[-*•]\s)/gm;

/** A title of the rules in the words of the person. */
const inOwnWords = (gloss: Gloss, title: string): string => { const { polish = (text: string) => text } = wordsOf(gloss.language); return capitalise(polish(restored(gloss, title))); };
/** Lines that begin small after the words were put back. */
const withCapitals = (text: string): string => text.replace(/(^|\] )(\p{Ll})/gmu, (_, lead: string, letter: string) => lead + letter.toUpperCase());

export const structureText = (input: StructureInput): StructureResult => {
  // The mark of an hour that was not heard stands in the way of every rule: it is taken off first and counts last.
  const result = structuredIn({ ...input, text: withoutMarks(input.text) }, input.text);
  return { ...result, items: doubtHours(result.items, unsureHours(input.text)) };
};
/** `written`: with the marks, the text of the note keeps them. */
const structuredIn = (input: StructureInput, written: string): StructureResult => {
  const foreign = foreignOf(input.text, input.locale);
  if (foreign === null) return structured(input, written, null);
  const said = input.text.normalize("NFC").trim();
  const isSpoken = !isFormatted(said, input.source);
  const gloss = glossed(isSpoken ? withoutFiller(said, foreign) : said, foreign);
  const result = structured({ ...input, text: gloss.text, locale: "en" }, said, foreign);
  return {
    ...result, title: inOwnWords(gloss, result.title), cleanText: isSpoken ? cleanFrom(written, cleaned(said, input, foreign)) : written.trim(),
    items: result.items.map((item) => ({ ...item, title: inOwnWords(gloss, item.title), ...(item.quote === undefined ? {} : { quote: quoted(gloss, item.quote) }) })),
  };
};
const isFormatted = (raw: string, source: NoteSource): boolean => /^\s*[-*•]\s/m.test(raw) || source === "image" || source === "share";
/** Speech that stops at a comma still ends with a full stop: "leche y pan," is "leche y pan.", not "leche y pan,.". */
const withStop = (text: string): string => (/[.!?…:]$/.test(text) ? text : `${text.replace(/[\s,;]+$/, "")}.`);
/** The same as at the end of `structured`, in a language that is not written with the letters of these rules only. */
const cleaned = (said: string, { source, now }: StructureInput, language: Foreign): string =>
  said.split("\n").map((line) => {
    const text = withoutFiller(line, language).replace(/[ \t]{2,}/g, " ").trim();
    if (text === "") return "";
    const gloss = glossed(text, language);
    const checklist = text.split(SENTENCE).length === 1 ? asChecklist(gloss.text, now) : null;
    if (checklist !== null) return withCapitals(restored(gloss, checklist));
    const ended = source === "voice" ? withStop(text) : text;
    return ended.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase());
  }).join("\n");
/** `own` and `foreign`: what the person has said, when the text is its gloss. */
const structured = (input: StructureInput, own: string, foreign: Foreign | null): StructureResult => {
  const raw = input.text.trim();
  const written = own.trim();
  const language = foreign ?? detectLanguage(raw, input.locale);
  // The rules know tags in the two languages of the app.
  const names = foreign ?? (language === "en" ? "en" : "uk");
  const isUserFormatted = isFormatted(raw, input.source);
  const tidyRaw = isUserFormatted ? raw : raw.replace(FILLER, "").replace(/[ \t]{2,}/g, " ").trim();

  // What the person took back is not in the plans, only in the text of the note.
  const { text: meant, doubts } = isUserFormatted ? { text: tidyRaw, doubts: [] } : settle(tidyRaw, input.now);
  const sentences = tidyRaw.split(SENTENCE).map((part) => part.trim()).filter((part) => part !== "");
  // "Купити:" above boxes only names the list, and the things are in the boxes. With a day in it, it is a plan for them.
  const lines = meant.replace(LIST_HEAD, (all: string, head: string) => (parseDate(head, input.now).dueAt === null ? "" : all)).split(SENTENCE).map((part) => part.trim()).filter((part) => part !== "");
  const plannable = input.source === "image" ? lines.filter((line) => line.length < 120) : lines;
  /** What stands under a heading with a day: "Buy tomorrow:" alone does not say what. */
  const listed = new Map([...tidyRaw.matchAll(/^([^\n]*:)[ \t]*\n((?:\s*[-*•]\s[^\n]*(?:\n|$))+)/gm)].map(([, head = "", list = ""]) => [head.trim(), list.split("\n").map((line) => line.replace(/^\s*[-*•]\s(?:\[[ xXхХ]\]\s)?/, "").trim()).filter((line) => line !== "")]));
  const items: StructureItem[] = [];
  let firstPlan: StructureItem | undefined;
  let hasTale = false;
  /** Days of what was called off: no plans, and still the days go in order. */
  const named: Pick<StructureItem, "dueAt" | "repeat">[] = [];
  /** `day`: named before the lead that has cut this piece off its sentence. */
  const queue: { line: string; index: number; day?: string | null }[] = plannable.map((line, index) => ({ line, index }));
  // "Tomorrow at ten the call. Then in the evening mom": the evening of tomorrow, also after a full stop.
  let lastNamed: string | null = null;
  for (let at = 0; at < queue.length; at += 1) {
    const { line, index, day: given = null } = queue[at] ?? { line: "", index: 0 };
    const before = given ?? (THEN_FIRST.test(line) ? lastNamed : null);
    lastNamed = lastDay(line, input.now) ?? lastNamed;
    const ahead = readAhead(line, input.now);
    const event = items.at(-1);
    // "Tomorrow at two remind me to print it an hour before": in front stands the date of the order, not another plan.
    const front = ahead === null ? null : parseDate(ahead.before, input.now);
    if (ahead !== null && front !== null && front.dueAt !== null && /\p{L}/u.test(front.rest)) {
      queue.splice(at + 1, 0, { line: ahead.before, index }, { line: line.slice(ahead.before.length).trim(), index });
      continue;
    }
    if (ahead !== null && ahead.before === "" && event?.dueAt != null) {
      const due = new Date(Date.parse(event.dueAt) - (event.allDay ? 0 : ahead.minutes * 60_000));
      // The event has no hour yet, so nobody knows when "half an hour before" is: the person says it.
      items.push({ kind: event.allDay ? "task" : "reminder", title: planTitle(ahead.title), dueAt: toOffsetIso(due), allDay: event.allDay, repeat: event.repeat, quote: line, ...(event.allDay || due <= input.now ? { isDoubtful: true } : {}) });
      continue;
    }
    const { minutes: lead, rest: whole, next, isAhead } = readLead(line, input.now);
    if (next !== undefined) queue.splice(at + 1, 0, { line: next, index, day: lastDay(whole, input.now) ?? before });
    const spoken = spellHours(spellRanges(whole, input.now), input.now);
    const from = items.length;
    const { text: sentence, lists, doubts: unknown } = foldRepeats(input.source === "voice" ? dropCutOff(spoken, input.now) : spoken, input.now);
    const unsure = [...doubts, ...unknown].map(normalise);
    // Bullets and checkboxes stay a list inside the note.
    if (/^\s*[-*•]\s/.test(sentence)) continue;
    const clauses = splitCancelled(sentence, input.now).flatMap((piece) => splitTalk(piece, input.now)).flatMap((piece) => piece.split(CONNECTOR)).flatMap((part) => (asChecklist(part, input.now) === null ? splitClauses(part, input.now) : [part]));
    for (const clause of withDays(clauses, input.now, before).flatMap((one) => unfold(one, lists))) {
      const strange = unknown.find((words) => clause.includes(words));
      const bare = strange === undefined ? "" : clause.replace(strange, " ").trim();
      // "Every three months change the filter": there is no such repeat, and the plan is not lost for it.
      const undated = startsWithVerb(bare) ? toItem(bare, input.now) : null;
      const read = toItem(clause, input.now) ?? (undated === null ? null : { ...undated, title: planTitle(dropTail(clause)), quote: clause });
      const previous = items[items.length - 1];
      const off = read === null && readOff(clause) !== null ? parseDate(clause, input.now) : null;
      if (off?.dueAt != null) named.push({ dueAt: toOffsetIso(off.dueAt), repeat: off.repeat });
      // "A meeting at 10, then at 12, then at 15": an hour alone is the same plan once more, and the person says whether it is.
      if (read === null && previous !== undefined && items.length > from && previous.dueAt !== null && !previous.allDay && previous.repeat === null) {
        const again = parseDate(clause, input.now);
        if (again.dueAt !== null && again.explicitTime && again.rest.replace(new RegExp(`^(?:(?:${JOINS})(?:\\s+|$))+`, "i"), "").replace(/[\s\p{P}]+/gu, "") === "" && toOffsetIso(again.dueAt) !== previous.dueAt) {
          const { minutes: _minutes, lead: _lead, ...same } = previous;
          items.push({ ...same, dueAt: toOffsetIso(again.dueAt), quote: clause, isDoubtful: true });
          continue;
        }
      }
      if (off !== null && off.dueAt === null && previous?.dueAt != null && isCancelled(clause)) items[items.length - 1] = { ...previous, isDoubtful: true, isUnknown: undefined };
      const isUnsure = read !== null && (read.dueAt !== null || strange !== undefined) && (isUnsettled(line) || unsure.some((words) => normalise(clause).includes(words)));
      const dated = read === null ? null : inOrder(read, clause, [...named, ...items], input.now);
      const flight = items.at(-1);
      // "A run at 7 if I wake up": the condition is not a plan, and its hour is that of the run.
      if (dated?.dueAt != null && !dated.allDay && flight?.dueAt?.slice(0, 10) === dated.dueAt.slice(0, 10) && items.length > from && /^(?:если|якщо|if)\s/i.test(dated.title)) {
        items[items.length - 1] = { ...flight, dueAt: dated.dueAt, allDay: false, isDoubtful: true };
        continue;
      }
      if (dated?.dueAt != null && flight?.dueAt != null && !dated.allDay && !flight.allDay && GETS_READY.test(dated.title) && dated.dueAt.slice(0, 10) === flight.dueAt.slice(0, 10)) {
        const early = new Date(Date.parse(dated.dueAt) - 12 * 3_600_000);
        if (early.getDate() === new Date(dated.dueAt).getDate() && dated.dueAt > flight.dueAt && toOffsetIso(early) < flight.dueAt && !/\d{2}:\d/.test(clause)) dated.dueAt = toOffsetIso(early);
        // Nobody knows whether the flight is in the morning, so nobody knows it of this hour either.
        else if (flight.isDoubtful === true && !/\d{2}:\d/.test(clause)) dated.isDoubtful = true;
      }
      const found = isUnsure && dated !== null ? { ...dated, isDoubtful: true, isUnknown: undefined } : dated;
      const things = listed.get(line);
      const item = found === null || things === undefined || found.title.includes(" ") ? found : { ...found, title: cut(`${found.title} ${things.map((thing) => thing.charAt(0).toLowerCase() + thing.slice(1)).join(", ")}`, 80) };
      // Printed pages are full of verbs; a picture makes a task only when it names a time.
      if (item === null || (input.source === "image" && item.dueAt === null)) continue;
      // "A concert on the 29th. It starts at seven": the hour of the concert, not another plan.
      const day = items.at(-1);
      if (day?.allDay === true && !item.allDay && STARTS.test(item.title) && item.dueAt?.slice(0, 10) === day.dueAt?.slice(0, 10)) {
        items[items.length - 1] = { ...day, kind: day.kind === "event" ? "event" : "reminder", dueAt: item.dueAt, allDay: false, quote: `${day.quote ?? ""} ${item.quote ?? ""}` };
        continue;
      }
      if (!items.some((other) => other.title === item.title && other.dueAt === item.dueAt && other.repeat === item.repeat)) items.push(item);
      if (index === 0) firstPlan ??= item;
    }
    hasTale ||= items.length === from && whole !== "";
    // "Meeting at eleven, remind me half an hour before", also as a sentence of its own right after the plan.
    const own = isAhead === true ? from : items.length - 1;
    const last = items[own];
    if (lead !== null && last !== undefined && last.dueAt !== null && !last.allDay && (items.length > from || whole === "")) for (let one = own; one >= from || one === own; one -= 1) { const plan = items[one]; if (plan?.title === last.title && plan.repeat === last.repeat && plan.dueAt?.slice(11) === last.dueAt.slice(11)) items[one] = { ...plan, kind: "event", lead }; }
  }

  const cleanText = isUserFormatted
    ? written
    : written.split(/\n/).map((line) => {
        const cleaned = line.replace(FILLER, "").replace(/[ \t]{2,}/g, " ").trim();
        if (cleaned === "") return "";
        const checklist = asChecklist(withoutMarks(cleaned), input.now);
        if (checklist !== null && withoutMarks(cleaned).split(SENTENCE).length === 1) return checklist;
        const ended = input.source === "voice" ? withStop(cleaned) : cleaned;
        return ended.replace(/(^|[.!?]\s+)([a-zа-яіїєґ])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase());
      }).join("\n");

  const first = stripTrigger((sentences[0] ?? raw).replace(/^\s*[-*•]\s(?:\[[ xX]\]\s)?/, "")).text.replace(/#[\p{L}\p{N}_-]+/gu, "").trim();
  // The first plan names the note without its date: "Buy milk and bread", not "Tomorrow at nine buy milk and…".
  const title = capitalise(cut((firstPlan !== undefined && input.source !== "image" ? firstPlan.title : dropTail(first)).replace(/:$/, ""), 60));
  // The App Store sells no milk.
  const text = withGloss(own.trim(), foreign).replace(/app\s*store/g, " ");
  return {
    title: title === "" ? capitalise(cut(raw, 60)) : title,
    cleanText,
    summary: null,
    ...pickFolder(text, names, input, items.length > 0 && !hasTale && items.every(({ kind }) => kind !== "event")),
    tags: pickTags(withoutMarks(own), text, names),
    items: items.slice(0, 20),
    language,
  };
};

/** "On Sunday at one lunch, then a movie at four": within a sentence an hour without a day belongs to the day said before it. */
const withDays = (clauses: string[], now: Date, before: string | null): string[] => {
  let day = before;
  return clauses.map((clause) => {
    const { days } = dateWords(clause, now);
    const last = days[days.length - 1];
    // "On Monday the clinic… woke up at five": what was done has no day of a plan.
    if (last === undefined) return day !== null && parseDate(clause, now).dueAt !== null && readStory(clause, [])?.isPlanned !== false ? `${clause} ${day}` : clause;
    day = dayOf(last, now);
    return clause;
  });
};
const dayOf = (words: string, now: Date): string | null => { const said = parseDate(words, now); return said.allDay && said.repeat === null ? words : null; };
const lastDay = (text: string, now: Date): string | null => { const last = dateWords(text, now).days.at(-1); return last === undefined ? null : dayOf(last, now); };
/** "On Tuesday…, on Wednesday…, on Thursday at 15:30" said on a Thursday: the days go in order, so it is the next one. Across full stops too: a model puts them where none were said, and the day must not move by a week. */
const inOrder = (item: StructureItem, clause: string, earlier: Pick<StructureItem, "dueAt" | "repeat" | "quote">[], now: Date): StructureItem => {
  const today = startOfDay(now);
  if (item.dueAt === null || item.repeat !== null || !NAMES_WEEKDAY.test(clause)) return item;
  const isLate = isSameDay(new Date(item.dueAt), now) && earlier.some(({ dueAt, repeat }) => dueAt !== null && repeat === null && new Date(dueAt).getTime() >= today.getTime() + DAY);
  if (!isLate && !isSameWeek(new Date(item.dueAt), clause, earlier, now)) return item;
  const next = new Date(item.dueAt);
  next.setDate(next.getDate() + 7);
  return { ...item, dueAt: toOffsetIso(next) };
};
const NAMES_WEEKDAY = new RegExp(`(?<![${W}])(?:${ANY_WEEKDAY})(?![${W}])`, "i");
/** languages/gloss.ts writes "la settimana prossima mercoledì" as "next wednesday", and "qxq" behind it where the week is not sure. */
const SAYS_NEXT_WEEK = new RegExp(`(?<![${W}])(?:${NEXT_WEEK}|next\\s+(?:${ANY_WEEKDAY})(?!\\s+qxq))(?![${W}])`, "i");
/** "Next week on Wednesday the dentist, on Friday the lawyer": the week is said once, for both. "A meeting next week, on Wednesday pay the rent" names no day of that week, so its Wednesday is the nearest one. */
const isSameWeek = (due: Date, clause: string, earlier: Pick<StructureItem, "dueAt" | "quote">[], now: Date): boolean => {
  const last = earlier.at(-1)?.dueAt;
  if (last == null || SAYS_NEXT_WEEK.test(clause) || !earlier.some(({ quote = "" }) => SAYS_NEXT_WEEK.test(quote) && NAMES_WEEKDAY.test(quote))) return false;
  const inWeek = (date: Date): number => (date.getDay() + 6) % 7;
  const monday = startOfDay(now);
  monday.setDate(monday.getDate() + 7 - inWeek(now));
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 7);
  const before = new Date(last);
  return due < monday && before >= monday && before < sunday && inWeek(due) > inWeek(before);
};

/** Turns any text into "- [ ]" lines without a model: ready boxes stay, lists and plans are split, other sentences become one line each. */
export const checklistFrom = (written: string, now: Date, language: Foreign | null = foreignOf(written)): string => {
  const body = withoutMarks(written);
  if (language === null) return boxesFrom(body, now);
  const gloss = glossed(body, language);
  return withCapitals(restored(gloss, boxesFrom(gloss.text, now)));
};
const boxesFrom = (body: string, now: Date): string =>
  body.split("\n").flatMap((line) => {
    const ready = /^\s*[-*•]\s\[([ xXхХ])\](.*)$/.exec(line);
    if (ready !== null) return [`- [${ready[1] === " " ? " " : "x"}] ${(ready[2] ?? "").trim()}`];
    return line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").split(SENTENCE).flatMap((sentence) => sentence.split(CONNECTOR)).flatMap((part) => {
      const spoken = part.trim();
      if (spoken === "") return [];
      const things = asChecklist(spoken, now);
      // "Buy:" says nothing that the things themselves do not; a date or a place does.
      if (things !== null) return things.split("\n").slice(/^[^\n]*\s[^\n]*:\n/.test(things) ? 0 : 1);
      return splitClauses(spoken, now).map((clause) => `- [ ] ${capitalise(dropTail(stripTrigger(clause.trim()).text))}`);
    });
  }).filter((line) => !/^- \[.\]\s*$/.test(line)).join("\n");

/** Up to three different names for a note, taken from its own words. */
export const titlesFrom = (input: StructureInput): string[] => {
  const { title, items, language } = structureText(input);
  const first = withoutMarks(input.text).split(SENTENCE).map((part) => dropTail(part.replace(/^\s*[-*•]\s(?:\[[ xX]\]\s)?/, "").trim())).find((part) => part !== "") ?? "";
  const plans = items.slice(0, 2).map((item, index) => (index === 0 || language === "de" ? item.title : item.title.charAt(0).toLowerCase() + item.title.slice(1))).join(", ");
  const seen = new Set<string>();
  return [title, plans, first].map((name) => capitalise(cut(name, 60))).filter((name) => {
    const key = normalise(name);
    return name !== "" && !seen.has(key) && seen.add(key) !== undefined;
  });
};

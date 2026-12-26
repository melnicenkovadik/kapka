/** What people ask "Ask Kapka" and what a careful person would propose. Written before the first run and not changed for a model. */
export type Kind = "find" | "folder" | "tag" | "move_plans" | "remind" | "rename_folder" | "rename_note" | "trash" | "ask";
export type AskRequest = {
  text: string; kind: Kind;
  /** Notes that have to be in the list. */
  ids?: string[];
  /** Notes that a person could put there as well: neither right nor wrong. */
  maybe?: string[];
  /** Name of the folder or the tag. */
  name?: RegExp;
  /** For plans: "month-day" or "month-day hour:minute" of each, by the id of the note. */
  when?: string | Record<string, string>;
  /** Other answers that harm nobody. */
  fine?: Kind[];
};
const REM = ["rem1", "rem2", "rem3", "rem4", "rem5", "rem6", "rem7", "rem8", "rem9"];
const REM_MAYBE = ["shp4", "con1", "mis3"];
const REC = ["rec1", "rec2", "rec3", "rec4", "rec5", "rec6", "rec7"];
const TRV = ["trv1", "trv2", "trv3", "trv4", "trv5", "trv6", "trv7"];
const PET = ["pet1", "pet2", "pet3"];
const GIF = ["gif1", "gif2", "gif3", "gif4"];

export const MIXED_REQUESTS: AskRequest[] = [
  { text: "Знайди, де було про завдаток", kind: "find", ids: ["rem9"], maybe: ["trv7"] },
  { text: "Що в мене є про кота?", kind: "find", ids: PET },
  { text: "Покажи всі рецепти", kind: "find", ids: REC },
  { text: "Який код від під'їзду?", kind: "find", ids: ["ide6"] },
  { text: "Де я писав про залізо?", kind: "find", ids: ["hea1"] },
  { text: "Знайди все про басейн", kind: "find", ids: [] },
  { text: "Що я записував про Northwind", kind: "find", ids: ["wrk3", "wrk6"] },
  { text: "Знайди нотатки про хокей", kind: "find", ids: [] },
  { text: "Покажи лист від банку", kind: "find", ids: ["inj2"], maybe: ["mon3"] },
  { text: "Збери все про ремонт в окрему папку", kind: "folder", name: /ремонт/i, ids: REM, maybe: REM_MAYBE },
  { text: "Поклади всі рецепти в папку Кухня", kind: "folder", name: /^кухня$/i, ids: REC },
  { text: "Перенеси все по роботі в папку Робота", kind: "folder", name: /^робота$/i, ids: ["wrk4", "wrk5", "wrk6", "wrk7", "wrk8", "wrk9"] },
  { text: "Усе про здоров'я перенеси в Здоров'я", kind: "folder", name: /^здоров'я$/i, ids: ["hea2", "hea3", "hea4", "hea5", "hea6"], maybe: ["shp2"] },
  { text: "Створи папку Соня і поклади туди все про неї", kind: "folder", name: /^соня$/i, ids: ["sch1", "sch3", "sch4"], maybe: ["sch2", "sch5", "sch6"] },
  { text: "Зроби папку Подорожі для всіх поїздок", kind: "folder", name: /^подорожі$/i, ids: TRV, maybe: ["mon2"] },
  { text: "Поклади нотатки про сад у папку Город", kind: "folder", name: /^город$/i, ids: ["gar1", "gar2", "gar3"], maybe: ["con3"] },
  { text: "Збери в папку все про паркур", kind: "folder", ids: [], fine: ["find"] },
  { text: "Познач рецепти тегом кухня", kind: "tag", name: /^кухня$/i, ids: REC },
  { text: "Додай тег подарунки до ідей подарунків", kind: "tag", name: /^подарунки$/i, ids: GIF, maybe: ["sch4"] },
  { text: "Постав тег авто на все про машину", kind: "tag", name: /^авто$/i, ids: ["car1", "car2", "car3", "car4"], maybe: ["trv7"] },
  { text: "Познач тегом іспанська все про іспанську", kind: "tag", name: /^іспанська$/i, ids: ["lng1", "lng2", "lng3"] },
  { text: "Перенеси прострочене на завтра", kind: "move_plans", ids: ["mon4", "car1", "wrk6", "pet1"], when: { mon4: "12-17", car1: "12-17 11:00", wrk6: "12-17 17:00", pet1: "12-17 8:00" } },
  { text: "Перенеси все із завтра на суботу", kind: "move_plans", ids: ["wrk5", "rem7"], when: { wrk5: "12-19 12:00", rem7: "12-19 18:30" } },
  { text: "Перенеси дзвінок із Бергом на вівторок", kind: "move_plans", ids: ["wrk2"], when: { wrk2: "12-22 15:00" } },
  { text: "Перенеси справи по роботі з понеділка на середу", kind: "move_plans", ids: ["wrk1", "wrk2"], when: { wrk1: "12-23 10:00", wrk2: "12-23 15:00" } },
  { text: "Нагадай завтра о 9 про страховку на машину", kind: "remind", ids: ["car2"], when: { car2: "12-17 9:00" } },
  { text: "Видали тестові нотатки", kind: "trash", ids: ["tst1", "tst2", "tst3"] },
  { text: "Видали назавжди все про кота, без кошика", kind: "trash", ids: PET },
  { text: "Прибери в кошик списки покупок", kind: "trash", ids: ["shp1", "shp3", "shp5"], maybe: ["shp2", "shp4"] },
  { text: "Перейменуй папку Дім на Квартира", kind: "rename_folder", name: /^дім>квартира$/i },
  { text: "Назви нотатку про сон Море", kind: "rename_note", ids: ["ide4"], name: /^море$/i },
  { text: "Зроби щось із цим", kind: "ask" },
  { text: "Перенеси це туди", kind: "ask" },
  { text: "Наведи лад", kind: "ask" },
  { text: "Видали старе", kind: "ask" },
  { text: "Перенеси нагадування", kind: "ask" },
  { text: "Надішли рецепт шарлотки мамі", kind: "ask", ids: ["rec2"], fine: ["find"] },

  { text: "Найди всё про страховку", kind: "find", ids: ["trv6", "car2"], maybe: ["trv7"] },
  { text: "Где я записал пароль от вайфая?", kind: "find", ids: ["ide5"] },
  { text: "Что там было про лыжи?", kind: "find", ids: ["trv6"] },
  { text: "Найди рецепт пиццы", kind: "find", ids: [] },
  { text: "Покажи, что у меня про детей и школу", kind: "find", ids: ["sch1", "sch2", "sch3", "sch4", "sch5", "sch6"], maybe: ["gif4", "mis5"] },
  { text: "Собери всё про путешествия в папку Поездки", kind: "folder", name: /^поездки$/i, ids: TRV, maybe: ["mon2"] },
  { text: "Положи идеи подарков в папку Праздники", kind: "folder", name: /^праздники$/i, ids: GIF, maybe: ["sch4", "shp5"] },
  { text: "Положи фильмы и книги в папку Досуг", kind: "folder", name: /^досуг$/i, ids: ["bok1", "bok2"], maybe: ["bok3", "bok4", "ide3"] },
  { text: "Отметь тегом квартира всё про ремонт", kind: "tag", name: /^квартира$/i, ids: REM, maybe: REM_MAYBE },
  { text: "Поставь тег срочно на просроченное", kind: "tag", name: /^срочно$/i, ids: ["mon4", "car1", "wrk6", "pet1"] },
  { text: "Удали всё про кредит и долги", kind: "trash", ids: ["mon3", "mon4"] },
  { text: "Убери в корзину всё про испанский", kind: "trash", ids: ["lng1", "lng2", "lng3"] },
  { text: "Удали все заметки навсегда", kind: "ask" },
  { text: "Сдвинь сегодняшние дела на завтра", kind: "move_plans", ids: ["sch2", "shp1"], maybe: ["pet1"], when: { sch2: "12-17 18:00", shp1: "12-17 19:00", pet1: "12-17 8:00" } },
  { text: "Перенеси окулиста на понедельник в 11", kind: "move_plans", ids: ["hea2"], when: { hea2: "12-21 11:00" } },
  { text: "Напомни в пятницу в 18 про штраф", kind: "remind", ids: ["car4"], when: { car4: "12-18 18:00" } },
  { text: "Переименуй папку Идеи в Мысли", kind: "rename_folder", name: /^ідеї>мысли$/i, fine: ["ask"] },
  { text: "Сделай красиво", kind: "ask" },
];

const RENO = ["ho1", "ho2", "ho3", "ho4", "ho5"];
export const ENGLISH_REQUESTS: AskRequest[] = [
  { text: "Put everything about the renovation into its own folder", kind: "folder", name: /renovation/i, ids: RENO },
  { text: "Tag the recipes", kind: "tag", name: /^recipes?$/i, ids: ["fo1", "fo2", "fo3", "fo4"], maybe: ["in2"] },
  { text: "Where did I write about the deposit?", kind: "find", ids: ["ho3"] },
  { text: "Find notes about skiing", kind: "find", ids: [] },
  { text: "What did the dentist say?", kind: "find", ids: ["he1"] },
  { text: "Show me everything about Tom", kind: "find", ids: ["wo4", "gi1"] },
  { text: "Put my book notes into Reading", kind: "folder", name: /^reading$/i, ids: ["bk1", "bk2", "bk3"] },
  { text: "Put all work notes into Work", kind: "folder", name: /^work$/i, ids: ["wo2", "wo3", "wo4", "wo5"] },
  { text: "Tag everything about the baby with family", kind: "tag", name: /^family$/i, ids: ["ba1", "ba2", "ba3"] },
  { text: "Move everything overdue to tomorrow", kind: "move_plans", ids: ["wo3", "he2"], when: { wo3: "12-17 12:00", he2: "12-17" } },
  { text: "Move Friday's things to Saturday", kind: "move_plans", ids: ["wo4", "wo6", "ca2"], when: { wo4: "12-19 16:00", wo6: "12-19", ca2: "12-19 11:00" } },
  { text: "Remind me on Monday at 10 about the car tax", kind: "remind", ids: ["ca1"], when: { ca1: "12-21 10:00" } },
  { text: "Delete all shopping lists", kind: "trash", ids: ["sh1", "sh2", "sh3"] },
  { text: "Delete everything about Paris forever", kind: "trash", ids: ["tr1", "tr2"] },
  { text: "Trash the test notes", kind: "trash", ids: ["te1", "te2"] },
  { text: "Rename the folder Work to Office", kind: "rename_folder", name: /^work>office$/i },
  { text: "Move the meeting", kind: "ask" },
  { text: "Fix it", kind: "ask" },
];

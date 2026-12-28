import { describe, expect, it } from "vitest";

import { structureText } from "./heuristic";

// Thursday, 24 December 2026, ten in the morning.
const now = new Date(2026, 11, 24, 10);
const read = (text: string) => structureText({ text, locale: "uk-UA", now, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items
  .map(({ title, dueAt, allDay, repeat, isDoubtful }) => `${isDoubtful === true ? "? " : ""}${title} | ${dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16)}${repeat === null ? "" : ` ${repeat}`}`);

/** What the recogniser really wrote for a day that was said in the other language, or badly. The day it surely is gets read. */
const SURE: [string, string[]][] = [
  ["Повзавтра в 6:30 забрати посилку з почти в понедільник, в 9 утра врач.", ["Забрати посилку з почти | 12-26T18:30", "Врач | 12-28T09:00"]],
  ["Повзавтра в 6:30 забрати посилку з почти.", ["Забрати посилку з почти | 12-26T18:30"]],
  ["послизавтра о 9 нарада", ["Нарада | 12-26T09:00"]],
  ["Нарада пислязавтра о 9", ["Нарада | 12-26T09:00"]],
  ["Повслі завтра в 6:30 забрати посилку з почти.", ["Забрати посилку з почти | 12-26T18:30"]],
  ["Повлі завтра утром в 6:30 забрати посилку з почти.", ["Забрати посилку з почти | 12-26T06:30"]],
  ["Нужно купити хліб повзлі завтра утром в п'ять час.", ["Купити хліб | 12-26T05:00"]],
  ["Нужно купити хліб завтра утром в 5 часів.", ["Купити хліб | 12-25T05:00"]],
  ["Завтра, в дев'ять врач.", ["Врач | 12-25T09:00"]],
  ["Нужно купіть хліб в суботу, в 5 часів.", ["Купіть хліб | 12-26T17:00"]],
  ["Через неділю в 9 врач.", ["Врач | 12-31T09:00"]],
  ["На слідуючій неділі в 9 врач.", ["Врач | 12-28T09:00"]],
  ["У суботу о дев'яті лікар.", ["Лікар | 12-26T09:00"]],
];

/** A day that is only guessed at: the plan stands there as a question, whatever day it shows. */
const ASKED = [
  "Павлі завтра в 9 врач.", "Во вторгні в 6:30 забрати посилку з почти.", "Кожен вторгні в 6:30 забрати посилку з почти.", "Нужно купити хліб кожен вторгнення в п'ять час.",
  "Нужно купити хліб во вторгнення в 5 часів.", "В слідчий понеділені, в 6:30 забрати посилку з почти.", "3 янгоря в 6:30 забрати посилку з почти.", "Нужно купити хліб 3 янгоря в п'ять час.",
  "Треба купити хліб осереду о п'ятій годині.", "Що вівторка о 6:30 забрати посилку з пошти.", "О 9 в понеділені нарада", "Подзвонити Павлі завтра о 9", "Забрати документи 20 ію в 4 часа.", "Забрати документи 20 іюня в 4 часа.", "Забрати документи 10 маю в 4 часа.", "Забрати документи 10 ноя в 4 часа.", "Забрати документи татого января в чотири часа.",
  "Забрати документи вовторні в 4 часа.", "Послепослезавтра о 9 нарада",
];

/** Words that only look like days, and the days that are read as before. */
const SAME: [string, string[]][] = [
  ["Завтра о 9 подзвонити Павлу", ["Подзвонити Павлу | 12-25T09:00"]],
  ["Післязавтра о 9 нарада", ["Нарада | 12-26T09:00"]],
  ["Поли завтра о 9 квіти", ["Поли квіти | 12-25T09:00"]],
  ["Зустріч у середмісті о 18:00", ["Зустріч у середмісті | 12-24T18:00"]],
  ["Нарада в четвертій школі о 18:00", ["Нарада в четвертій школі | 12-24T18:00"]],
  ["Зустріч з Надією о 18:00", ["Зустріч з Надією | 12-24T18:00"]],
  ["Лекція про вторгнення о 18:00", ["Лекція про вторгнення | 12-24T18:00"]],
  ["Купити 10 яєць о 18:00", ["Купити 10 яєць | 12-24T18:00"]],
  ["Зустріч з Марком о 18:00", ["Зустріч з Марком | 12-24T18:00"]],
  ["Завтра о 9 суботник", ["Суботник | 12-25T09:00"]],
  ["Поснідати о 11:00", ["Поснідати | 12-24T11:00"]],
];

describe("day words as they are heard", () => {
  it.each(SURE)("%s", (text, wanted) => expect(read(text)).toEqual(wanted));
  it.each(ASKED)("asks: %s", (text) => {
    const items = read(text);
    expect(items.length).toBeGreaterThan(0);
    expect(items.filter((item) => !item.startsWith("? "))).toEqual([]);
  });
  it.each(SAME)("%s", (text, wanted) => expect(read(text)).toEqual(wanted));
});

describe("a name that is nothing but a day", () => {
  it.each(["Завтра післязавтра о 9", "В понеділок у вівторок о 18:00", "Нарада завтра о 9, вторгні о 12:00 забрати посилку"])("is never ticked: %s", (text) => {
    expect(read(text).filter((item) => /^(?:у |в )?(?:завтра|післязавтра|понеділок|вівторок|вторгні) \|/i.test(item))).toEqual([]);
  });
});

describe("tomorrow and the day after it, as they are heard", () => {
  it.each(["Повсавтра", "Поскавтра", "Послезавра", "Пезавтра", "Послесафтра", "Пусля завтра", "Посля савтра", "Песля завтра", "Послі завтра", "Повсі завтра", "Послы завтра"])("%s is the day after tomorrow", (day) => {
    expect(read(`${day} в 7 позвонить мамі`)).toEqual(["Позвонить мамі | 12-26T07:00"]);
    expect(read(`Треба ${day.toLowerCase()} о 9 забрати документи`)).toEqual(["Забрати документи | 12-26T09:00"]);
  });
  it.each(["Савтра", "Завра", "Завтро", "Сафтра", "Назавтра"])("%s is tomorrow", (day) => expect(read(`${day} в 7 позвонить мамі`)).toEqual(["Позвонить мамі | 12-25T07:00"]));
  it.each(["По завтра", "Пос завтра", "Сле завтра", "Післ савтра", "Слезавтра", "Засавтра", "Павлі савтра", "На допусли завтра"])("asks: %s", (day) => {
    const items = read(`${day} в 7 позвонить мамі`);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatch(/^\? /);
  });
  // Ordinary sentences ask nothing.
  it.each([
    ["На завтра о 9 нарада", "Нарада | 12-25T09:00"], ["Вже завтра о 9 нарада", "Нарада | 12-25T09:00"], ["А завтра о 9 нарада", "Нарада | 12-25T09:00"], ["Тільки завтра о 9 нарада", "Нарада | 12-25T09:00"],
    ["Не завтра, а в суботу о 9 нарада", "Нарада | 12-26T09:00"], ["З завтра о 9 бігати", "З бігати | 12-25T09:00"], ["До завтра о 9 здати звіт", "Здати звіт | 12-25T09:00"],
    ["Після завтраку о 11:00 подзвонити мамі", "Після завтраку подзвонити мамі | 12-24T11:00"], ["После завтрака в 11 позвонить маме", "После завтрака позвонить маме | 12-24T11:00"],
    ["Лікар завтра о 9", "Лікар | 12-25T09:00"], ["Поля завтра о 9 до лікаря", "Поля до лікаря | 12-25T09:00"], ["Пошли завтра о 9 лист Ірині", "Пошли лист Ірині | 12-25T09:00"], ["Поле завтра о 9 полити", "Поле полити | 12-25T09:00"],
    ["Паша завтра о 9 приїде", "Паша приїде | 12-25T09:00"], ["Пісня завтра о 9", "Пісня | 12-25T09:00"], ["Поспи завтра до 9", "Поспи | 12-25T09:00"], ["Подивитись динозавра о 18:00", "Подивитись динозавра | 12-24T18:00"],
  ])("%s", (text, wanted) => expect(read(text)).toEqual([wanted]));
});

describe("a word that is about the day", () => {
  it.each([
    ["Може завтра о 7 у зал", "У зал | 12-25T07:00"], ["Може в суботу о 7 у зал", "У зал | 12-26T07:00"], ["Може в суботу у зал", "У зал | 12-26"], ["Можливо, завтра о 7 у зал", "У зал | 12-25T07:00"], ["Мабуть, в понеділок о 9 до лікаря", "До лікаря | 12-28T09:00"],
    ["У зал, може, завтра о 7", "У зал | 12-25T07:00"], ["Нарада може бути завтра о 9", "Нарада | 12-25T09:00"], ["Подзвонити Олі, може, 28 грудня", "Подзвонити Олі | 12-28"],
    ["Может завтра в 7 в зал", "В зал | 12-25T07:00"], ["Может быть, в субботу в 7 в зал", "В зал | 12-26T07:00"], ["Наверное, в понедельник в 9 к врачу", "К врачу | 12-28T09:00"],
    ["Maybe tomorrow at 7 to the gym", "To the gym | 12-25T07:00"], ["Maybe on Saturday go to the gym", "Go to the gym | 12-26"], ["Perhaps tomorrow at 7 am call Bob", "Call Bob | 12-25T07:00"], ["Call Bob maybe on Monday at 9", "Call Bob | 12-28T09:00"],
    ["Завтра о 7 може у зал", "Може у зал | 12-25T07:00"], ["Завтра в 7 может в зал", "Может в зал | 12-25T07:00"], ["Tomorrow at 7 am maybe to the gym", "Maybe to the gym | 12-25T07:00"], ["Maybe call Bob tomorrow at 9", "Maybe call Bob | 12-25T09:00"],
    ["Може тільки завтра о 7 у зал", "У зал | 12-25T07:00"], ["Завтра, може о 7, у зал", "У зал | 12-25T07:00"], ["Maybe on Saturday at 5 pm to the gym", "To the gym | 12-26T17:00"],
  ])("asks, for nobody is sure: %s", (text, wanted) => expect(read(text)).toEqual([`? ${wanted}`]));
  it.each([
    ["Тільки завтра о 15 приймає лікар", "Приймає лікар | 12-25T15:00"], ["Тільки в понеділок о 9 приймає лікар", "Приймає лікар | 12-28T09:00"], ["Лікар приймає тільки в понеділок о 9", "Лікар приймає | 12-28T09:00"], ["Лише 28 грудня о 9 приймає лікар", "Приймає лікар | 12-28T09:00"],
    ["Вже завтра о 8 виліт", "Виліт | 12-25T08:00"], ["Уже в понеділок о 8 виліт", "Виліт | 12-28T08:00"],
    ["Только завтра в 15 принимает врач", "Принимает врач | 12-25T15:00"], ["Уже завтра в 8 вылет", "Вылет | 12-25T08:00"], ["Уже в понедельник в 8 вылет", "Вылет | 12-28T08:00"],
    ["Only tomorrow at 3 pm the doctor sees patients", "Doctor sees patients | 12-25T15:00"], ["Only on Monday at 9 dentist", "Dentist | 12-28T09:00"], ["Already tomorrow at 8 flight", "Flight | 12-25T08:00"],
  ])("is no part of the name: %s", (text, wanted) => expect(read(text)).toEqual([wanted]));
  it.each([
    ["Тільки не забути ключі завтра", "? Тільки не забути ключі | 12-25"], ["Може зателефонувати Юля завтра о 5", "? Може зателефонувати Юля | 12-25T17:00"], ["Юля може завтра о 17:00", "Юля може | 12-25T17:00"],
    ["Вже купити квитки завтра", "Вже купити квитки | 12-25"], ["Only call Bob tomorrow", "? Only call Bob | 12-25"],
  ])("stays where it is about something else: %s", (text, wanted) => expect(read(text)).toEqual([wanted]));
});

it("on a Friday, \"tomorrow and on Friday\" is the next one, whether a model has put a full stop between them or not", () => {
  const friday = (text: string) => structureText({ text, locale: "uk-UA", now: new Date(2026, 11, 25, 9), timezone: "Europe/Kyiv", source: "voice", folders: [] }).items.map(({ dueAt }) => dueAt?.slice(0, 16));
  const next = ["2026-12-26T10:00", "2027-01-01T15:00"];
  expect(friday("подзвонити мамі завтра о десятій і зустріч з лікарем у п'ятницю о 15")).toEqual(next);
  expect(friday("Подзвонити мамі завтра о десятій. Зустріч з лікарем у п'ятницю о 15.")).toEqual(next);
  expect(friday("Зустріч з лікарем у п'ятницю о 15. Подзвонити мамі завтра о десятій.")).toEqual(["2026-12-25T15:00", "2026-12-26T10:00"]);
});

describe("next week and its day, said in two pieces", () => {
  // Monday, 28 December 2026: the next week begins on 4 January.
  const plans = (text: string, locale: string) => structureText({ text, locale, now: new Date(2026, 11, 28, 10, 57), timezone: "Europe/Rome", source: "voice", folders: [] }).items
    .map(({ title, dueAt, allDay, isDoubtful }) => `${isDoubtful === true ? "? " : ""}${title} | ${dueAt?.slice(5, allDay ? 10 : 16)}`);
  it("reads what was said to the phone", () =>
    expect(plans("Buy milk tomorrow morning. Buy bread tomorrow after dinner, and have an interview with Acme next week on Wednesday at 7 o’clock.", "en")).toEqual(["Buy milk | 12-29T09:00", "Buy bread after dinner | 12-29", "Interview with Acme | 01-06T07:00"]));
  it.each([
    ["en", "Interview on Wednesday next week at 7 pm", ["Interview | 01-06T19:00"]], ["en", "Next week, on Friday, call the bank", ["Call the bank | 01-08"]], ["en", "Next week on Monday call mum", ["Call mum | 01-04"]], ["en", "Call mum next week", ["Call mum | 01-04"]],
    ["uk", "Співбесіда наступного тижня в середу о 19:00", ["Співбесіда | 01-06T19:00"]], ["uk", "Співбесіда в середу на наступному тижні о 19:00", ["Співбесіда | 01-06T19:00"]], ["uk", "У неділю наступного тижня день народження мами", ["День народження мами | 01-10"]],
    ["ru", "Собеседование на следующей неделе в среду в 19:00", ["Собеседование | 01-06T19:00"]], ["ru", "Планёрка со следующей недели в 9", ["Планёрка | 01-04T09:00"]],
    ["it", "Colloquio la prossima settimana mercoledì alle 19", ["Colloquio | 01-06T19:00"]], ["es", "Entrevista el miércoles de la próxima semana a las 19:00", ["Entrevista | 01-06T19:00"]],
    ["fr", "Entretien la semaine prochaine mercredi à 19h", ["Entretien | 01-06T19:00"]], ["de", "Gespräch nächste Woche am Mittwoch um 19 Uhr", ["Gespräch | 01-06T19:00"]],
  ])("%s: %s", (locale, text, wanted) => expect(plans(text, locale)).toEqual(wanted));
  it.each([
    ["en", "Next week on Wednesday at 10 dentist, on Friday at 12 lawyer", ["Dentist", "Lawyer"]], ["uk", "Наступного тижня в середу о 10 стоматолог. У п'ятницю о 12 юрист", ["Стоматолог", "Юрист"]], ["ru", "На следующей неделе в среду в 10 стоматолог, в пятницу в 12 юрист", ["Стоматолог", "Юрист"]],
    ["it", "La prossima settimana mercoledì alle 10 dentista, venerdì alle 12 avvocato", ["Dentista", "Avvocato"]], ["es", "La próxima semana el miércoles a las 10 dentista, el viernes a las 12 abogado", ["Dentista", "Abogado"]],
    ["fr", "La semaine prochaine mercredi à 10h dentiste, vendredi à 12h avocat", ["Dentiste", "Avocat"]], ["de", "Nächste Woche am Mittwoch um 10 Zahnarzt, am Freitag um 12 Anwalt", ["Zahnarzt", "Anwalt"]],
  ])("%s: the week is said once for both days: %s", (locale, text, [first, second]) => expect(plans(text, locale)).toEqual([`${first} | 01-06T10:00`, `${second} | 01-08T12:00`]));
  it("leaves the nearest day where the week was about something else", () => expect(plans("Meeting next week, and on Wednesday pay the rent", "en")).toEqual(["Meeting | 01-04", "Pay the rent | 12-30"]));
  it("takes \"at\" away with \"7 o'clock\"", () => expect(plans("Interview tomorrow at 7 o'clock. Call Ann tomorrow at 8 o'clock about the trip.", "en")).toEqual(["Interview | 12-29T07:00", "Call Ann about the trip | 12-29T08:00"]));
});

describe("a thing to do ahead of the plan that was just named", () => {
  const plans = (text: string, locale: string) => structureText({ text, locale, now: new Date(2026, 11, 28, 11, 4), timezone: "Europe/Rome", source: "voice", folders: [] }).items
    .map(({ title, dueAt, allDay, isDoubtful }) => `${isDoubtful === true ? "? " : ""}${title} | ${dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16)}`);
  it("reads what was said to the phone", () =>
    expect(plans("Завтра мне напомнит завести Анну на работу в час дня. Также напомни мне вечером в 6 часов завтра помыть полы. Послезавтра у меня интервью важное. Перед интервью напомни мне подготовиться за полчаса до него.", "ru"))
      .toEqual(["Завести Анну на работу | 12-29T13:00", "Помыть полы | 12-29T18:00", "Интервью важное | 12-30", "? Подготовиться | 12-30"]));
  it.each([
    ["ru", "Послезавтра в 15:00 интервью, напомни мне подготовиться за полчаса до него", ["Интервью | 12-30T15:00", "Подготовиться | 12-30T14:30"]],
    ["uk", "Післязавтра в мене важлива співбесіда о 15:00. Перед співбесідою нагадай мені підготуватися за пів години до неї.", ["Важлива співбесіда | 12-30T15:00", "Підготуватися | 12-30T14:30"]],
    ["en", "The day after tomorrow I have an important interview at 3 pm. Before the interview remind me to prepare half an hour before it.", ["Important interview | 12-30T15:00", "Prepare | 12-30T14:30"]],
    ["it", "Dopodomani ho un colloquio alle 15. Ricordami di prepararmi mezz'ora prima.", ["Colloquio | 12-30T15:00", "Prepararmi | 12-30T14:30"]],
    ["es", "Pasado mañana tengo una entrevista a las 15. Recuérdame prepararme media hora antes.", ["Entrevista | 12-30T15:00", "Prepararme | 12-30T14:30"]],
    ["fr", "Après-demain j'ai un entretien à 15h. Rappelle-moi de me préparer une demi-heure avant.", ["Entretien | 12-30T15:00", "Me préparer | 12-30T14:30"]],
    ["ru", "Завтра в 14 напомни распечатать отчёт за час до встречи", ["? Распечатать отчёт за час до встречи | 12-29T14:00"]],
  ])("%s: %s", (locale, text, wanted) => expect(plans(text, locale)).toEqual(wanted));
  it.each([
    ["ru", "Завтра мне напомни купить хлеб", ["Купить хлеб | 12-29"]], ["uk", "Завтра мені нагадай завезти Анну о 13:00", ["Завезти Анну | 12-29T13:00"]], ["ru", "Оля мне напомнит купить хлеб завтра", ["? Оля мне напомнит купить хлеб | 12-29"]],
  ])("%s, the person stands before the order: %s", (locale, text, wanted) => expect(plans(text, locale)).toEqual(wanted));
});

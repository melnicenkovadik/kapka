import { describe, expect, it } from "vitest";
import { structureText, type StructureItem } from "./heuristic";
import { mergeSaid } from "./new-plans";
import { toOffsetIso } from "./dates";

/** People do not dictate in clean sentences: they correct themselves, turn words round and fill the pauses. */
const NOW = new Date(2026, 11, 28, 11, 50);
const read = (text: string): StructureItem[] => structureText({ text, locale: "ru-RU", now: NOW, timezone: "Europe/Rome", source: "voice", folders: [] }).items;
const plain = (items: StructureItem[]): string[] => items.map(({ title, dueAt, allDay, isDoubtful, lead }) => `${title} | ${dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16)}${lead === undefined ? "" : ` lead ${lead}`}${isDoubtful === true ? " ?" : ""}`);

describe("speech as it is", () => {
  it.each<[string, string[]]>([
    ["Короче, завтра надо не забыть забрать посылку с новой почты, она там до среды лежит. И типа маме позвонить вечером, часов в семь, наверное.", ["Забрать посылку с новой почты | 12-29", "Маме позвонить | 12-28T19:00"]],
    ["Слушай, напомни мне послезавтра утром про страховку на машину. Или давай лучше в пятницу, послезавтра я занят.", ["Про страховку на машину | 01-01T09:00"]],
    ["Короче завтра о десятій стоматолог, а потім десь о другій забрати малого зі школи, і ввечері ще треба скинути показники лічильників", ["Стоматолог | 12-29T10:00", "Забрати малого зі школи | 12-29T14:00", "Скинути показники лічильників | 12-29T19:00"]],
    ["Каждый вторник и четверг в 7 вечера зал, напоминай за час", ["Зал | 12-29T19:00 lead 60", "Зал | 12-31T19:00 lead 60"]],
    ["виліт о 6:40 в суботу, виїхати треба о 4", ["Виліт | 01-02T06:40", "Виїхати | 01-02T04:00"]],
    ["вылет в субботу в 6:40, надо выехать в 4", ["Вылет | 01-02T06:40", "Выехать | 01-02T04:00"]],
    ["The flight is at 6:40 on Saturday, need to leave at 4", ["Flight | 01-02T18:40 ?", "Leave | 01-02T16:00 ?"]],
    ["Я в понедельник улетаю в 6:40 утра, выехать надо в 4.", ["Я улетаю | 01-04T06:40", "Выехать | 01-04T04:00"]],
    ["Напомни мне короче это самое про собрание в школе, оно вроде в четверг в шесть", ["Собрание в школе | 12-31T18:00"]],
    ["так, во-первых, позвонить в жэк. во-вторых, заказать воду. в-третьих, записать кота к ветеринару на субботу", ["Позвонить в жэк | -", "Заказать воду | -", "Записать кота к ветеринару | 01-02"]],
    ["1. сдать отчет до 5 января 2. поменять пароль", ["Сдать отчет | 01-05", "Поменять пароль | -"]],
    ["завтра в 10 созвон с командой, в час обед с Машей", ["Созвон с командой | 12-29T10:00", "Обед с Машей | 12-29T13:00"]],
    ["Так, смотри, что мне надо не забыть. Завтра в десять утра созвон с командой, напомни за полчаса. Потом вечером, часов в семь, набрать маму. В среду до обеда забрать посылку с почты.", ["Созвон с командой | 12-29T10:00 lead 30", "Набрать маму | 12-29T19:00", "До обеда забрать посылку с почты | 12-30"]],
    ["потом вечером часов в 7 набрать маму в среду до обеда забрать посылку с почты", ["Набрать маму | 12-28T19:00", "До обеда забрать посылку с почты | 12-30"]],
    ["Tomorrow at 10 a call with the team. Then in the evening, around seven, call mom", ["Call with the team | 12-29T10:00", "Call mom | 12-29T19:00"]],
    ["Domani alle 10 riunione. Poi la sera alle 7 chiamare mamma", ["Riunione | 12-29T10:00", "Chiamare mamma | 12-29T19:00"]],
    ["tomorrow evening, around eight, call mom", ["Call mom | 12-29T20:00"]],
    ["walk around 3 parks on Friday", ["Walk around 3 parks | 01-01 ?"]],
    ["ок, я спать, завтра в 9 разбуди", ["Разбуди | 12-29T09:00"]],
    ["окей, запиши: код от домофона 4512, квартира 38", []],
    ["Надо посмотреть, что вообще списывается каждый месяц", ["Посмотреть, что вообще списывается | -"]],
    ["So basically tomorrow I need to call the bank, uh, before noon I guess", ["Call the bank before | 12-29T12:00"]],
    ["Allora, domani devo chiamare l'idraulico verso le dieci. Ah, e venerdì cena da Marco alle otto.", ["Chiamare l'idraulico | 12-29T10:00", "Cena da Marco | 01-01T20:00 ?"]],
    ["завтра в три часа поиграть в доту, завтра в шесть помыть полы и тринадцатого день рождения Маши каждый год", ["Поиграть в доту | 12-29T15:00", "Помыть полы | 12-29T18:00", "День рождения Маши | 01-13"]],
    ["п'ятого подзвонити мамі, а двадцять першого оплатити інтернет", ["Подзвонити мамі | 01-05", "Оплатити інтернет | 01-21"]],
    ["купить подарок для второго сына, с первого раза сдать экзамен", ["Купить подарок для второго сына, с первого раза сдать экзамен | -"]],
  ])("%s", (text, plans) => { expect(plain(read(text))).toEqual(plans); });
});

describe("a model on a server leads", () => {
  const item = (title: string, due: Date | null, allDay = false, more: Partial<StructureItem> = {}): StructureItem => ({ kind: "task", title, dueAt: due === null ? null : toOffsetIso(due), allDay, repeat: null, ...more });
  const led = (text: string, model: StructureItem[]): string[] => plain(mergeSaid(model, read(text), [{ text, at: NOW.getTime() }], NOW, true));
  it("its names and dates are the answer, junk of the rules goes away", () => {
    expect(led("сыну таблетку в 8 вечера, себе в 10", [item("Дать сыну таблетку", new Date(2026, 11, 28, 20)), item("Принять таблетку", new Date(2026, 11, 28, 22))])).toEqual(["Дать сыну таблетку | 12-28T20:00", "Принять таблетку | 12-28T22:00"]);
    expect(led("Он приедет завтра. Купить корм", [item("Купить корм коту", null)])).toEqual(["Купить корм коту | -"]);
  });
  it("a certain plan that it has missed stays, one of two weekdays too", () => {
    expect(led("Каждый вторник и четверг в 7 вечера зал", [item("Пойти в зал", new Date(2026, 11, 29, 19), false, { repeat: "weekly" })])).toHaveLength(2);
    expect(led("Завтра в 10 стоматолог. Позвонить маме в субботу", [item("Стоматолог", new Date(2026, 11, 29, 10))])).toEqual(["Стоматолог | 12-29T10:00", "Позвонить маме | 01-02"]);
  });
  it("an hour that reads two ways stays a question, whichever half of the day it has picked", () => {
    expect(led("завтра о сьомій повечеряти з мамою", [item("Повечеряти з мамою", new Date(2026, 11, 29, 7))])).toEqual(["Повечеряти з мамою | 12-29T19:00 ?"]);
    expect(led("завтра о сьомій повечеряти з мамою", [item("Вечеря", new Date(2026, 11, 29, 19))])).toEqual(["Вечеря | 12-29T19:00 ?"]);
  });
  it("a certain hour is not turned into the evening, and a day that was never said is asked about", () => {
    expect(led("завтра о дев'ятій замовити вечерю", [item("Замовити вечерю", new Date(2026, 11, 29, 21))])).toEqual(["Замовити вечерю | 12-29T09:00"]);
    expect(led("Полить цветы", [item("Полить цветы", new Date(2027, 0, 20), true)])).toEqual(["Полить цветы | 01-20 ?"]);
  });
});

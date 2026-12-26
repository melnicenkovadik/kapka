import { describe, expect, it } from "vitest";
import { FRESH } from "../../eval/fresh";
import { SECOND } from "../../eval/fresh-second";
import { FIFTH } from "../../eval/fresh-fifth";
import { FOURTH } from "../../eval/fresh-fourth";
import { THIRD } from "../../eval/fresh-third";
import { TESTER } from "../../eval/tester";
import { judge, when } from "../../eval/times-score";
import { structureText, type StructureItem } from "./heuristic";
import { mergeSaid, newPlans } from "./new-plans";

/** Thursday. */
const NOW = new Date(2026, 11, 24, 10, 0);
const plansOf = (text: string): StructureItem[] => structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items;
const shown = (text: string): string[] => plansOf(text).map((item) => `${item.isDoubtful === true ? "? " : ""}${item.title} ${when(item)}`);

// A missed plan or a question is bad; a day or an hour that nobody said, with a tick, is the worst this app can do.
it.each([...TESTER, ...FRESH, ...SECOND, ...THIRD, ...FOURTH, ...FIFTH].map((sample) => [sample.text.slice(0, 80), sample] as const))("no wrong time with a tick: %s", (_, sample) => {
  expect(judge(sample, plansOf(sample.text))).not.toBe("wrong");
});

describe("the right plans", () => {
  it.each<[string, string[]]>([
    // A number of a room is no day; a day beside an hour still is.
    ["Завтра лікар кабінет 12 о 9:30", ["Лікар кабінет 12 25T09:30"]],
    ["завтра врач кабинет 12 в 9:30", ["Врач кабинет 12 25T09:30"]],
    ["tomorrow dentist room 12 at 9:30", ["Dentist room 12 25T09:30"]],
    ["двадцять дев'ятого о пів на восьму концерт", ["Концерт 29T07:30"]],
    // The last said wins.
    ["завтра о п'ятій, ой ні, о шостій забрати посилку", ["Забрати посилку 25T18:00"]],
    ["завтра в пять, вернее в шесть забрать посылку", ["Забрать посылку 25T18:00"]],
    ["call Ann on Friday, no wait, Saturday at 3 pm", ["Call Ann 26T15:00"]],
    // Whatever stands between a plan and its correction, the right date takes the place of the wrong one.
    ["завтра о десятій зустріч з Оленою на Подолі на годину нагадай за тридцять хвилин, ні не завтра а в суботу, і ще купить корм коту в понеділок ввечері", ["Зустріч з Оленою на Подолі 26T10:00", "Купить корм коту 28T19:00"]],
    ["Завтра в 10 забрать документы у нотариуса. Нет, в 11.", ["Забрать документы у нотариуса 25T11:00"]],
    ["Call the insurance company tomorrow at 9 am. No, wait. On Monday.", ["Call the insurance company 28T09:00"]],
    // A correction that finds no plan takes the tick from the nearest one, and is no plan itself.
    ["у суботу о 10 басейн, ні", ["? Басейн, ні 26T10:00"]],
    ["через дві години таблетка, ні, через три", ["? Таблетка, ні, через три 24T12:00"]],
    ["Завтра о 9 лікар, у суботу кіно, ні, о 13", ["Лікар 25T09:00", "? Кіно 26"]],
    ["зустріч завтра о 10, а потім о 12, а потім о 15", ["Зустріч 25T10:00", "? Зустріч 25T12:00", "? Зустріч 25T15:00"]],
    ["Напомни за два часа до ужина, ужин в субботу в восемь", ["? Ужин 26T20:00"]],
    // Every day and every hour of a repeat.
    ["кожного вівторка і четверга о 18:00 англійська", ["Англійська 29T18:00 weekly", "Англійська 24T18:00 weekly"]],
    ["каждый вторник и четверг в 18:00 английский", ["Английский 29T18:00 weekly", "Английский 24T18:00 weekly"]],
    ["twice a day at 8 am and 8 pm take the pills", ["Take the pills 25T08:00 daily", "Take the pills 24T20:00 daily"]],
    ["every three weeks at 9 am water the cactus", ["? Every three weeks water the cactus 25T09:00"]],
    // What was done.
    ["у понеділок їздили до нотаріуса о десятій і все підписали", []],
    ["в понедельник ездили к нотариусу в десять и всё подписали", []],
    ["on Monday we went to the notary at ten and signed everything", []],
    ["записала маму до лікаря в понеділок о десятій", ["? Записала маму до лікаря 28T10:00"]],
    // Minutes in words.
    ["tomorrow at five fifty in the evening train home", ["Train home 25T17:50"]],
    ["послєзавтра утром в шість тридцять виїхати в Карпати", ["Виїхати в Карпати 26T06:30"]],
    ["завтра о пів на третю відвезти Софійку на малювання", ["Відвезти Софійку на малювання 25T14:30"]],
    // The corrected hour keeps the part of the day. Where that is half a day away, the person is asked.
    ["У п'ятницю о шостій вечора кіно з Сашком у Планеті. Хоча ні, о восьмій", ["Кіно з Сашком у Планеті 25T20:00"]],
    ["завтра о 10 ранку лікар, ой ні, о дев'ятій", ["Лікар 25T09:00"]],
    ["завтра о 6 біг вранці, ні, о 7", ["Біг 25T07:00"]],
    ["завтра в два часа дня врач, нет, в три", ["Врач 25T15:00"]],
    ["dinner with Ann tomorrow at 7 pm, no, eight", ["Dinner with Ann 25T20:00"]],
    ["at 11 am tomorrow meeting, no, at 1", ["Meeting 25T13:00"]],
    ["зустріч завтра о 19:00, ні, о 9:00", ["? Зустріч 25T09:00"]],
    ["завтра тренування ввечері, ні, о 7", ["? Тренування 25T19:00"]],
    // A bare number that may be a day or an hour.
    ["Масаж 28 грудня о 17:00, ой 29", ["? Масаж, ой 29 28T17:00"]],
    ["dinner at 5, Main street no 12", ["Dinner, Main street no 12 24T17:00"]],
    // What is called off is no plan.
    ["Ні, я не піду завтра на зустріч о третій", []],
    ["No meeting on Monday, it moved to Wednesday at 2 pm", ["? It moved to 30T14:00"]],
    ["зустріч з понеділка о 10 перенесли на середу о 14:00", ["Зустріч перенесли 30T14:00"]],
    ["Встречу в среду в 10 отменили, созвон в четверг в 12", ["Созвон 31T12:00"]],
    ["Нарада завтра о 10. Її скасували.", ["? Нарада 25T10:00"]],
    ["Зустріч завтра о 10, Олі не буде", ["? Зустріч, Олі не буде 25T10:00"]],
    ["завтра о 9 написати Олі, що не прийду", ["Написати Олі, що не прийду 25T09:00"]],
    ["не забути завтра о 9 паспорт", ["Паспорт 25T09:00"]],
    ["скасувати бронь завтра о 10", ["Скасувати бронь 25T10:00"]],
    ["the 3 pm call on Friday", ["Call 25T15:00"]],
    // The days go in order.
    ["у вівторок аналізи, у середу результати і в четвер о 15:30 терапевт", ["? Аналізи 29", "Результати 30", "Терапевт 31T15:30"]],
  ])("%s", (text, expected) => expect(shown(text)).toEqual(expected));

  it("a lead belongs to the plan it was said with", () => {
    const [first, second] = plansOf("завтра об одинадцятій зустріч нагадай за тридцять хвилин і ще купить корм коту в понеділок ввечері");
    expect(first).toMatchObject({ title: "Зустріч", kind: "event", lead: 30 });
    expect(second).toMatchObject({ title: "Купить корм коту", kind: "reminder" });
    expect(second?.lead).toBeUndefined();
  });
});

describe("after the rules", () => {
  const moment = (item: StructureItem) => ({ title: item.title, dueAt: item.dueAt === null ? null : Date.parse(item.dueAt), repeat: item.repeat, quote: item.quote });

  it("two plans of one repeat are both made, and sorting again makes no third", () => {
    const [first, second] = plansOf("кожного вівторка і четверга о 18:00 англійська").map(moment);
    if (first === undefined || second === undefined) throw new Error("two plans expected");
    expect(newPlans([second], [first])).toEqual([second]);
    expect(newPlans([first, second], [first, second])).toEqual([]);
  });

  it("a model does not bring back a plan that was called off", () => {
    const text = "Ні, я не піду завтра на зустріч о третій";
    const wrong: StructureItem = { kind: "event", title: "Зустріч", dueAt: "2026-12-25T15:00:00+02:00", allDay: false, repeat: null };
    expect(mergeSaid([wrong], plansOf(text), [{ text, at: NOW.getTime() }], NOW).filter(({ isDoubtful }) => isDoubtful !== true)).toEqual([]);
  });

  it("a model does not bring back the hour that was taken back", () => {
    const text = "завтра о п'ятій, ой ні, о шостій забрати посилку";
    const wrong: StructureItem = { kind: "reminder", title: "Посилка на пошті", dueAt: "2026-12-25T17:00:00+02:00", allDay: false, repeat: null };
    expect(mergeSaid([wrong], plansOf(text), [{ text, at: NOW.getTime() }], NOW).filter(({ dueAt, isDoubtful }) => dueAt !== null && isDoubtful !== true).map(when)).toEqual(["25T18:00"]);
  });
});

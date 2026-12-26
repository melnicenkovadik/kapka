import { describe, expect, it } from "vitest";
import { toOffsetIso } from "./dates";
import { structureText, type StructureItem } from "./heuristic";
import { mergePlans } from "./new-plans";
import { saidDates } from "./parse-date";

// Thursday, 24 December 2026, 10:00. Russian in the letters of a Ukrainian recogniser, and the other way round.
const NOW = new Date(2026, 11, 24, 10, 0);
const sort = (text: string) => structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] });
const read = (text: string): string[] => sort(text).items.map(({ title, dueAt, allDay, repeat }) => `${title} | ${dueAt?.slice(5, allDay ? 10 : 16)} | ${repeat ?? "-"}`);

describe("wrong endings", () => {
  it.each<[string, string]>([
    ["Повторяю ще каждой вторник на 5 утра Олену на роботу Нужна.", "Олену на роботу | 12-29T05:00 | weekly"],
    ["каждый вторнік в 7 вечера бассейн", "Бассейн | 12-29T19:00 | weekly"],
    ["кожну середа о 18 англійська", "Англійська | 12-30T18:00 | weekly"],
    ["каждую пятниця в 9 утра планерка", "Планерка | 12-25T09:00 | weekly"],
    ["щовівторка о 19 басейн", "Басейн | 12-29T19:00 | weekly"],
    ["каждой день в 8 утро пить таблетки", "Пить таблетки | 12-25T08:00 | daily"],
    ["каждое утра делать зарядку", "Делать зарядку | 12-25T09:00 | daily"],
    ["кожного вечір поливати квіти", "Поливати квіти | 12-24T19:00 | daily"],
    ["каждый місяц 5 числа платить за квартиру", "Платить за квартиру | 01-05 | monthly"],
    ["5 январь в 10 утра забрать паспорт", "Забрать паспорт | 01-05T10:00 | -"],
    ["15 січні о 12 здати звіт", "Здати звіт | 01-15T12:00 | -"],
    ["послезавтро в 6 вечір забрать посылку", "Забрать посылку | 12-26T18:00 | -"],
    ["в субота о 11 прибрати на балконі", "Прибрати на балконі | 12-26T11:00 | -"],
  ])("%s", (text, expected) => expect(read(text)).toEqual([expected]));
  it.each(["среди друзей было весело", "серед друзів було весело", "каждый раз забываю зонт", "кожен має право на помилку", "мені 5 маю на увазі"])("is no date: %s", (text) => {
    expect(sort(text).items.filter(({ dueAt, repeat }) => dueAt !== null || repeat !== null)).toEqual([]);
  });
});

describe("the talk around a plan is not its name", () => {
  it.each<[string, string]>([
    ["короче завтра в 9 надо маму на вокзал отвезти", "Маму на вокзал отвезти"],
    ["нагадую завтра о 9 здати аналізи", "Здати аналізи"],
    ["значить завтра о 10 Олега зустріти треба", "Олега зустріти"],
    ["повторюю ще раз у п'ятницю о 12 забрати торт", "Забрати торт"],
    ["завтра маме лекарство нужно", "Маме лекарство"],
  ])("%s", (text, title) => {
    expect(sort(text).items.map((item) => item.title)).toEqual([title]);
    expect(sort(text).title).toBe(title);
  });
  it("a word that belongs to the sentence stays", () => {
    expect(sort("повторюю іспанські дієслова щодня о 19").items[0]?.title).toBe("Повторюю іспанські дієслова");
    expect(sort("завтра зробити все, що треба").items[0]?.title).toBe("Зробити все, що треба");
  });
});

describe("the name of a model", () => {
  const at = toOffsetIso(new Date(2026, 11, 29, 5));
  const plan = (title: string, patch: Partial<StructureItem> = {}): StructureItem => ({ title, kind: "reminder", dueAt: at, allDay: false, repeat: null, ...patch });
  const text = "каждый вторник в 5 утра Олену на работу";
  const merge = (rule: string, model: string) => mergePlans([plan(model)], [plan(rule, { repeat: "weekly" })], saidDates(text, NOW), NOW);
  it("takes the place of one with a piece of the talk in it; the time and the repeat stay with the rules", () => {
    expect(merge("Там короче Олену на роботу", "Олену на роботу")).toMatchObject([plan("Олену на роботу", { repeat: "weekly" })]);
  });
  it.each([["Олену на роботу", "Олену"], ["Там короче Олену на роботу", "Зустріч з Оленою"]])("does not take the place of %s: %s", (rule, model) => {
    expect(merge(rule, model)[0]?.title).toBe(rule);
  });
});

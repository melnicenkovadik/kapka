import { expect, it } from "vitest";
import { structureText } from "./heuristic";

/** Phrases from research/RECHECK-25.md and research/RECHECK-REGRESSIONS.md. Thursday, 24 December 2026, 10:00. */
const NOW = new Date(2026, 11, 24, 10);
const plans = (text: string) => structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items
  .map(({ title, dueAt, allDay, repeat, lead }) => [title, dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16), ...(repeat === null ? [] : [repeat]), ...(lead === undefined ? [] : [lead])].join(" | "));

it.each([
  // 19: the hour of an order to remind.
  ["Створи нагадування на 16 подзвонити мамі завтра", "Подзвонити мамі | 12-25T16:00"],
  ["Створи нагадування на шістнадцяту подзвонити мамі завтра", "Подзвонити мамі | 12-25T16:00"],
  ["Создай напоминание на 16 позвонить маме завтра", "Позвонить маме | 12-25T16:00"],
  ["Set a reminder for 4 to call mom tomorrow", "Call mom | 12-25T16:00"],
  // 20: a clock with a dot beside a day or a repeat. Without them, and with a month, it is a date.
  ["Call Sam on Friday 9.05", "Call Sam | 12-25T09:05"],
  ["Зустріч у п'ятницю на 9.05", "Зустріч | 12-25T09:05"],
  ["Щодня 9.05 пити таблетки", "Пити таблетки | 12-25T09:05 | daily"],
  ["every monday 9.05 standup", "Standup | 12-28T09:05 | weekly"],
  ["Подати звіт до 9.05", "Подати звіт | 05-09"],
  ["щомісяця 5.01 платити за квартиру", "Платити за квартиру | 01-05 | monthly"],
  // R3: hours together with minutes.
  ["через годину і двадцять хвилин вийти", "Вийти | 12-24T11:20"],
  ["через дві години десять хвилин вийняти пиріг", "Вийняти пиріг | 12-24T12:10"],
  ["через час и двадцать минут выйти", "Выйти | 12-24T11:20"],
  ["in one hour and twenty minutes call Bob", "Call Bob | 12-24T11:20"],
  ["in an hour and twenty minutes call Bob", "Call Bob | 12-24T11:20"],
  ["через годину двадцять вийти", "Вийти | 12-24T11:20"],
  // R13: a meal of the evening is not at seven in the morning, unless the person says so.
  ["в субботу в семь ужин с Олей", "Ужин с Олей | 12-26T19:00"],
  ["завтра о восьмій вечеря з батьками", "Вечеря з батьками | 12-25T20:00"],
  ["dinner with Olya at seven on saturday", "Dinner with Olya | 12-26T19:00"],
  ["завтра у батьків на вечерю о сьомій", "У батьків на вечерю | 12-25T19:00"],
  ["завтра вранці о восьмій приготувати вечерю", "Приготувати вечерю | 12-25T08:00"],
  ["купити хліб на вечерю завтра о дев'ятій", "Купити хліб на вечерю | 12-25T09:00"],
  // 13: a lead only where it is said.
  ["Зустріч завтра о 12:00, нагадай за 15 хвилин", "Зустріч | 12-25T12:00 | 15"],
  ["Meeting tomorrow at 12:00", "Meeting | 12-25T12:00"],
])("%s", (text, plan) => expect(plans(text)).toEqual([plan]));

it("R7: a sentence that does not begin with its verb is a plan too", () => {
  for (const [text, words, when] of [
    ["завтра в школу принести гроші", /гроші/, "12-25"], ["в понеділок на дев'яту в податкову взяти паспорт", /паспорт/, "12-28T09:00"], ["завтра к девяти приехать в офис", /офис/, "12-25T09:00"],
    ["вчора був у лікаря завтра купити ліки", /ліки/, "12-25"], ["yesterday I talked to Bob tomorrow call Alice", /Alice/, "12-25"], ["tomorrow night take out the trash", /trash/, "12-25T19:00"],
  ] as const) {
    const found = plans(text);
    expect(found, text).toHaveLength(1);
    expect(found[0]).toMatch(words);
    expect(found[0]?.split(" | ")[1]).toBe(when);
  }
  expect(plans("yesterday the weather was bad")).toEqual([]);
});

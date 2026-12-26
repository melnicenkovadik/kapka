import { describe, expect, it } from "vitest";
import { structureText } from "./heuristic";

const plans = (text: string, locale = "uk") =>
  structureText({ text, locale, timezone: "Europe/Rome", source: "voice", folders: [], now: new Date("2026-12-24T09:00:00.000Z") })
    .items.map(({ title, dueAt, isDoubtful }) => `${title} ${dueAt?.slice(5, 16)}${isDoubtful === true ? " ?" : ""}`);

/** Dictation always ends a sentence with a mark, and the last plan may end with its hour or part of the day. */
describe("the last plan of a sentence that ends with a mark", () => {
  it.each([
    ["uk", "У вівторок о 9:30 ранку стоматолог, і купити молоко сьогодні ввечері", ["Стоматолог 12-29T09:30", "Купити молоко 12-24T19:00"]],
    ["ru", "Во вторник в 9:30 стоматолог, и купить молоко сегодня вечером", ["Стоматолог 12-29T09:30", "Купить молоко 12-24T19:00"]],
    ["en", "Dentist on Tuesday at 9:30, and buy milk this evening", ["Dentist 12-29T09:30", "Buy milk 12-24T19:00"]],
    ["uk", "Завтра о 9 нарада, і подзвонити мамі в суботу о 7 вечора", ["Нарада 12-25T09:00", "Подзвонити мамі 12-26T19:00"]],
    ["uk", "Завтра о 9 нарада і подзвонити мамі в суботу ввечері", ["Нарада 12-25T09:00", "Подзвонити мамі 12-26T19:00"]],
  ])("%s: %s", (locale, text, expected) => {
    for (const mark of ["", ".", "!", "..."]) expect(plans(text + mark, locale), mark).toEqual(expected);
  });
});

describe("a comma between the day and the hour", () => {
  it.each([
    ["uk", "Може, в суботу, о п’ятій у кіно.", ["У кіно 12-26T17:00 ?"]],
    ["ru", "Может, в субботу, в пять в кино.", ["В кино 12-26T17:00 ?"]],
    ["en", "Maybe on Saturday, at five, go to the cinema.", ["Go to the cinema 12-26T17:00 ?"]],
    ["uk", "В суботу, о п’ятій кіно.", ["Кіно 12-26T17:00"]],
  ])("%s: %s", (locale, text, expected) => expect(plans(text, locale)).toEqual(expected));
});

it.each([["es", "Mañana a las 9 comprar leche y pan,", "Mañana a las 9 comprar leche y pan."], ["uk", "Завтра о 9 купити хліб,", "Завтра о 9 купити хліб."]])("%s: a dictated text that stops at a comma ends with a full stop", (locale, text, expected) => {
  expect(structureText({ text, locale, timezone: "Europe/Rome", source: "voice", folders: [], now: new Date("2026-12-24T09:00:00.000Z") }).cleanText).toBe(expected);
});

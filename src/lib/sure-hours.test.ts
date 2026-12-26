import { expect, it } from "vitest";
import { structureText } from "./heuristic";

/** The three rules of SPEC 24.6-24.7, on phrases beside those in eval/corpus.ts. "?" is a plan without a tick. Thursday, 24 December 2026, 10:00. */
const NOW = new Date(2026, 11, 24, 10);
const plans = (text: string) => structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items
  .map(({ title, dueAt, allDay, repeat, isDoubtful }) => [`${isDoubtful === true ? "? " : ""}${title}`, dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16), ...(repeat === null ? [] : [repeat])].join(" | "));

it.each([
  // What was said stays: minutes, a 24-hour clock and a part of the day are not moved by a word nearby.
  ["завтра о 7 ранку вечеря з командою", "Вечеря з командою | 12-25T07:00"],
  ["завтра о пів на восьму вечеря", "? Вечеря | 12-25T07:30"],
  ["завтра о дев'ятій нарада, ввечері кіно", "Нарада | 12-25T09:00"],
  // An hour that reads two ways is asked about, with the likelier one.
  ["завтра о сьомій повечеряти з мамою", "? Повечеряти з мамою | 12-25T19:00"],
  ["завтра на 16 подзвонити Олегу", "Подзвонити Олегу | 12-25T16:00"],
  // At ten in the morning "today at seven" is still ahead only in the evening. A story stays a story.
  ["сьогодні о 7 подзвонити", "? Подзвонити | 12-24T19:00"],
  ["call Bob today at 7", "? Call Bob | 12-24T19:00"],
  // A day and nothing the rules know: asked, not dropped.
  ["завтра в 3 магазини зайти", "? В 3 магазини зайти | 12-25"],
  // "From ... to": hours are a length, days are the person's to look at.
  ["завтра з 9 до пів на одинадцяту нарада", "Нарада | 12-25T09:00"],
  ["Відпустка з 5 по 10 січня", "? Відпустка | 01-05"],
  ["з понеділка по п'ятницю о 9 стендап", "? Стендап | 12-25T09:00 | weekdays"],
  ["from Monday every day at 9 standup", "Standup | 12-28T09:00 | daily"],
  ["завтра буде перевірка опалення", "? Перевірка опалення | 12-25"],
  ["tomorrow there will be a boiler check", "? Boiler check | 12-25"],
  ["завтра день відкритих дверей у школі", "? День відкритих дверей у школі | 12-25"],
  // "From 5 to 7" may count things.
  ["завтра о 10 подзвонити з 5 до 7 людей", "? Подзвонити з 5 до 7 людей | 12-25T10:00"],
  ["завтра з 5 до 7 людей прийде", "? Людей прийде | 12-25T17:00"],
  ["завтра купити з 5 до 7 яблук", "? Купити яблук | 12-25T17:00"],
  ["завтра з 9 до 11 нарада", "Нарада | 12-25T09:00"],
  ["завтра до 12 здати звіт", "Здати звіт | 12-25T12:00"],
])("%s", (text, plan) => expect(plans(text)[0]).toEqual(plan));

it.each(["today at 9 I met Oleh", "сьогодні о 9 була зустріч", "завтра буде дощ", "завтра о 9 буде дощ", "tomorrow it will rain", "у неділю мороз мінус десять", "завтра буде важкий день", "tomorrow is Friday", "у 2027 році було тепло"])("nothing to do: %s", (text) => expect(plans(text)).toEqual([]));

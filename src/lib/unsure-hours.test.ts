import { expect, it } from "vitest";
import { finishEdit } from "@/kapka-ai/prompts";
import { parseTitles } from "./ask";
import { checklistFrom, structureText, titlesFrom, type StructureItem } from "./heuristic";
import { mergeSaid, readShown } from "./new-plans";
import { placeNote, sortNote } from "./note-tasks";
import { toOffsetIso } from "./dates";
import { findDates } from "./length";
import { splitAdded } from "./said-parts";
import { joinSpeech } from "./speech-text";
import { cleanFrom, withoutAnswered } from "./unsure-hours";

/** Kapka's pack writes " (?)" after an hour it did not hear for sure. "?" is a plan without a tick. Thursday, 24 December 2026, 10:00. */
const NOW = new Date(2026, 11, 24, 10);
const input = (text: string) => ({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice" as const, folders: [{ id: "work", name: "Робота" }] });
const show = (items: readonly StructureItem[]) => items.map(({ title, dueAt, allDay, isDoubtful }) => `${isDoubtful === true ? "? " : ""}${title} | ${dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16)}`);

it.each<[string, string[]]>([
  ["Завтра о 1:30 (?) зустріч з братом.", ["? Зустріч з братом | 12-25T13:30"]],
  ["Зустріч з братом завтра о 1:30 (?).", ["? Зустріч з братом | 12-25T13:30"]],
  ["Завтра в 5:45 (?) встреча с братом.", ["? Встреча с братом | 12-25T17:45"]],
  ["Tomorrow at 5:15 (?), call my brother.", ["? Call my brother | 12-25T17:15"]],
  ["Tomorrow at 7:15 (?) PM call my brother.", ["? Call my brother | 12-25T19:15"]],
  ["Нагадай завтра о 9:45 (?) подзвонити мамі.", ["? Подзвонити мамі | 12-25T09:45"]],
  // Only the hour with the mark is asked about.
  ["Завтра о 8:15 нарада. О 1:30 (?) обід з Олею завтра.", ["Нарада | 12-25T08:15", "? Обід з Олею | 12-25T13:30"]],
  ["Завтра о 8:15 нарада, а о 1:30 (?) подзвонити Олі.", ["Нарада | 12-25T08:15", "? Подзвонити Олі | 12-25T13:30"]],
  // The person has taken the unsure hour back themselves.
  ["Завтра о 1:30 (?) зустріч з братом, ні, о 2:45.", ["Зустріч з братом | 12-25T14:45"]],
  // The end of a length and the hour of a repeat are hours too.
  ["Завтра з 9:00 до 10:30 (?) нарада.", ["? Нарада | 12-25T09:00"]],
  ["Завтра з 9:15 (?) до 10:30 нарада.", ["? Нарада | 12-25T09:15"]],
  ["Щодня о 7:15 (?) пробіжка.", ["? Пробіжка | 12-25T07:15"]],
  ["Завтра о 9:15 (?) нарада, нагадай за 15 хвилин.", ["? Нарада | 12-25T09:15"]],
  ["Завтра о 6:30 (?) купити молоко, хліб і сир.", ["? Купити молоко, хліб і сир | 12-25T18:30"]],
  // The rules take a score for an hour, with the mark or without it. With it they at least ask.
  ["Рахунок у матчі був 2:30 (?).", ["? Рахунок у матчі був | 12-24T14:30"]],
  // Typed by the person: it is their word, and it stays.
  ["Завтра купити торт (?) для Олі", ["Купити торт (?) для Олі | 12-25"]],
])("%s", (text, plans) => {
  const found = structureText(input(text));
  expect(show(found.items)).toEqual(plans);
  if (text.includes("торт")) return expect(found.cleanText).toContain("торт (?)");
  expect([found.title, ...found.tags, ...titlesFrom(input(text)), ...found.items.map(({ title }) => title)].join(" ")).not.toContain("?)");
  // The text keeps the mark, so that the person sees which hour it is. A checklist is made of things.
  if (found.cleanText.includes("- [ ]")) expect(found.cleanText).not.toContain("(?)");
  else expect(found.cleanText).toBe(text);
});

const TEXT = "Завтра о 1:30 (?) зустріч з братом.";
const SURE: StructureItem = { kind: "event", title: "Зустріч з братом", dueAt: toOffsetIso(new Date(2026, 11, 25, 13, 30)), allDay: false, repeat: null };
it("a model is no surer of the hour than the one who heard it", () => {
  const parts = [{ text: TEXT, at: NOW.getTime() }];
  expect(show(mergeSaid([SURE], structureText(input(TEXT)).items, parts, NOW))).toEqual(["? Зустріч з братом | 12-25T13:30"]);
  // Of its own, where the rules found nothing.
  expect(show(mergeSaid([SURE], [], parts, NOW))).toEqual(["? Зустріч з братом | 12-25T13:30"]);
});

it.each(["Завтра о 1:30 зустріч з братом.", "Завтра о 13:30 зустріч з братом."])("a clean text that has lost the mark does not make the hour sure: %s", (clean) => {
  const parts = [{ text: TEXT, at: NOW.getTime() }];
  expect(show(readShown([SURE], clean, parts, (some) => some.flatMap(({ text }) => structureText(input(text)).items)) ?? [])).toEqual(["? Зустріч з братом | 12-25T13:30"]);
});

it("a model on the phone is not shown the mark, and its plan is asked about", async () => {
  const asked: string[] = [];
  const answers = [
    { plans: [{ quote: "Завтра о 1:30 зустріч з братом", title: "Зустріч з братом", kind: "event", day: "завтра", time: "о 1:30" }] },
    { folder: "Робота", title: "Зустріч з братом", tags: ["брат"] },
  ];
  const ask = async (question: { input: string }) => { asked.push(question.input); return JSON.stringify(answers[asked.length - 1]); };
  const found = await sortNote(ask, input(TEXT));
  expect(show(found.items)).toEqual(["? Зустріч з братом | 12-25T13:30"]);
  expect([found.title, found.cleanText]).toEqual(["Зустріч з братом", TEXT]);
  await placeNote(async (question) => { asked.push(question.input); return "{}"; }, input(TEXT));
  expect(asked).toHaveLength(3);
  expect(asked.join("\n")).not.toContain("(?)");
});

it("titles of a model, a list of things to do and a corrected text", () => {
  expect(parseTitles("1. Зустріч о 1:30 (?) з братом\n2. Торт (?)")).toEqual(["Зустріч о 1:30 з братом", "Торт (?)"]);
  const edit = (action: "title" | "extract" | "fix" | "custom", text: string) => finishEdit({ text }, { action, text: TEXT, locale: "uk-UA", instruction: "" });
  expect(edit("title", "Зустріч о 1:30 (?)")).toBe("Зустріч о 1:30");
  expect(edit("extract", "- [ ] Зустріч з братом завтра о 1:30 (?)")).toBe("- [ ] Зустріч з братом завтра о 1:30");
  // Correcting the marks is no answer to the question which hour it was. What the person asks for in words is done.
  expect(checklistFrom("Подзвонити мамі о 1:30 (?). Потім зустріч", NOW)).toBe("- [ ] Подзвонити мамі о 1:30\n- [ ] Потім зустріч");
  expect(edit("fix", "Завтра о 1:30 зустріч з братом!")).toBe("Завтра о 1:30 (?) зустріч з братом!");
  expect(edit("custom", "Завтра о 1:30 зустріч з братом!")).toBe("Завтра о 1:30 зустріч з братом!");
});

it("the mark cuts no sentence, no colour and no dictation in two", () => {
  const LONG = "Завтра о 1:30 (?) зустріч з братом біля старого вокзалу у Львові.";
  // The person took the mark out: the sentence is the old one, and its "tomorrow" is the old day.
  expect(splitAdded(LONG.replace(" (?)", ""), [LONG])).toEqual({ old: LONG.replace(" (?)", ""), added: "" });
  expect(splitAdded(`${LONG} Купити хліб.`, [LONG])).toEqual({ old: LONG, added: "Купити хліб." });
  expect(findDates(TEXT, NOW).map(({ from, to }) => TEXT.slice(from, to))).toEqual(["Завтра о 1:30"]);
  expect(joinSpeech("Завтра о 1:30 (?) зустріч з братом", "зустріч з братом біля вокзалу")).toBe("Завтра о 1:30 (?) зустріч з братом біля вокзалу");
  expect(joinSpeech("Купити хліб.", TEXT)).toBe(`Купити хліб. ${TEXT}`);
});

it("another hour in front of the mark is the person's, a second unsure hour is not", () => {
  const second = "Завтра о 2:30 (?) зустріч з братом.";
  expect(withoutAnswered(second, TEXT)).toBe("Завтра о 2:30 зустріч з братом.");
  expect(withoutAnswered(`${TEXT} ${second}`, TEXT)).toBe(`${TEXT} ${second}`);
  expect(withoutAnswered(TEXT, TEXT)).toBe(TEXT);
  expect(cleanFrom(TEXT, "Купити завтра о 1:30 (?):\n- [ ] Хліб")).toBe("Купити завтра о 1:30:\n- [ ] Хліб");
  expect(withoutAnswered("О 3:45 (?) обід.", TEXT)).toBe("О 3:45 (?) обід.");
});

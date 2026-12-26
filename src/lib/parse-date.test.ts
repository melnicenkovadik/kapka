import { describe, expect, it } from "vitest";
import { dayKey } from "./dates";
import { findDates } from "./length";
import { parseDate } from "./parse-date";

// Wednesday, 23 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 23, 10, 0);
const read = (text: string, now = NOW) => {
  const p = parseDate(text, now);
  if (p.dueAt === null) return `none|${p.repeat ?? "-"}|${p.rest}`;
  const time = p.allDay ? "all-day" : `${String(p.dueAt.getHours()).padStart(2, "0")}:${String(p.dueAt.getMinutes()).padStart(2, "0")}`;
  return `${dayKey(p.dueAt)} ${time}|${p.repeat ?? "-"}|${p.rest}`;
};

describe("English", () => {
  it.each([
    ["call mom friday 6pm", "2026-12-25 18:00|-|call mom"],
    ["buy milk tomorrow at 9", "2026-12-24 09:00|-|buy milk"],
    ["buy milk tomorrow", "2026-12-24 all-day|-|buy milk"],
    ["dentist the day after tomorrow at 14:30", "2026-12-25 14:30|-|dentist"],
    ["check the oven in 20 minutes", "2026-12-23 10:20|-|check the oven"],
    ["check the oven in half an hour", "2026-12-23 10:30|-|check the oven"],
    ["stretch in an hour", "2026-12-23 11:00|-|stretch"],
    ["renew passport in two weeks", "2027-01-06 all-day|-|renew passport"],
    ["pay rent on january 5", "2027-01-05 all-day|-|pay rent"],
    ["pay rent on the 5th of january at 10am", "2027-01-05 10:00|-|pay rent"],
    ["report due 2027-02-01", "2027-02-01 all-day|-|report due"],
    ["dinner tonight", "2026-12-23 19:00|-|dinner"],
    ["dinner at 7 in the evening", "2026-12-23 19:00|-|dinner"],
    ["meet Ann at noon tomorrow", "2026-12-24 12:00|-|meet Ann"],
    ["take pills every day at 8am", "2026-12-24 08:00|daily|take pills"],
    ["standup every weekday at 9:30", "2026-12-24 09:30|weekdays|standup"],
    ["yoga every monday at 7pm", "2026-12-28 19:00|weekly|yoga"],
    ["pay internet monthly", "2026-12-23 all-day|monthly|pay internet"],
    ["call Bob at half past five", "2026-12-23 17:30|-|call Bob"],
    ["call Bob at quarter to six", "2026-12-23 17:45|-|call Bob"],
    ["wake up at 7 am", "2026-12-24 07:00|-|wake up"],
    ["review next friday", "2027-01-01 all-day|-|review"],
    ["plan next week", "2026-12-28 all-day|-|plan"],
    ["clean garage on the weekend", "2026-12-26 all-day|-|clean garage"],
    ["buy 2 lemons", "none|-|buy 2 lemons"],
    ["I may go home", "none|-|I may go home"],
  ])("%s", (text, expected) => expect(read(text)).toBe(expected));
});

describe("Ukrainian", () => {
  it.each([
    ["завтра о 9 купити молоко", "2026-12-24 09:00|-|купити молоко"],
    ["подзвонити мамі в п'ятницю о 18", "2026-12-25 18:00|-|подзвонити мамі"],
    ["подзвонити мамі в п’ятницю о 18:30", "2026-12-25 18:30|-|подзвонити мамі"],
    ["післязавтра об 11 стоматолог", "2026-12-25 11:00|-|стоматолог"],
    ["через 20 хвилин вимкнути духовку", "2026-12-23 10:20|-|вимкнути духовку"],
    ["через пів години зателефонувати", "2026-12-23 10:30|-|зателефонувати"],
    ["через дві години випити ліки", "2026-12-23 12:00|-|випити ліки"],
    ["через тиждень здати звіт", "2026-12-30 all-day|-|здати звіт"],
    ["25 грудня привітати бабусю", "2026-12-25 all-day|-|привітати бабусю"],
    ["5-го січня о 10 ранку сплатити оренду", "2027-01-05 10:00|-|сплатити оренду"],
    ["сплатити 25.01 рахунок", "2027-01-25 all-day|-|сплатити рахунок"],
    ["щодня о 8 ранку пити воду", "2026-12-24 08:00|daily|пити воду"],
    ["по буднях о 9:30 зідзвон", "2026-12-24 09:30|weekdays|зідзвон"],
    ["кожного понеділка о 19 йога", "2026-12-28 19:00|weekly|йога"],
    ["щоп'ятниці звіт", "2026-12-25 all-day|weekly|звіт"],
    ["завтра ввечері кіно", "2026-12-24 19:00|-|кіно"],
    ["завтра о 7 вечора кіно", "2026-12-24 19:00|-|кіно"],
    ["о пів на сьому забрати дитину", "2026-12-23 18:30|-|забрати дитину"],
    ["завтра о дев'ятій нарада", "2026-12-24 09:00|-|нарада"],
    ["завтра о 9 годині нарада", "2026-12-24 09:00|-|нарада"],
    ["наступного понеділка здати роботу", "2026-12-28 all-day|-|здати роботу"],
    ["опівдні обід", "2026-12-23 12:00|-|обід"],
    ["купити 2 лимони", "none|-|купити 2 лимони"],
    ["до 30 грудня подати документи", "2026-12-30 all-day|-|подати документи"],
  ])("%s", (text, expected) => expect(read(text)).toBe(expected));
});

describe("edges", () => {
  it("moves a time that already passed to tomorrow", () => expect(read("call at 9am")).toBe("2026-12-24 09:00|-|call"));
  it("keeps today's weekday when the time is still ahead", () => expect(read("gym wednesday at 6pm")).toBe("2026-12-23 18:00|-|gym"));
  it("takes today's weekday without an hour for the next week", () => {
    const thursday = new Date(2026, 11, 24, 10, 0);
    const due = (text: string) => { const { dueAt, allDay } = parseDate(text, thursday); return [dueAt?.toLocaleString("sv"), allDay]; };
    for (const text of ["до четверга надіслати кошторис", "У четвер зустріч", "send the estimate by Thursday"]) expect(due(text)).toEqual(["2026-12-31 00:00:00", true]);
    expect(due("у четвер о шостій вечора зустріч")).toEqual(["2026-12-24 18:00:00", false]);
    expect(due("every thursday water the plants")).toEqual(["2026-12-24 00:00:00", true]);
  });
  it("moves today's weekday a week when the time passed", () => expect(read("gym wednesday at 8am")).toBe("2026-12-30 08:00|-|gym"));
  it("does not plan the past", () => expect(read("today at 9 I met Oleh")).toBe("none|-|today at 9 I met Oleh"));
  it("ignores impossible dates", () => expect(read("version 31.02 is out")).toBe("none|-|version 31.02 is out"));
  it("reports what it understood", () => expect(parseDate("call mom friday 6pm", NOW).matched).toEqual(["friday", "6pm"]));
});

describe("findDates", () => {
  it("hours from and to are one phrase with their day", () => {
    const words = (text: string) => findDates(text, new Date(2026, 11, 23, 10)).map(({ from, to }) => text.slice(from, to).trim());
    expect(words("завтра з 9 до 11 нарада")).toEqual(["завтра з 9 до 11"]);
    expect(words("Meeting from 9 to 11 tomorrow and call Bob on Friday at 5 pm")).toEqual(["from 9 to 11 tomorrow", "on Friday at 5 pm"]);
    expect(words("Подзвонити від 5 до 7 людей")).toEqual([]);
  });
  const marks = (text: string) => findDates(text, new Date(2026, 11, 23, 10)).map(({ from, to }) => text.slice(from, to));
  it("marks each date phrase once", () => {
    expect(marks("Завтра о 9 купити молоко, а в п'ятницю о 18 подзвонити мамі")).toEqual(["Завтра о 9", "в п'ятницю о 18"]);
    expect(marks("buy milk tomorrow at 9 and call mom on Friday at 6 pm")).toEqual(["tomorrow at 9", "on Friday at 6 pm"]);
    expect(marks("nothing to see here")).toEqual([]);
  });
});

describe("a day of the month without its month, beside an hour", () => {
  const thursday = new Date(2026, 11, 24, 10, 0);
  const at = (text: string) => { const { dueAt, isGuess, repeat, rest } = parseDate(text, thursday); return [dueAt?.getTime(), isGuess, repeat, rest]; };
  it.each([
    ["двадцять восьмого о вісімнадцятій концерт", new Date(2026, 11, 28, 18), false, null],
    ["концерт о вісімнадцятій двадцять восьмого", new Date(2026, 11, 28, 18), false, null],
    ["двадцать восьмого в шесть вечера концерт", new Date(2026, 11, 28, 18), false, null],
    ["п'ятого о десятій концерт", new Date(2027, 0, 5, 10), false, null],
    ["concert the 28th at six pm", new Date(2026, 11, 28, 18), false, null],
    ["кожного п'ятого о десятій концерт", new Date(2027, 0, 5, 10), false, "monthly"],
    // It may be a bus.
    ["концерт 28 о 18:00", new Date(2026, 11, 28, 18), true, null],
  ])("%s", (text, dueAt, isGuess, repeat) => expect(at(text)).toEqual([dueAt.getTime(), isGuess, repeat, expect.stringMatching(/^(?:концерт|concert)$/)]));
  it.each([
    ["завтра о десятій першого клієнта прийняти", new Date(2026, 11, 25, 10)],
    ["зустріч біля першого під'їзду о п'ятій", new Date(2026, 11, 24, 17)],
  ])("an ordinal of a thing is no date: %s", (text, dueAt) => expect(at(text)[0]).toBe(dueAt.getTime()));
});

describe("a part of today that still lasts", () => {
  const read = (text: string, hour: number, minute = 0): string => {
    const { dueAt, allDay, isGuess, over } = parseDate(text, new Date(2026, 11, 24, hour, minute));
    const at = dueAt ?? over?.dueAt ?? null;
    return `${dueAt === null ? "story " : ""}${at === null ? "" : `${at.getDate()}${allDay || dueAt === null ? "" : `T${at.getHours()}`}`}${isGuess ? "?" : ""}`;
  };
  it.each([
    ["сьогодні ввечері закачати фільм", 18, 0, "24T19"], ["сьогодні ввечері закачати фільм", 19, 0, "24T20?"], ["сьогодні ввечері закачати фільм", 19, 4, "24T20?"], ["tonight call Bob", 21, 0, "24T22?"],
    ["сегодня вечером позвонить маме", 19, 40, "24T21?"], ["сегодня вечером позвонить маме", 23, 30, "24?"], ["ввечері випити таблетку", 21, 0, "24T22?"], ["ввечері випити таблетку", 23, 30, "25T19?"],
    ["сьогодні вранці полити квіти", 8, 0, "24T9"], ["сьогодні вранці полити квіти", 10, 20, "24T11?"], ["this morning call Bob", 15, 0, "story 24"], ["зранку полити квіти", 10, 20, "25T9"],
    ["сьогодні вдень забрати посилку", 12, 0, "24T14"], ["this afternoon call the bank", 15, 0, "24T16?"], ["сегодня днём забрать посылку", 18, 30, "story 24"],
    // The hour is said, and nothing about it is ours.
    ["сьогодні о 20:00 подзвонити мамі", 19, 4, "24T20"], ["щовечора пити чай", 21, 0, "25T19"],
  ])("%s at %i:%i", (text, hour, minute, expected) => expect(read(text, hour, minute)).toBe(expected));
});

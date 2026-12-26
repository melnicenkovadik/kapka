import { describe, expect, it } from "vitest";
import { addCheck, blocksOf, endOfChange, eraseBefore, parseBody, plainText, splitCheck, toggleCheck, typeInto, type Block} from "./checklist";
import { addDays, dayFromKey, dayKey, monthGrid, nextOccurrence, occurrencesBetween, toOffsetIso } from "./dates";
import { structureText, type StructureInput } from "./heuristic";
import { currentStreak, detailForLevel, levelFromXp, MAX_LEVEL, moodFor, stageForLevel, xpForLevel } from "./xp";

const NOW = new Date(2026, 11, 23, 10, 0);
const at = (...parts: [number, number, number, number?, number?]) => new Date(...parts).getTime();

describe("repeat", () => {
  it("daily skips to the first future day", () => expect(nextOccurrence(at(2026, 11, 1, 9), "daily", NOW.getTime())).toBe(at(2026, 11, 24, 9)));
  it("weekdays jump over the weekend", () => expect(nextOccurrence(at(2026, 11, 25, 9), "weekdays", at(2026, 11, 25, 9))).toBe(at(2026, 11, 28, 9)));
  it("weekly", () => expect(nextOccurrence(at(2026, 11, 21, 9), "weekly", NOW.getTime())).toBe(at(2026, 11, 28, 9)));
  it("monthly keeps the 31st", () => {
    const feb = nextOccurrence(at(2027, 0, 31, 9), "monthly", at(2027, 0, 31, 9));
    expect(feb).toBe(at(2027, 1, 28, 9));
    expect(nextOccurrence(at(2027, 0, 31, 9), "monthly", feb)).toBe(at(2027, 2, 31, 9));
  });
  it("yearly from 29 February", () => expect(nextOccurrence(at(2028, 1, 29, 9), "yearly", at(2028, 1, 29, 9))).toBe(at(2029, 1, 28, 9)));
  it("lists occurrences in a range", () => expect(occurrencesBetween(at(2026, 11, 21, 9), "weekly", at(2026, 11, 1), at(2027, 0, 5))).toHaveLength(3));
  it("the month grid begins with the first day of the week of the phone and covers the month", () => {
    [0, 1, 6].forEach((firstDay) => Array.from({ length: 12 }, (_, month) => month).forEach((month) => {
      const grid = monthGrid(new Date(2026, month, 15), firstDay);
      expect(grid).toHaveLength(42);
      expect(grid[0]?.getDay()).toBe(firstDay);
      expect(grid.slice(0, 7).some((date) => date.getDate() === 1 && date.getMonth() === month)).toBe(true);
    }));
  });
  it("writes an ISO time that reads back", () => expect(new Date(toOffsetIso(NOW)).getTime()).toBe(NOW.getTime()));
});

describe("levels", () => {
  it("reaches level 2 with the first note", () => expect(levelFromXp(10).level).toBe(2));
  it("starts at 1", () => expect(levelFromXp(0)).toMatchObject({ level: 1, into: 0, stage: 1 }));
  it("grows without gaps", () => {
    for (let level = 2; level <= MAX_LEVEL; level += 1) {
      expect(levelFromXp(xpForLevel(level)).level).toBe(level);
      expect(levelFromXp(xpForLevel(level) - 1).level).toBe(level - 1);
    }
  });
  // A normal day: 3 notes, 2 by voice, 3 finished tasks, one on time, a streak bonus.
  const DAY_XP = 3 * 10 + 2 * 5 + 3 * 12 + 5 + 8;
  it("evolves for the first time in 7 to 10 days", () => {
    expect(xpForLevel(11) / DAY_XP).toBeGreaterThan(7);
    expect(xpForLevel(11) / DAY_XP).toBeLessThanOrEqual(10);
  });
  it("reaches the third stage in 6 to 9 weeks", () => {
    expect(xpForLevel(21) / DAY_XP / 7).toBeGreaterThan(6);
    expect(xpForLevel(21) / DAY_XP / 7).toBeLessThan(9);
  });
  it("needs years for level 100", () => expect(xpForLevel(100) / DAY_XP).toBeGreaterThan(365 * 3));
  it("changes a little inside a stage", () => {
    expect([1, 2, 3, 5, 7, 10].map((level) => detailForLevel(level).sparkles)).toEqual([0, 1, 2, 3, 4, 4]);
    expect(detailForLevel(9).grow).toBeGreaterThan(detailForLevel(2).grow);
  });
  it("stops at 100", () => expect(levelFromXp(1e9)).toMatchObject({ level: 100, progress: 1 }));
  it("evolves every ten levels", () => expect([1, 10, 11, 20, 21, 91, 100].map(stageForLevel)).toEqual([1, 1, 2, 2, 3, 10, 10]));
  const previous = (key: string) => dayKey(addDays(dayFromKey(key), -1));
  const streak = (days: string[], today: string) => currentStreak(new Set(days.map((day) => `2026-12-${day}`)), `2026-12-${today}`, previous);
  it("counts a streak, today may still be empty", () => {
    expect(streak(["21", "22", "23"], "23")).toBe(3);
    expect(streak(["21", "22", "23"], "24")).toBe(3);
  });
  it("forgives two missed days a week", () => {
    expect(streak(["18", "19", "21", "23"], "23")).toBe(4);
    expect(streak(["18", "19", "23"], "23")).toBe(1);
  });
  it("starts over after a long break", () => expect(streak(["01", "02"], "23")).toBe(0));
  it("picks a mood and never blames", () => {
    const now = NOW.getTime();
    const calm = { now, nextDue: null, doneToday: 0, openToday: 4, lastActivity: now, lastLevelUp: null };
    expect(moodFor(calm)).toBe("happy");
    expect(moodFor({ ...calm, nextDue: now - 5 * 3_600_000 })).toBe("happy");
    expect(moodFor({ ...calm, nextDue: now + 600_000 })).toBe("worried");
    expect(moodFor({ ...calm, doneToday: 2, openToday: 0 })).toBe("proud");
    expect(moodFor({ ...calm, lastActivity: now - 72 * 3_600_000 })).toBe("sleepy");
  });
});

describe("checklist", () => {
  const body = "Buy:\n- [ ] Milk\n- [x] Bread";
  it("reads and toggles", () => {
    expect(parseBody(body)[1]).toEqual({ kind: "check", index: 1, text: "Milk", done: false });
    expect(toggleCheck(body, 1)).toBe("Buy:\n- [x] Milk\n- [x] Bread");
    expect(toggleCheck(body, 0)).toBe(body);
    expect(plainText(body)).toBe("Buy: Milk, Bread");
  });
  const at = (text: string, index: number): Block => blocksOf(text)[index] ?? expect.fail("no block");
  it("shows boxes as fields of their own", () => {
    expect(blocksOf("a\nb\n- [x] Milk\n").map(({ kind, text, line, at: from, done }) => [kind, text, line, from, done])).toEqual([["text", "a\nb", 0, 0, false], ["check", "Milk", 2, 10, true], ["text", "", 3, 15, false]]);
    expect(blocksOf("")).toHaveLength(1);
  });
  it("Return, Backspace and the List button", () => {
    expect(splitCheck("- [ ] Milk", at("- [ ] Milk", 0), 4)).toEqual({ body: "- [ ] Milk\n- [ ] ", caret: { line: 1, col: 0 } });
    expect(splitCheck("- [ ] Milk\n- [ ] ", at("- [ ] Milk\n- [ ] ", 1), 0)).toEqual({ body: "- [ ] Milk\n", caret: { line: 1, col: 0 } });
    expect(eraseBefore(body, at(body, 1))?.body).toBe("Buy:\nMilk\n- [x] Bread");
    expect(eraseBefore("- [ ] Milk\nand tea\nlater", at("- [ ] Milk\nand tea\nlater", 1))).toEqual({ body: "- [ ] Milkand tea\nlater", caret: { line: 0, col: 4 } });
    expect(eraseBefore("text", at("text", 0))).toBeNull();
    expect(addCheck("", null)).toEqual({ body: "- [ ] ", caret: { line: 0, col: 0 } });
    expect(addCheck("Buy:\nlater", 0)).toEqual({ body: "Buy:\n- [ ] \nlater", caret: { line: 1, col: 0 } });
  });
  it("typing and pasting", () => {
    expect(typeInto(body, at(body, 0), "Buy now:").body).toBe("Buy now:\n- [ ] Milk\n- [x] Bread");
    expect(typeInto(body, at(body, 2), "Rye\nTea").body).toBe("Buy:\n- [ ] Milk\n- [x] Rye\n- [ ] Tea");
    expect(typeInto("a", at("a", 0), "a\n- [ ] ")).toEqual({ body: "a\n- [ ] ", caret: { line: 1, col: 0 } });
  });
});

const folders = ["Personal", "Work", "Ideas", "Shopping", "To-do"].map((name) => ({ id: name, name }));
const ukFolders = [["Personal", "Особисте"], ["Work", "Робота"], ["Ideas", "Ідеї"], ["Shopping", "Покупки"], ["To-do", "Справи"]].map(([id = "", name = ""]) => ({ id, name }));
const run = (text: string, extra: Partial<StructureInput> = {}) =>
  structureText({ text, locale: "en-US", now: NOW, timezone: "Europe/Rome", source: "voice", folders, ...extra });
const runUk = (text: string, extra: Partial<StructureInput> = {}) => run(text, { locale: "uk-UA", folders: ukFolders, ...extra });
const brief = (result: ReturnType<typeof run>) =>
  result.items.map((item) => `${item.kind}:${item.title}:${item.dueAt === null ? "-" : item.dueAt.slice(0, 16)}${item.allDay ? ":all-day" : ""}${item.repeat === null ? "" : `:${item.repeat}`}`);

describe("sorting", () => {
  it("the example from the spec", () => {
    const result = runUk("завтра о 9 купити молоко");
    expect(result).toMatchObject({ title: "Купити молоко", folderId: "Shopping", language: "uk" });
    expect(brief(result)).toEqual(["reminder:Купити молоко:2026-12-24T09:00"]);
  });
  it("two plans in one breath", () => {
    expect(brief(runUk("завтра о 9 купити молоко і в п'ятницю о 18 подзвонити мамі"))).toEqual([
      "reminder:Купити молоко:2026-12-24T09:00", "reminder:Подзвонити мамі:2026-12-25T18:00",
    ]);
    expect(brief(run("remind me to call mom friday 6pm and then buy flowers tomorrow"))).toEqual([
      "reminder:Call mom:2026-12-25T18:00", "task:Buy flowers:2026-12-24T00:00:all-day",
    ]);
  });
  it("splits where the next plan begins, not at the first and", () => {
    expect(brief(runUk("Завтра о дев'ятій купити молоко й хліб, а в п'ятницю о 18:30 подзвонити мамі"))).toEqual([
      "reminder:Купити молоко й хліб:2026-12-24T09:00", "reminder:Подзвонити мамі:2026-12-25T18:30",
    ]);
    expect(brief(run("Tomorrow at 9 buy milk and bread, and on friday at 6 pm call mom"))).toEqual([
      "reminder:Buy milk and bread:2026-12-24T09:00", "reminder:Call mom:2026-12-25T18:00",
    ]);
    expect(brief(run("Meeting with Ann and Bob on friday at 3 pm and on saturday at 7 pm concert"))).toEqual([
      "event:Meeting with Ann and Bob:2026-12-25T15:00", "event:Concert:2026-12-26T19:00",
    ]);
  });
  it("speech cut off after a joining word", () => {
    expect(brief(run("Tomorrow at 9 buy milk and bread, and on"))).toEqual(["reminder:Buy milk and bread:2026-12-24T09:00"]);
  });
  it("names the note after its first plan, without the date", () => {
    expect(runUk("Завтра о дев'ятій купити молоко й хліб, а в п'ятницю о шостій подзвонити мамі").title).toBe("Купити молоко й хліб");
    expect(run("Flat on Podil, third floor. Call the landlord tomorrow").title).toBe("Flat on Podil, third floor");
  });
  it("a cut-off tail is not a thing to buy", () => {
    for (const text of ["Завтра о дев'ятій купити молоко, хліб, а в п'ятницю о", "Завтра о дев'ятій купити молоко й хліб, а в п'ятницю о"]) {
      const result = runUk(text);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.title).toMatch(/^Купити молоко(,| й) хліб$/);
      expect(result.cleanText).not.toContain("- [ ]");
    }
    expect(run("buy milk, bread, eggs and on").cleanText).toBe("Buy:\n- [ ] Milk\n- [ ] Bread\n- [ ] Eggs");
    expect(run("turn the lights on").items[0]?.title).toBe("Turn the lights on");
  });
  it("events", () => expect(brief(run("Meeting with Oleh on thursday at 3pm"))).toEqual(["event:Meeting with Oleh:2026-12-24T15:00"]));
  it("repeats", () => expect(brief(runUk("нагадай мені щодня о 8 ранку пити воду"))).toEqual(["reminder:Пити воду:2026-12-24T08:00:daily"]));
  it("a plain task", () => expect(brief(runUk("треба полагодити кран"))).toEqual(["task:Полагодити кран:-"]));
  it("does not invent plans", () => {
    expect(run("Today was a good day and I felt calm").items).toEqual([]);
    expect(runUk("Сьогодні чудова погода, гуляли в парку").items).toEqual([]);
    expect(runUk("Діти виросли дуже швидко").items).toEqual([]);
  });
  it("makes a checklist from a shopping list", () => {
    expect(run("buy milk, bread and eggs").cleanText).toBe("Buy:\n- [ ] Milk\n- [ ] Bread\n- [ ] Eggs");
    expect(runUk("купити молоко, хліб та яйця").cleanText).toBe("Купити:\n- [ ] Молоко\n- [ ] Хліб\n- [ ] Яйця");
    expect(run("buy milk, bread and eggs").items).toHaveLength(1);
  });
  it("folders", () => {
    expect(run("The client wants the report before the deadline").folderId).toBe("Work");
    expect(run("Idea: an app that waters plants").folderId).toBe("Ideas");
    expect(run("Garden needs new soil", { folders: [...folders, { id: "g", name: "Garden" }] }).folderId).toBe("g");
    expect(run("anything", { folders: [] }).folderId).toBeNull();
  });
  it("tags", () => {
    expect(run("Doctor said to take vitamins #urgent").tags).toEqual(["urgent", "health"]);
    expect(runUk("Купити квитки на поїзд").tags).toContain("подорож");
  });
  it("cleans speech", () => expect(run("um so I think uh the garden looks great").cleanText).toBe("So I think the garden looks great."));
  it("keeps formatted text", () => expect(run("- one\n- two", { source: "text" }).cleanText).toBe("- one\n- two"));
  it("cuts long titles", () => expect(run("a very long sentence that keeps going and going without any point until it is far too long").title.length).toBeLessThanOrEqual(61));
  it("never breaks on odd input", () => {
    for (const text of ["", "   ", "...", "🙂", "a".repeat(5000), "1", "о 9", "at 9"]) expect(() => run(text)).not.toThrow();
  });
});

describe("text cut off in the middle", () => {
  it("drops a dangling and", () => {
    const result = structureText({ text: "Buy milk and bread, and", locale: "en-US", now: NOW, timezone: "Europe/Rome", source: "voice", folders: [] });
    expect(result.title).toBe("Buy milk and bread");
    expect(result.cleanText).not.toContain("- [ ] And");
  });
});

describe("the cursor after an edit", () => {
  it("is where the text changed", () => {
    expect([endOfChange("", "1"), endOfChange("1", "12"), endOfChange("12", "1"), endOfChange("хліб", "житній хліб"), endOfChange("1", "")]).toEqual([1, 2, 1, 7, 0]);
  });
});

describe("clock times that were taken for something else", () => {
  const found = (text: string) => structureText({ text, locale: "uk-UA", now: new Date(2026, 11, 24, 10), timezone: "Europe/Rome", source: "voice", folders: [] }).items.map(({ title, dueAt, allDay }) => [title, dueAt?.slice(0, 16), allDay]);
  it.each([
    ["19", "Нагадай о 16 подзвонити мамі завтра", "Подзвонити мамі", "2026-12-25T16:00"],
    ["19", "Нагадай мені о дев'ятій ранку подзвонити мамі завтра", "Подзвонити мамі", "2026-12-25T09:00"],
    ["19", "Створи нагадування об 11 забрати посилку завтра", "Забрати посилку", "2026-12-25T11:00"],
    ["19", "Не забудь о 16 подзвонити мамі завтра", "Подзвонити мамі", "2026-12-25T16:00"],
    ["20", "Call Sam tomorrow at 9.05 am", "Call Sam", "2026-12-25T09:05"],
    ["20", "Call Sam tomorrow at 9.05", "Call Sam", "2026-12-25T09:05"],
    ["20", "Завтра подзвонити мамі о 9.05", "Подзвонити мамі", "2026-12-25T09:05"],
    ["20", "Завтра в 10.05 подзвонити мамі", "Подзвонити мамі", "2026-12-25T10:05"],
  ])("%s: %s", (_, text, title, when) => expect(found(text)).toEqual([[title, when, false]]));
  it.each([
    ["Подзвонити мамі 9.05", "2027-05-09"], ["Подати звіт до 9.05", "2027-05-09"], ["Call Sam on 9.05.2027", "2027-05-09"], ["Завтра, 25.12, подзвонити мамі", "2026-12-25"],
  ])("a date stays a date: %s", (text, day) => expect(found(text).map(([, dueAt, allDay]) => [String(dueAt).slice(0, 10), allDay])).toEqual([[day, true]]));
  it("words after \"about\" are not an hour", () => expect(found("Напомни о 2 вещах завтра")).toMatchObject([[expect.anything(), "2026-12-25T00:00", true]]));
});

describe("a plan ends where the next hour begins", () => {
  const now = new Date(2026, 11, 24, 10);
  const plans = (text: string) => structureText({ text, locale: "uk-UA", now, timezone: "Europe/Rome", source: "voice", folders: [] }).items.map(({ title, dueAt }) => `${dueAt?.slice(8, 16)} ${title}`);
  it.each([
    ["Завтра о девятій стендап в одинадцять кол з клієнтом а в три часа ревью", ["25T09:00 Стендап", "25T11:00 Кол з клієнтом", "25T15:00 Ревью"]],
    ["завтра в девять стендап в одиннадцать созвон с клиентом а в три часа ревью", ["25T09:00 Стендап", "25T11:00 Созвон с клиентом", "25T15:00 Ревью"]],
    ["завтра в девять врач в одиннадцать магазин", ["25T09:00 Врач", "25T11:00 Магазин"]],
    ["Завтра стендап о девятій кол в одинадцять ревью о третій", ["25T09:00 Стендап", "25T11:00 Кол", "25T15:00 Ревью"]],
    ["Завтра стендап в девять созвон с клиентом в одиннадцать", ["25T09:00 Стендап", "25T11:00 Созвон с клиентом"]],
    ["Tomorrow standup at nine call with the client at eleven", ["25T09:00 Standup", "25T11:00 Call with the client"]],
    ["Tomorrow dentist at nine lunch at one review at three", ["25T09:00 Dentist", "25T13:00 Lunch", "25T15:00 Review"]],
    // Numbers of things and words that go on stay in the plan.
    ["Завтра о девятій відвезти речі в два магазини", ["25T09:00 Відвезти речі в два магазини"]],
    ["Завтра о девятій розкласти яблука в шість коробок", ["25T09:00 Розкласти яблука в шість коробок"]],
    ["Tomorrow meeting at nine in the office at three", ["25T09:00 Meeting in the office"]],
  ])("%s", (text, expected) => expect(plans(text)).toEqual(expected));
});

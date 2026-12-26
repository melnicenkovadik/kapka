import { describe, expect, it } from "vitest";
import { structureText } from "./heuristic";
import { readLength, spellRanges } from "./length";

const NOW = new Date(2026, 11, 24, 9, 0);
const plan = (text: string) => structureText({ text, locale: "uk", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items[0];

describe("length of an event", () => {
  it.each([
    ["зустріч на годину", 60], ["на півтори години", 90], ["созвон на полчаса", 30], ["на 2 години", 120], ["на дві години", 120], ["на две с половиной часа", 150],
    ["for an hour", 60], ["for 45 minutes", 45], ["for two hours", 120], ["на сорок п'ять хвилин", 45], ["на годину з половиною", 90], ["for half an hour", 30],
  ])("%s", (text, minutes) => expect(readLength(text).minutes).toBe(minutes));
  it.each(["купити хліб на обід", "прийти на час", "за годину", "на кілька годин", "через 2 години", "на 25 число", "wait for me"])("%s has none", (text) => expect(readLength(text)).toEqual({ minutes: null, rest: text }));
  it("reads a range as a start and a length", () => {
    expect(spellRanges("нарада з 15 до 16:30", NOW)).toBe("нарада о 15 на 90 хвилин");
    expect(spellRanges("meeting from 11 to 1", NOW)).toBe("meeting at 11 for 120 minutes");
    expect(spellRanges("поїхати з Києва до Львова", NOW)).toBe("поїхати з Києва до Львова");
    expect(spellRanges("відпустка з понеділка до середи", NOW)).toBe("відпустка з понеділка до середи");
    expect(spellRanges("из 15 до 16 штук", NOW)).toBe("из 15 до 16 штук");
  });
  it("makes an event of a start with a length", () => {
    expect(plan("завтра о 15 співбесіда на годину")).toMatchObject({ kind: "event", title: "Співбесіда", minutes: 60, dueAt: expect.stringContaining("2026-12-25T15:00") });
    expect(plan("завтра з 10 до 12 працювати над звітом")).toMatchObject({ kind: "event", title: "Працювати над звітом", minutes: 120, dueAt: expect.stringContaining("2026-12-25T10:00") });
    expect(plan("meeting tomorrow from 3 pm to 4 pm")).toMatchObject({ kind: "event", title: "Meeting", minutes: 60, dueAt: expect.stringContaining("2026-12-25T15:00") });
    expect(plan("завтра о 9 купити молоко")).toMatchObject({ kind: "reminder" });
    expect(plan("завтра о 9 купити молоко")?.minutes).toBeUndefined();
  });
});

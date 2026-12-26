import { describe, expect, it, test } from "vitest";
import { toOffsetIso } from "./dates";
import { structureText, type StructureItem } from "./heuristic";
import { saidDates } from "./parse-date";
import { isMaybeKnown, isSamePlan, mergePlans, newPlans, readShown, markDates } from "./new-plans";

const HOUR_MS = 3_600_000;
test("one definition: the same plan is the same title at the same moment", () => {
  const known = [{ title: "Buy milk", dueAt: 9 }, { title: "Find the album", dueAt: null }];
  expect(newPlans([{ title: "buy milk ", dueAt: 9 }, { title: "Find the album", dueAt: null }], known)).toEqual([]);
  const others = [{ title: "Call Petro", dueAt: 9 }, { title: "Buy milk", dueAt: 12 }, { title: "Buy milk", dueAt: null }];
  expect(newPlans(others, known)).toEqual(others);
});
test("a finished plan hides nothing, a renamed and moved one is still itself", () => {
  const call = { title: "Call Bob", dueAt: 9 };
  expect(newPlans([call], [{ ...call, doneAt: 10 }])).toEqual([call]);
  expect(newPlans([call], [{ title: "Call Robert", dueAt: 12, was: [call] }])).toEqual([]);
});
test("a daily plan that has moved on is the same plan", () => {
  const [first, third] = [Date.parse("2026-12-24T09:00:00+02:00"), Date.parse("2026-12-26T09:00:00+02:00")];
  const pills = (dueAt: number, repeat: "daily" | "weekly" = "daily") => ({ title: "Pills", dueAt, repeat });
  expect(isSamePlan(pills(first), pills(third))).toBe(true);
  expect(isSamePlan(pills(first), pills(third + HOUR_MS))).toBe(false);
  expect(isSamePlan(pills(first, "weekly"), pills(third))).toBe(false);
});
test("other words at the same moment and a finished plan are for the person to decide; a shared verb is not enough", () => {
  const known = [{ title: "Купити молоко й хліб", dueAt: 9 }, { title: "Call Bob", dueAt: 18, doneAt: 20 }];
  expect(isMaybeKnown({ title: "Купити молоко і хліб", dueAt: 9 }, known)).toBe(true);
  expect(isMaybeKnown({ title: "Call Bob", dueAt: 18 }, known)).toBe(true);
  expect(isMaybeKnown({ title: "Call Bob", dueAt: 19 }, known)).toBe(false);
  expect(isMaybeKnown({ title: "Call Alice", dueAt: 18 }, known)).toBe(false);
  expect(isMaybeKnown({ title: "Купити фарбу", dueAt: 9 }, known)).toBe(false);
});

const now = new Date("2026-12-24T09:00:00+02:00");
const NINE = "2026-12-25T09:00:00+02:00";
const ELEVEN = "2026-12-25T11:00:00+02:00";
const plan = (title: string, dueAt: string | null, more: Partial<StructureItem> = {}): StructureItem => ({ kind: dueAt === null ? "task" : "reminder", title, dueAt, allDay: false, repeat: null, ...more });
const merged = (model: (StructureItem & { quote?: string })[], rules: StructureItem[]) => mergePlans(model, rules, { moments: new Set([NINE, ELEVEN].map((at) => Date.parse(at))), readings: [], either: [], sentences: [] }, now).map(({ title, dueAt }) => [title, dueAt]);

it("a model does not rename or replace a plan of the rules at the same hour", () => {
  expect(merged([{ ...plan("Кол з клієнтом", NINE), quote: "в одинадцять кол з клієнтом" }], [plan("Стендап в одинадцять кол з клієнтом", NINE)])).toEqual([["Стендап в одинадцять кол з клієнтом", NINE]]);
  expect(merged([{ ...plan("Дзвінок Петру", NINE), quote: "набрати петра" }], [plan("Стендап", NINE)])).toEqual([["Стендап", NINE], ["Дзвінок Петру", NINE]]);
});
it("a plan of a model has no article or joining word in front", () => {
  expect(merged([{ ...plan("and a review", NINE), quote: "and a review" }], [])).toEqual([["Review", NINE]]);
  expect(merged([{ ...plan("An interview", NINE), quote: "an interview" }], [])).toEqual([["Interview", NINE]]);
});
it("half of a plan does not take the place of the whole", () => {
  expect(merged([{ ...plan("Помити посуд", NINE), quote: "помити посуд" }], [plan("Помити посуд і винести сміття", NINE)])).toEqual([["Помити посуд і винести сміття", NINE]]);
});
it("a plan with its own hour is added beside the plan of the rules", () => {
  expect(merged([{ ...plan("Кол з клієнтом", ELEVEN), quote: "в одинадцять кол з клієнтом" }], [plan("Стендап в одинадцять кол з клієнтом", NINE)])).toHaveLength(2);
});
it("a model does not move a plan, it only fills what is empty", () => {
  const day = plan("Візит до лікаря", "2026-12-25T00:00:00+02:00", { allDay: true, kind: "task" });
  expect(merged([plan("Візит до лікаря", ELEVEN)], [day])).toEqual([["Візит до лікаря", ELEVEN]]);
  expect(merged([plan("Візит до лікаря", ELEVEN)], [plan("Візит до лікаря", NINE)])).toContainEqual(["Візит до лікаря", NINE]);
});
it("R1: a second plan of a model at the moment of another one stays", () => {
  const day = (title: string) => plan(title, "2026-12-25T00:00:00+02:00", { allDay: true, kind: "task" });
  const said = { moments: new Set([Date.parse(NINE), Date.parse("2026-12-25T00:00:00+02:00")]), readings: [], either: [], sentences: [] };
  const both = (model: StructureItem[], rules: StructureItem[]) => mergePlans(model, rules, said, now).map(({ title }) => title);
  expect(both([day("Купити квитки на потяг"), day("Полити квіти")], [day("Купити квитки на потяг")])).toEqual(["Купити квитки на потяг", "Полити квіти"]);
  expect(both([plan("Call Bob", NINE), plan("Pay the landlord", NINE)], [plan("Call Bob", NINE)])).toEqual(["Call Bob", "Pay the landlord"]);
  expect(both([plan("Call Bob", NINE), plan("Call Alice", NINE)], [plan("Call Bob", NINE)])).toEqual(["Call Bob", "Call Alice"]);
});
it("12: the hour of a neighbour is not given to a plan without one", () => {
  const meeting = plan("Meeting", ELEVEN, { kind: "event" });
  const saturday = plan("Call Alice", "2026-12-25T00:00:00+02:00", { allDay: true, kind: "task" });
  expect(merged([plan("Call Alice", ELEVEN), meeting], [saturday, meeting])).toContainEqual(["Call Alice", saturday.dueAt]);
  expect(merged([plan("Buy a gift", ELEVEN), meeting], [plan("Buy a gift", null), meeting])).toContainEqual(["Buy a gift", null]);
});
it("R11: a moment said to the millisecond is found again by the minute", () => {
  const moment = Date.parse("2026-12-24T11:00:00.347+02:00");
  const [found] = mergePlans([plan("Приїде сантехнік", "2026-12-24T11:00:00+02:00", { kind: "event" })], [plan("Приїде сантехнік", toOffsetIso(moment))], { moments: new Set([moment]), readings: [], either: [], sentences: [] }, now);
  expect(found).toMatchObject({ kind: "event" });
});

describe("one place in the text that names an hour has one reading", () => {
  const now = new Date(2026, 11, 24, 9);
  const at = (day: number, hour: number) => toOffsetIso(new Date(2026, 11, day, hour));
  const all = (text: string, model: (StructureItem & { quote?: string })[], rules: StructureItem[]) =>
    mergePlans(model, rules, saidDates(text, now), now).map(({ title, dueAt, isDoubtful }) => [title, dueAt, ...(isDoubtful === true ? ["?"] : [])]);
  it("said twice, it makes two plans", () => {
    expect(all("tomorrow at 7 pm yoga and on Saturday at 7 am run", [plan("Yoga", at(25, 19)), { ...plan("Run", at(26, 7)), quote: "on saturday at 7 am run" }], [plan("Yoga", at(25, 19))])).toEqual([["Yoga", at(25, 19)], ["Run", at(26, 7), "?"]]);
  });
  it("another plan does not get the hour of a neighbour as a fact", () => {
    expect(all("tomorrow buy a gift and on Saturday at seven dinner", [{ ...plan("Buy a gift", at(25, 7)), quote: "buy a gift" }], [plan("Dinner", at(26, 19))])).toEqual([["Buy a gift", at(25, 0), "?"], ["Dinner", at(26, 19)]]);
  });
  it("a plan under a longer name at the hour of another one is a question", () => {
    expect(all("tomorrow at nine stand-up at eleven call", [{ ...plan("Daily stand-up", at(25, 11)), quote: "stand up at eleven" }], [plan("Stand-up", at(25, 9)), plan("Call", at(25, 11))])).toContainEqual(["Daily stand-up", at(25, 11), "?"]);
  });
  it("one date said in two ways is one plan, two dates in a list are two", () => {
    const cake = plan("Buy a cake", at(25, 0), { allDay: true, kind: "task" });
    expect(all("in five days or even on the 25th buy a cake", [{ ...plan("Reminder about the cake", at(29, 0), { allDay: true }), quote: "buy a cake" }], [cake])).toEqual([["Buy a cake", at(25, 0), "?"]]);
    expect(all("tomorrow, on Saturday yoga", [{ ...plan("Yoga", at(25, 0), { allDay: true }), quote: "yoga" }, { ...plan("Yoga class", at(26, 0), { allDay: true }), quote: "yoga" }], [plan("Yoga", at(25, 0), { allDay: true })])).toHaveLength(2);
  });
  it("the same call without its hour is a question", () => {
    expect(all("tomorrow at 16 call mom", [{ ...plan("Remind mom to phone back", at(25, 0), { allDay: true }), quote: "tomorrow at 16 call mom" }], [plan("Call mom", at(25, 16))])).toContainEqual(["Remind mom to phone back", at(25, 0), "?"]);
  });
  it("a day of the week is this one or the next, never both", () => {
    const late = plan("Dinner with Olha", at(24, 20), { kind: "event" });
    expect(all("on Thursday at 8 pm dinner with Olha", [plan("Thursday dinner with Olha", at(31, 0), { allDay: true })], [late])).toEqual([["Dinner with Olha", at(24, 20), "?"]]);
  });
  it("a tick needs both: what only the model has seen, or dates otherwise, is a question", () => {
    const meeting = plan("Notary", at(28, 10));
    expect(all("on Monday at 10 notary", [meeting], [])).toEqual([["Notary", at(28, 10), "?"]]);
    expect(all("on Monday at 10 notary", [meeting], [plan("Notary", null)])).toEqual([["Notary", at(28, 10), "?"]]);
    expect(all("on Monday at 10 notary", [meeting], [meeting])).toEqual([["Notary", at(28, 10)]]);
  });
  it("sorted again, the other half of the day is no new plan", () => {
    const known = [{ title: "Вечеря з Олею", dueAt: Date.parse(at(26, 19)) }];
    expect(isMaybeKnown({ title: "Вечеря з Олею в суботу", dueAt: Date.parse(at(26, 7)) }, known)).toBe(true);
    expect(isMaybeKnown({ title: "Пробіжка", dueAt: Date.parse(at(26, 7)) }, known)).toBe(false);
  });
});

test("weather is no plan, whatever the model calls it; what is to be done because of it stays", () => {
  const now = new Date(2026, 11, 24, 10);
  const plan = (title: string) => ({ kind: "task" as const, title, dueAt: toOffsetIso(new Date(2026, 11, 25)), allDay: true, repeat: null });
  const titles = (text: string, title: string) => mergePlans([plan(title)], [], saidDates(text, now), now).map((item) => item.title);
  expect(titles("tomorrow it will rain", "Weather forecast for tomorrow")).toEqual([]);
  expect(titles("завтра подзвонити Марті, завтра вранці буде дощ", "Дощ завтра вранці")).toEqual([]);
  expect(titles("tomorrow it will rain, take an umbrella", "Take an umbrella")).toEqual(["Take an umbrella"]);
});

describe("the plans of a text that a model has rewritten", () => {
  const now = new Date(2026, 11, 24, 10, 0);
  const read = (parts: { text: string }[]) => parts.flatMap(({ text }) => structureText({ text, locale: "en-US", now, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items);
  const shown = (said: string, clean: string, model: StructureItem[] = []) => readShown(model, clean, [{ text: said, at: now.getTime() }], read);
  it("a date that only the rewritten words give is asked about, a plan without a date is not made", () => {
    expect(shown("ran five kilometers this morning in twenty eight minutes new record", "Ran five kilometers this morning in 28 minutes. New record.")).toMatchObject([{ isDoubtful: true }]);
    expect(shown("якось дуже втомився за цю неделю хочу просто полежати", "Якось дуже втомився за цю неделю. Хочу просто полежати.")).toEqual([]);
  });
  it("a text that has lost \"remind me 15 minutes before\" is not shown", () => {
    expect(shown("remind me 15 minutes before the meeting tomorrow at 12:00", "15 minutes before the meeting tomorrow at 12:00.")).toBeNull();
  });
  it("the reminder ahead of a plan is not a second plan", () => {
    const said = "Зустріч завтра о 12:00, нагадай за 15 хвилин";
    const ahead: StructureItem = { kind: "reminder", title: "Нагадати про зустріч", dueAt: toOffsetIso(new Date(2026, 11, 25, 11, 45)), allDay: false, repeat: null };
    expect(shown(said, `${said}.`, [ahead])).toMatchObject([{ title: "Зустріч", lead: 15 }]);
  });
});

describe("words about time in colour", () => {
  const now = new Date(2026, 11, 24, 12, 0);
  const marked = (text: string, dueAt: Date, allDay = false) => markDates(text, now, [{ dueAt: dueAt.getTime(), allDay, quotes: [text] }]).marks.map(({ from, to }) => text.slice(from, to));
  it("what was taken back is not a date of the plan", () => {
    expect(marked("Завтра о десятій стоматолог, ні, не завтра, а в суботу", new Date(2026, 11, 26, 10))).toEqual(["о десятій", "в суботу"]);
    expect(marked("Tomorrow at ten the dentist, no, not tomorrow but on Saturday", new Date(2026, 11, 26, 10))).toEqual(["at ten", "on Saturday"]);
    expect(marked("Завтра о сьомій вечеря, ой ні, о восьмій", new Date(2026, 11, 25, 20))).toEqual(["Завтра", "о восьмій"]);
  });
  it("a plan that the person has moved keeps its words", () => {
    expect(marked("Завтра о десятій стоматолог", new Date(2026, 11, 28, 15))).toEqual(["Завтра о десятій"]);
    expect(marked("Завтра о десятій стоматолог, ні, не завтра, а в суботу", new Date(2026, 11, 29, 9)).length).toBeGreaterThan(1);
  });
});

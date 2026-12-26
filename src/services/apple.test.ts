import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A small EventKit: calendars and lists with their entries, and failures on demand. */
type Entry = Record<string, unknown> & { id: string };
const world = vi.hoisted(() => ({ kv: new Map<string, string>(), plans: [] as Record<string, unknown>[], settings: { calendarSync: true, remindersSync: true, whoRings: "apple" }, boxes: [] as { id: string; title: string; color: string; type: string; entries: Entry[] }[], fail: new Set<string>() }));
vi.mock("expo-calendar", () => {
  const trip = (name: string) => { if (world.fail.has(name)) throw new Error(name); };
  const entry = (item: Entry): object => ({
    ...item,
    update: async (patch: object) => { trip("update"); Object.assign(item, patch); },
    delete: async () => { trip("delete"); for (const box of world.boxes) box.entries = box.entries.filter(({ id }) => id !== item.id); },
    getOccurrenceSync: () => entry(item),
  });
  const box = (id: string) => {
    const it = world.boxes.find((item) => item.id === id);
    if (it === undefined) throw new Error("no calendar");
    const add = async (fields: object) => { trip("create"); const made = { ...fields, id: randomUUID() }; it.entries.push(made); return entry(made); };
    return {
      id, title: it.title, color: it.color, createEvent: add, createReminder: add, listReminders: async () => it.entries.map(entry),
      listEvents: async (from: Date, to: Date) => it.entries.filter(({ startDate }) => (startDate as Date) >= from && (startDate as Date) < to).map(entry),
      delete: async () => { world.boxes = world.boxes.filter((item) => item.id !== id); },
    };
  };
  const get = async (id: string) => {
    trip("get");
    const found = world.boxes.flatMap(({ entries }) => entries).find((item) => item.id === id);
    if (found === undefined) throw Object.assign(new Error("gone"), { code: "ERR_EVENT_NOT_FOUND" });
    return entry(found);
  };
  return {
    EntityTypes: { EVENT: "event", REMINDER: "reminder" }, SourceType: {}, Frequency: { MONTHLY: "monthly" }, DayOfTheWeek: {}, ExpoCalendarEvent: { get }, ExpoCalendarReminder: { get },
    getCalendars: async (type: string) => world.boxes.filter((item) => item.type === type).map(({ id }) => box(id)),
    createCalendar: async ({ title, color, entityType }: { title: string; color: string; entityType: string }) => { const id = randomUUID(); world.boxes.push({ id, title, color, type: entityType, entries: [] }); return box(id); },
    getCalendarPermissions: async () => ({ granted: true }), getRemindersPermissions: async () => ({ granted: true }), getDefaultCalendarSync: () => ({ sourceId: "s" }), getSourcesSync: () => [],
  };
});
vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => world.kv.set(key, value), kvDelete: (key: string) => world.kv.delete(key) }));
vi.mock("@/db/settings", () => ({ getSettings: () => world.settings, useSettings: vi.fn() }));
vi.mock("@/db/notes", () => ({ getNote: () => ({ id: "note-1", title: "N", deletedAt: null }) }));
vi.mock("@/db/reminders", () => ({ listAllReminders: () => world.plans, effectiveTime: (item: { dueAt: number }) => item.dueAt, endOf: () => null }));
const { BRAND, recurrence, removeCalendar, syncCalendar } = await import("./calendar");
const { removeAppleList, syncAppleReminders } = await import("./apple-reminders");

const TEN = new Date(2026, 11, 25, 10).getTime();
const HOUR = 3_600_000;
const plan = (patch: object = {}) => ({ id: "p", noteId: "note-1", title: "Dentist", kind: "event", dueAt: TEN, allDay: false, repeat: null, snoozedUntil: null, doneAt: null, place: null, isExample: false, ...patch });
const entries = () => world.boxes.flatMap((box) => box.entries);
const titles = () => entries().map(({ title }) => title);
beforeEach(() => { world.kv.clear(); world.fail.clear(); world.boxes = []; });

describe.each([
  { name: "calendar", kind: "event", type: "event", sync: syncCalendar, remove: removeCalendar },
  { name: "reminders", kind: "task", type: "reminder", sync: syncAppleReminders, remove: removeAppleList },
])("$name", ({ kind, type, sync, remove }) => {
  beforeEach(() => { world.plans = [plan({ kind })]; });
  const add = (title: string, year = 2026) => world.boxes.find((box) => box.type === type)?.entries.push({ id: randomUUID(), title, startDate: new Date(year, 5, 1) });

  it("1: turning the sync off leaves what the person added", async () => {
    await sync();
    add("My own", 2019);
    expect(await remove()).toBe(false);
    expect(titles()).toEqual(["My own"]);
    // Turned on again it goes on in the same place.
    await sync();
    expect(world.boxes).toHaveLength(1);
    expect(titles()).toEqual(["My own", "Dentist"]);
  });
  it("1: a place with nothing of the person in it goes away", async () => {
    await sync();
    expect(await remove()).toBe(true);
    expect(world.boxes).toEqual([]);
  });
  it("1: after a reinstall only the old copies of Kapka go away", async () => {
    world.plans = [plan({ kind }), plan({ id: "q", kind, noteId: null, title: "No note" })];
    await sync();
    add("My own");
    world.boxes.push({ id: "other", title: "Kapka", color: BRAND, type, entries: [{ id: "x", title: "Another own", startDate: new Date(2026, 1, 1) }] });
    world.kv.clear();
    await sync();
    expect(titles().sort()).toEqual(["Another own", "Dentist", "My own", "No note"]);
  });
  it.each(["update", "create", "delete", "get"])("24: one entry is left after a failure and a retry: %s", async (failure) => {
    await sync();
    world.plans = [plan({ kind, dueAt: TEN + HOUR })];
    world.fail.add(failure);
    await sync().catch(() => undefined);
    world.fail.clear();
    await sync();
    expect(entries()).toMatchObject([{ startDate: new Date(TEN + HOUR) }]);
  });
  it("24: an entry whose removal failed is removed later", async () => {
    await sync();
    world.plans = [];
    world.fail.add("delete");
    await expect(sync()).rejects.toThrow();
    world.fail.clear();
    await sync();
    expect(entries()).toEqual([]);
  });
});

it("a monthly plan of the 31st that stands on 28 February goes on as the 31st in Apple's apps", () => {
  const rule = (month: number, day: number, anchorDay: number | null) => recurrence(plan({ repeat: "monthly", dueAt: new Date(2027, month, day, 9).getTime(), anchorDay }) as never);
  expect(rule(1, 28, 31)).toEqual({ frequency: "monthly", daysOfTheMonth: [28, 29, 30, 31], setPositions: [-1] });
  expect(rule(0, 30, null)).toEqual({ frequency: "monthly", daysOfTheMonth: [28, 29, 30], setPositions: [-1] });
  expect(rule(1, 28, null)).toEqual({ frequency: "monthly" });
});

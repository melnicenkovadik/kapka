import { beforeEach, expect, it, vi } from "vitest";
import { DAY } from "@/lib/dates";

const NOW = new Date(2026, 11, 24, 10).getTime();
const world = vi.hoisted(() => ({ plans: [] as object[], sent: [] as { identifier: string; content: { title: string; body: string }; trigger: { date: Date } }[], morningDigest: false, proTrialAt: null as number | null, hasPhoneModels: true }));
vi.mock("expo-notifications", () => ({
  setNotificationHandler: vi.fn(), getPermissionsAsync: async () => ({ granted: true }), setNotificationCategoryAsync: vi.fn(), SchedulableTriggerInputTypes: { DATE: "date" },
  cancelAllScheduledNotificationsAsync: async () => { world.sent = []; }, scheduleNotificationAsync: async (item: (typeof world.sent)[number]) => { world.sent.push(item); },
}));
vi.mock("@/db/reminders", () => ({ listOpen: () => world.plans, effectiveTime: (item: { snoozedUntil: number | null; dueAt: number | null }) => item.snoozedUntil ?? item.dueAt }));
vi.mock("@/db/settings", () => ({ getSettings: () => ({ notifications: true, allDayHour: 9, morningDigest: world.morningDigest }) }));
vi.mock("@/i18n", () => ({ i18n: () => ({ lang: "en", t: (key: string, params?: object) => (params === undefined ? key : `${key} ${JSON.stringify(params)}`), time: String }) }));
vi.mock("./entitlement", () => ({ getPlans: () => ({ pro: world.proTrialAt === null, proTrialAt: world.proTrialAt, period: null }) }));
vi.mock("./phone-fit", () => ({ get hasPhoneModels() { return world.hasPhoneModels; } }));
vi.mock("./plans", () => ({ PLAN_ACTIONS: {}, runPlanAction: vi.fn() }));
vi.mock("./apple-reminders", () => ({ appleRings: async () => false }));
const { syncNotifications } = await import("./notifications");

const plan = (id: string, patch: object) => ({ id, title: id, kind: "reminder", dueAt: NOW + 90 * DAY, allDay: false, repeat: null, snoozedUntil: null, lead: 0, isExample: false, ...patch });
beforeEach(() => { vi.useFakeTimers({ now: NOW }); });

it("23: a plan in 90 days rings without the app being opened, also beside daily ones", async () => {
  world.plans = [plan("far", {}), plan("pills", { dueAt: NOW + 3_600_000, repeat: "daily" })];
  await syncNotifications();
  expect(world.sent).toHaveLength(60);
  expect(world.sent.filter(({ identifier }) => identifier.startsWith("far")).map(({ trigger }) => trigger.date.getTime())).toEqual([NOW + 90 * DAY]);
});
it("23: with too many plans the nearest ones ring", async () => {
  world.plans = Array.from({ length: 70 }, (_, index) => plan(`p${index}`, { dueAt: NOW + (index + 1) * DAY }));
  await syncNotifications();
  expect(world.sent.map(({ identifier }) => identifier.split(":")[0])).toEqual(Array.from({ length: 60 }, (_, index) => `p${index}`));
});

it("23: repeats that begin or come round after the horizon ring too, on the right day", async () => {
  const [monthly, weekly, yearly] = [new Date(2027, 2, 31, 9).getTime(), NOW + 90 * DAY, new Date(2026, 5, 1, 9).getTime()];
  world.plans = [plan("monthly", { dueAt: monthly, repeat: "monthly" }), plan("weekly", { dueAt: weekly, repeat: "weekly" }), plan("yearly", { dueAt: yearly, repeat: "yearly" }), plan("day", { dueAt: new Date(2027, 4, 1).getTime(), repeat: "yearly", allDay: true })];
  await syncNotifications();
  const first = (id: string) => world.sent.find(({ identifier }) => identifier.startsWith(`${id}:`))?.trigger.date.getTime();
  expect([first("monthly"), first("weekly"), first("yearly"), first("day")]).toEqual([monthly, weekly, new Date(2027, 5, 1, 9).getTime(), new Date(2027, 4, 1, 9).getTime()]);
});
it("23: with a lead the nearest call that is still ahead is planned", async () => {
  world.plans = [plan("rent", { dueAt: NOW + 600_000, repeat: "yearly", lead: 30 })];
  await syncNotifications();
  expect(world.sent.map(({ trigger }) => trigger.date.getTime())).toEqual([new Date(2027, 11, 24, 10, 10).getTime() - 30 * 60_000]);
});
it("the end of the free days is told only where Kapka Pro is sold", async () => {
  Object.assign(world, { plans: [], proTrialAt: NOW - DAY });
  await syncNotifications();
  expect(world.sent.map(({ identifier }) => identifier)).toEqual(["news:trial"]);
  world.hasPhoneModels = false;
  await syncNotifications();
  expect(world.sent).toEqual([]);
});
it("the morning summary says how many plans there are and which one is first", async () => {
  const at = (hour: number) => new Date(2026, 11, 25, hour).getTime();
  Object.assign(world, { plans: [plan("evening", { dueAt: at(19) }), plan("run", { dueAt: at(7) }), plan("noon", { dueAt: at(12) })], proTrialAt: null, morningDigest: true });
  await syncNotifications();
  expect(world.sent.filter(({ identifier }) => identifier.startsWith("digest")).map(({ content: { title, body } }) => [title, body])).toEqual([['digestTitle {"n":3}', 'digestBody {"title":"noon"}']]);
});

import { expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ tags: [] as string[], folders: new Map<string, number>(), plans: [] as number[] }));
vi.mock("@/db/client", () => ({ write: (change: () => unknown) => change() }));
vi.mock("@/db/folders", () => ({ createFolder: ({ name }: { name: string }) => name, deleteFolder: vi.fn(), listFolders: () => [] }));
vi.mock("@/db/notes", () => ({
  createNote: ({ folderId }: { folderId: string | null }) => { world.folders.set(folderId ?? "-", (world.folders.get(folderId ?? "-") ?? 0) + 1); return "n"; },
  listNotes: () => [], purgeNotes: vi.fn(), setTags: (_: string, tags: string[]) => { world.tags.push(...tags); }, updateNote: vi.fn(),
}));
vi.mock("@/db/reminders", () => ({ createReminder: ({ dueAt }: { dueAt: number }) => { world.plans.push(dueAt); }, deleteReminder: vi.fn(), listAllReminders: () => [] }));
vi.mock("@/i18n", () => ({ i18n: () => ({ lang: "uk" }) }));
vi.mock("@/services/tidy", () => ({ dropTidy: vi.fn() }));
vi.mock("@/services/progress", () => ({ seedProgress: vi.fn() }));
const { fillForFilm, filmDays } = await import("./film");

it("the made-up notes add up to the numbers in the video script", () => {
  expect(fillForFilm()).toBe(50);
  expect(Object.fromEntries(world.folders)).toEqual({ "-": 8, "Особисте": 11, "Робота": 10, "Ідеї": 7, "Покупки": 6, "Справи": 4, "Нова квартира": 4 });
  const uses = (tag: string) => world.tags.filter((other) => other === tag).length;
  expect(["родина", "рецепти", "бюджет", "книжки", "ремонт"].map(uses)).toEqual([8, 5, 5, 4, 3]);
  const perDay = new Map<string, number>();
  world.plans.forEach((dueAt) => perDay.set(new Date(dueAt).toDateString(), (perDay.get(new Date(dueAt).toDateString()) ?? 0) + 1));
  expect([...perDay.values()].sort()).toEqual([1, 2, 2, 5]);
  // Tuesday 29 December: tomorrow is 1, Friday 3, Monday 6.
  expect(filmDays(new Date(2026, 11, 29))).toEqual([2, 4, 5, 7]);
  expect(filmDays(new Date(2026, 11, 30))).toEqual([3, 4, 6, 7]);
});

import { randomUUID } from "node:crypto";
import { beforeEach, vi } from "vitest";
import { testDb } from "@/db/test-db";
import type { StructureResponse, TextModel } from "@/kapka-ai";

/** The real schema and SQL in a real SQLite; only the model is made up. */
const world = vi.hoisted(() => ({ sql: (_: string): string => "", model: null as TextModel | null, isComing: false, comes: { id: "gemma4-e2b" } as { id: string; isSmall?: true } | null, source: "model", locale: "uk-UA", undo: undefined as (() => void) | undefined }));
const literal = (value: unknown): string => (value === null || value === undefined ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
vi.mock("@/db/client", () => {
  const fill = (sql: string, params: unknown[]) => { let at = 0; return sql.replace(/\?/g, () => literal(params[at++])); };
  const all = (sql: string, ...params: unknown[]): unknown[] => JSON.parse(world.sql(fill(sql, params)) || "[]") as unknown[];
  return { all, first: (sql: string, ...params: unknown[]) => all(sql, ...params)[0] ?? null, run: (sql: string, ...params: unknown[]) => { world.sql(fill(sql, params)); return 0; }, write: (change: () => unknown) => change(), subscribe: () => () => undefined, useLive: vi.fn(), onRollback: vi.fn() };
});
vi.mock("expo-crypto", () => ({ randomUUID }));
vi.mock("react", () => ({ useCallback: (get: unknown) => get, useSyncExternalStore: (_: unknown, get: () => unknown) => get() }));
vi.mock("@modules/kapka-native", () => ({ kapkaNative: null }));
vi.mock("@/i18n", () => ({ i18n: () => ({ lang: "uk", t: (key: string) => (key === "folderHealth" ? "Здоров’я" : key) }), speechLocale: () => world.locale }));
vi.mock("@/ui/toast", () => ({ toast: (_: string, __?: string, undo?: () => void) => { world.undo = undo; } }));
const screen = vi.hoisted(() => ({ isOn: true, leaves: 0, back: [] as (() => void)[], news: [] as string[] }));
vi.mock("./screen", () => ({ countLeaves: () => screen.leaves, isOnScreen: () => screen.isOn, onScreen: () => (screen.isOn ? Promise.resolve() : new Promise<void>((resolve) => { screen.back.push(resolve); })) }));
vi.mock("./notifications", () => ({ notifyNow: async (title: string, body: string) => { screen.news.push(`${title}: ${body}`); } }));
vi.mock("./files", () => ({ mediaUri: (file: string) => file }));
vi.mock("./entitlement", () => ({ isPro: () => true }));
vi.mock("./phone-models", () => ({ isModelComing: () => world.isComing, activePhoneModel: () => world.comes, modelToCome: () => world.comes, usePhoneModels: vi.fn(), tidyModel: {} }));
vi.mock("./bridge", () => ({ BRIDGE_ENGINE: "bridge" }));
vi.mock("./ai", () => ({ activeModel: async () => world.model, canTidy: () => true, readySource: () => world.source, ownSource: () => world.source, needsConsent: () => false, problemOf: (error: Error) => (error.message === "bad" ? "bad_output" : "busy") }));
const { MIGRATIONS } = await import("@/db/migrations");
const { kvGet, kvSet } = await import("@/db/kv");
const { countOpen, createNote, getNote, listNotes, resetStuckSorting, restoreNote, trashNote } = await import("@/db/notes");
const { createFolder, deleteFolder } = await import("@/db/folders");
const { createReminder, deleteReminder, getReminder, listForNote, listOpen, markDone, moveToTomorrow, rollEvents, snoozeReminder, updateReminder } = await import("@/db/reminders");
const { addPlans, bringNoteBack, findPlans, processNote, sortWaiting, undoSorting } = await import("./pipeline");
const { bringOfferBack, closeOffers, dropOffer, freshOffers, offersOf, openOffers, processAdded } = await import("./pipeline");
const { leaveOrder } = await import("./pipeline");
const { makeMissing, orderOf, redoOrders, undoOrders } = await import("./orders");
const { planAction } = await import("@/lib/actions");
const { runActions } = await import("./actions");
const { dropTidy, resumeTidy, startTidy, stopTidy, undoTidy, undoTidyOf, useTidy: tidyNow } = await import("./tidy");
const { applySuggest, closeSuggest, dropSuggest, nameProposed, proposalNow, resumeSuggest, startSuggest, suggestNow, tickProposed, tickRemoved, titleOf } = await import("./suggest");
const { replaceText } = await import("@/features/replace-text");
const { getBatch, noteChanges, undoBatch, unseenBatch } = await import("@/db/mirror");
const { getFolder, listFolders } = await import("@/db/folders");
const { setTags, updateNote } = await import("@/db/notes");

let work = "";
// WHY: two notes of one millisecond have no order, and a person never writes them so.
const clock = Date.now.bind(Date);
let tick = 0;
beforeEach(() => {
  vi.spyOn(Date, "now").mockImplementation(() => (tick = Math.max(tick + 1, clock())));
  world.sql = testDb();
  world.sql(MIGRATIONS.join("\n"));
  vi.spyOn(console, "warn").mockReturnValue();
  kvSet("settings", JSON.stringify({ aiSource: "model" }));
  work = createFolder({ name: "Робота", icon: "work", color: "text" });
  createFolder({ name: "Особисте", icon: "person", color: "accent" });
});
const answer = (patch: Partial<StructureResponse>): StructureResponse => ({ title: "Звіт", cleanText: "Звіт для клієнта", summary: null, folderId: null, newFolderName: null, tags: [], items: [], language: "uk", ...patch });
const model = (structure: () => Promise<StructureResponse>): TextModel => ({ engine: "test", structure, edit: async () => "" });
const WORK_NOTE = "Завтра о дев'ятій надіслати звіт клієнту по проєкту";

// WHY one list at the end: vitest does not allow `export const` for what is hoisted.
export { MIGRATIONS, WORK_NOTE, addPlans, answer, applySuggest, bringNoteBack, bringOfferBack, closeOffers, dropOffer, closeSuggest, countOpen, createFolder, createNote, createReminder, deleteFolder, deleteReminder, dropSuggest, dropTidy, findPlans, freshOffers, getBatch, getFolder, getNote, getReminder, kvGet, kvSet, leaveOrder, listFolders, listForNote, listNotes, listOpen, makeMissing, markDone, model, moveToTomorrow, nameProposed, noteChanges, offersOf, openOffers, orderOf, planAction, processAdded, processNote, proposalNow, redoOrders, replaceText, resetStuckSorting, restoreNote, resumeSuggest, resumeTidy, rollEvents, runActions, screen, setTags, snoozeReminder, sortWaiting, startSuggest, startTidy, stopTidy, suggestNow, tickProposed, tickRemoved, tidyNow, titleOf, trashNote, undoBatch, undoOrders, undoSorting, undoTidy, undoTidyOf, unseenBatch, updateNote, updateReminder, work, world };

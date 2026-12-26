import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import type { MirrorChange, MirrorEdit, MirrorSyncRequest, MirrorSyncResponse } from "./contract";

/** The real schema and SQL in a real SQLite, the server as a list of answers. */
const world = vi.hoisted(() => ({
  file: "", secret: null as string | null, isPro: true,
  sql: (_: string): string => "",
  requests: [] as MirrorSyncRequest[], sync: vi.fn(), erase: vi.fn(),
}));
const literal = (value: unknown): string => (value === null || value === undefined ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
vi.mock("@/db/client", () => {
  const fill = (sql: string, params: unknown[]) => { let at = 0; return sql.replace(/\?/g, () => literal(params[at++])); };
  const all = (sql: string, ...params: unknown[]): unknown[] => JSON.parse(world.sql(fill(sql, params)) || "[]") as unknown[];
  return { all, first: (sql: string, ...params: unknown[]) => all(sql, ...params)[0] ?? null, run: (sql: string, ...params: unknown[]) => { world.sql(fill(sql, params)); return 0; }, write: (change: () => unknown) => change(), subscribe: () => () => undefined, useLive: vi.fn(), onRollback: vi.fn() };
});
vi.mock("@/db/kv", () => ({
  kvGet: (key: string) => (JSON.parse(world.sql(`SELECT value FROM kv WHERE key = '${key}'`) || "[]") as { value: string }[])[0]?.value ?? null,
  kvSet: (key: string, value: string) => { world.sql(`INSERT OR REPLACE INTO kv VALUES ('${key}', '${value}')`); },
  kvDelete: (key: string) => { world.sql(`DELETE FROM kv WHERE key = '${key}'`); },
}));
vi.mock("expo-crypto", () => ({ randomUUID, getRandomBytes: (n: number) => new Uint8Array(n).fill(171) }));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: async () => world.secret, setItemAsync: async (_: string, value: string) => { world.secret = value; }, deleteItemAsync: async () => { world.secret = null; },
}));
vi.mock("react-native", () => ({ AppState: {} }));
vi.mock("@/i18n", () => ({ i18n: () => ({ tag: "uk-UA" }) }));
vi.mock("./entitlement", () => ({ isPro: () => world.isPro }));
vi.mock("./api", () => ({
  ApiError: class extends Error { constructor(readonly code: string) { super(code); } },
  api: { mirrorSync: (_: string, request: MirrorSyncRequest) => { world.requests.push(request); return world.sync(request) as Promise<MirrorSyncResponse>; }, mirrorDelete: world.erase },
}));
const { MIGRATIONS } = await import("@/db/migrations");
const { createNote, getNote, purgeNotes, setTags, trashNote, updateNote } = await import("@/db/notes");
const { createFolder, deleteFolder } = await import("@/db/folders");
const { createReminder, getReminder } = await import("@/db/reminders");
const { getBatch, hasUnsent, undoBatch, unseenBatch, markSeen } = await import("@/db/mirror");
const { kvGet } = await import("@/db/kv");
const { syncMirror, turnOffAssistants, turnOnAssistants } = await import("./mirror");
const { ApiError } = await import("./api");

const BATCH = randomUUID();
const change = (summary: string, ...edits: MirrorEdit[]): MirrorChange => ({ id: randomUUID(), batchId: BATCH, assistant: "Claude", tool: "x", summary, at: 5000, status: "pending", edits });
const answer = (...changes: MirrorChange[]) => world.sync.mockResolvedValueOnce({ changes, more: false });
const last = () => world.requests.at(-1);
const newFields = { title: "New", body: "text", folderId: null, tags: ["a"], pinned: false, deletedAt: null };

let milk = "";
let trip = "";
let home = "";
beforeEach(async () => {
  world.file = path.join(mkdtempSync(path.join(tmpdir(), "kapka-")), "db");
  world.sql = (sql) => execFileSync("sqlite3", ["-json", world.file], { input: `PRAGMA foreign_keys = ON;\n${sql};`, encoding: "utf8" });
  world.sql(MIGRATIONS.join("\n"));
  Object.assign(world, { secret: null, isPro: true, requests: [] });
  world.sync.mockReset().mockResolvedValue({ changes: [], more: false });
  world.erase.mockReset().mockResolvedValue({ ok: true });
  vi.spyOn(console, "warn").mockReturnValue();
  home = createFolder({ name: "Дім", icon: "folder", color: "accent" });
  milk = createNote({ title: "Молоко", body: "Купити молоко", source: "text", folderId: home });
  trip = createNote({ title: "Trip", body: "It's far", source: "voice" });
  setTags(milk, ["shop"]);
  expect(hasUnsent()).toBe(false);
  await turnOnAssistants();
});

it("sends everything first, then only what changed", async () => {
  expect(world.requests).toHaveLength(1);
  expect(last()).toMatchObject({ reset: true, more: false, folders: [{ id: home, name: "Дім" }], notes: [{ id: milk, tags: ["shop"], folderId: home }, { id: trip, body: "It's far" }] });
  expect([kvGet("mirror"), world.secret]).toEqual(["on", "ab".repeat(32)]);
  updateNote(trip, { sortState: "sorted" });
  expect(hasUnsent()).toBe(false);
  updateNote(trip, { title: "Подорож" });
  const plan = createReminder({ title: "Go", kind: "task", dueAt: null, allDay: false, repeat: null, noteId: trip });
  await syncMirror();
  expect(last()).toMatchObject({ reset: false, folders: [], notes: [{ id: trip, title: "Подорож" }], plans: [{ id: plan, noteId: trip }], deleted: [] });
  deleteFolder(home);
  purgeNotes([trip]);
  await syncMirror();
  expect(last()?.notes?.map(({ id, folderId }) => [id, folderId])).toEqual([[milk, null]]);
  expect(last()?.deleted?.map(({ id }) => id).sort()).toEqual([home, trip, plan].sort());
  expect(hasUnsent()).toBe(false);
});

it("applies a batch, confirms it at once and takes it back whole", async () => {
  const [fresh, plan] = [randomUUID(), randomUUID()];
  const before = getNote(milk);
  answer(
    change("move", { type: "note", id: milk, before: { folderId: home }, after: { folderId: null } }),
    change("tags", { type: "note", id: milk, before: { tags: ["shop"] }, after: { tags: ["їжа"] } }),
    change("new", { type: "note", id: fresh, before: null, after: newFields }),
    change("plan", { type: "plan", id: plan, before: null, after: { title: "Call", kind: "reminder", noteId: fresh, dueAt: 9000, allDay: false, repeat: null, snoozedUntil: null, doneAt: null } }),
    change("trash", { type: "note", id: trip, before: { deletedAt: null }, after: { deletedAt: 5000 } }),
  );
  await syncMirror();
  expect(last()?.acks?.map(({ status }) => status)).toEqual(Array(5).fill("applied"));
  expect(last()).toMatchObject({ notes: [], plans: [], deleted: [] });
  expect(getNote(milk)).toMatchObject({ folderId: null, tags: ["їжа"], updatedAt: 5000 });
  expect(getNote(fresh)).toMatchObject({ title: "New", body: "text", tags: ["a"], sortState: "sorted" });
  expect(getReminder(plan)).toMatchObject({ title: "Call", noteId: fresh, dueAt: 9000 });
  expect(getNote(trip)?.deletedAt).toBe(5000);
  const batch = unseenBatch();
  expect(batch?.changes).toHaveLength(5);
  if (batch !== null) markSeen(batch);
  expect(unseenBatch()).toBeNull();

  expect(undoBatch(BATCH)).toEqual({ left: 0 });
  expect(getNote(milk)).toEqual({ ...before, updatedAt: getNote(milk)?.updatedAt });
  expect([getNote(fresh), getReminder(plan), getNote(trip)?.deletedAt]).toEqual([null, null, null]);
  await syncMirror();
  expect(last()?.notes?.map(({ id }) => id).sort()).toEqual([milk, trip].sort());
  expect(last()?.deleted?.map(({ id }) => id).sort()).toEqual([fresh, plan].sort());
});

it("lets the phone win over an edit made during the request, and what was built on it", async () => {
  world.sync.mockImplementationOnce(async () => {
    updateNote(milk, { body: "Моє" });
    return { changes: [
      change("body", { type: "note", id: milk, before: { body: "Купити молоко" }, after: { body: "Чуже" } }),
      change("merge", { type: "note", id: milk, before: { title: "Молоко" }, after: { title: "Усе" } }, { type: "note", id: trip, before: { deletedAt: null }, after: { deletedAt: 5000 } }),
      change("other", { type: "note", id: trip, before: { pinned: false }, after: { pinned: true } }),
    ], more: false };
  });
  await syncMirror();
  expect(last()?.acks?.map(({ status }) => status)).toEqual(["skipped", "skipped", "skipped"]);
  expect(last()?.notes).toMatchObject([{ id: milk, body: "Моє", title: "Молоко" }]);
  expect(getNote(trip)).toMatchObject({ deletedAt: null, pinned: false });
});

it("applies a change once when its confirmation was lost", async () => {
  const one = change("title", { type: "note", id: milk, before: { title: "Молоко" }, after: { title: "Хліб" } });
  world.sync.mockResolvedValueOnce({ changes: [one], more: false }).mockRejectedValueOnce(new ApiError("offline", ""));
  await syncMirror();
  expect(kvGet("problem:mirror")).toBe("offline");
  undoBatch(BATCH);
  answer(one);
  await syncMirror();
  expect(getNote(milk)?.title).toBe("Молоко");
  expect([last()?.acks, kvGet("problem:mirror"), hasUnsent()]).toEqual([[{ changeId: one.id, status: "applied" }], null, false]);
});

it("undo leaves what the person has worked on since, a merge as a whole", async () => {
  const fresh = randomUUID();
  answer(
    change("merge", { type: "note", id: milk, before: { body: "Купити молоко" }, after: { body: "Купити молоко\n\nIt's far" } }, { type: "note", id: trip, before: { deletedAt: null }, after: { deletedAt: 5000 } }),
    change("new", { type: "note", id: fresh, before: null, after: newFields }),
    change("folder", { type: "note", id: milk, before: { folderId: home }, after: { folderId: null } }),
  );
  await syncMirror();
  purgeNotes([trip]);
  const own = createReminder({ title: "Mine", kind: "task", dueAt: null, allDay: false, repeat: null, noteId: fresh });
  expect(undoBatch(BATCH)).toEqual({ left: 2 });
  expect(getNote(milk)).toMatchObject({ body: "Купити молоко\n\nIt's far", folderId: home });
  expect(getReminder(own)?.noteId).toBe(fresh);
  expect(getBatch(BATCH)?.changes.map(({ status }) => status)).toEqual(["applied", "applied", "undone"]);
});

it("starts again when the server has dropped the copy, and stops without Kapka Cloud", async () => {
  trashNote(trip);
  world.sync.mockRejectedValueOnce(new ApiError("mirror_not_found", ""));
  await syncMirror();
  expect(last()).toMatchObject({ reset: true, notes: [{ id: milk }, { id: trip }] });
  world.isPro = false;
  const count = world.requests.length;
  await syncMirror();
  expect([world.requests.length, kvGet("problem:mirror")]).toEqual([count, "cloud_required"]);
});

it("erases the copy when turned off, later if there is no internet", async () => {
  world.erase.mockRejectedValueOnce(new ApiError("offline", ""));
  await turnOffAssistants();
  expect([kvGet("mirror"), kvGet("mirrorLeaving"), world.secret === null]).toEqual([null, "1", false]);
  updateNote(milk, { title: "Private" });
  expect(hasUnsent()).toBe(false);
  await syncMirror();
  expect([kvGet("mirrorLeaving"), world.secret, kvGet("problem:mirror")]).toEqual([null, null, null]);
  // A secret left in the keychain by a removed app: nobody can turn that copy off any more.
  world.secret = "old";
  await syncMirror();
  expect([world.erase.mock.calls.length, world.secret]).toEqual([3, null]);
});

import { beforeEach, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ body: "", edit: vi.fn() }));
vi.mock("@/db/notes", () => ({ getNote: () => ({ body: world.body }), swapBody: (_: string, was: string, now: string) => { if (world.body !== was) return false; world.body = now; return true; } }));
vi.mock("@/db/settings", () => ({ aboutLine: () => "" }));
vi.mock("@/i18n", () => ({ speechLocale: () => "uk-UA" }));
vi.mock("./ai", () => ({ activeModel: () => Promise.resolve({ edit: world.edit }), problemOf: () => "busy" }));
const { cancelEdit, editNote, editsOf, repeatEdit, stepsOf, undoEdit } = await import("./edits");

let id = "";
beforeEach(() => {
  id = Math.random().toString();
  world.body = "купить хлеб купить хлеб";
  world.edit.mockReset();
  vi.spyOn(console, "warn").mockReturnValue();
});

it("changes the note at once and goes back step by step", async () => {
  world.edit.mockResolvedValueOnce("Купить хлеб.").mockResolvedValueOnce("Хлеб.");
  await editNote(id, { action: "fix" });
  await editNote(id, { action: "shorten" });
  expect(world.body).toBe("Хлеб.");
  undoEdit(id);
  expect(world.body).toBe("Купить хлеб.");
  undoEdit(id);
  expect(world.body).toBe("купить хлеб купить хлеб");
});

it("changes only the chosen part", async () => {
  world.edit.mockResolvedValue("Молоко");
  const done = await editNote(id, { action: "fix" }, { from: 0, to: 11 });
  expect(done).toMatchObject({ was: "купить хлеб", became: "Молоко" });
  expect(world.body).toBe("Молоко купить хлеб");
});

it("never writes over what the person typed meanwhile", async () => {
  world.edit.mockImplementation(() => { world.body = "інше"; return Promise.resolve("Купить хлеб."); });
  expect(await editNote(id, { action: "fix" })).toBeNull();
  expect(world.body).toBe("інше");
  expect(editsOf(id).work).toMatchObject({ at: "failed" });
});

it("offers no way back once the person has typed after the change", async () => {
  world.edit.mockResolvedValue("Купить хлеб.");
  await editNote(id, { action: "fix" });
  expect(stepsOf(editsOf(id), world.body)).toHaveLength(1);
  world.body = "Купить хлеб. И соль";
  expect(stepsOf(editsOf(id), world.body)).toHaveLength(0);
  undoEdit(id);
  expect(world.body).toBe("Купить хлеб. И соль");
});

it("a called-off edit changes nothing", async () => {
  world.edit.mockImplementation(() => { cancelEdit(id); return Promise.resolve("Купить хлеб."); });
  expect(await editNote(id, { action: "fix" })).toBeNull();
  expect(world.body).toBe("купить хлеб купить хлеб");
});

it("7: Again rewrites the same part, not the whole note", async () => {
  world.body = "Перший абзац.\n\nДругий абзац.";
  world.edit.mockResolvedValueOnce("Раз.").mockResolvedValueOnce("Один.");
  await editNote(id, { action: "shorten" }, { from: 0, to: 13 });
  const done = await repeatEdit(id, { action: "shorten" });
  expect(world.edit.mock.calls[1]?.[0]).toMatchObject({ text: "Перший абзац." });
  expect(done).toMatchObject({ was: "Перший абзац.", range: { from: 0, to: 13 } });
  expect(world.body).toBe("Один.\n\nДругий абзац.");
});

it("7: Again does nothing to a text that the person has changed since", async () => {
  world.edit.mockResolvedValue("Раз.");
  await editNote(id, { action: "shorten" });
  world.body = "Раз. І ще";
  expect(undoEdit(id)).toBe(false);
  expect(await repeatEdit(id, { action: "shorten" })).toBeNull();
  expect(world.body).toBe("Раз. І ще");
  expect(editsOf(id).work).toMatchObject({ at: "failed" });
});

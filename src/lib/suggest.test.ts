import { expect, it } from "vitest";
import { emptied, joinSuggested, movesOf, readSuggested, renameProposed, toProposal } from "./suggest";

const notes = ["a", "b", "c", "d", "e"].map((id) => ({ id, text: id, folderId: id === "e" ? "w" : null }));
const own = [{ id: "w", name: "Робота", icon: "work", color: "accent", count: 1 }];
const say = (folders: string[]) => JSON.stringify({ folders: [{ name: "Кіт", icon: "heart" }, { name: "Дім", icon: "rocket" }], notes: folders.map((folder, at) => ({ n: at + 1, folder })) });
const ids = () => { let n = 0; return () => `new${(n += 1)}`; };

it("reads folders, and only known icons and notes", () => {
  expect(readSuggested(`\`\`\`json\n${say(["Кіт", "кіт", "Дім", "-", "Дім", "Дім"])}\n\`\`\``, notes)).toEqual([{ name: "Кіт", icon: "heart", noteIds: ["a", "b"] }, { name: "Дім", icon: "folder", noteIds: ["c", "e"] }]);
  expect([readSuggested("no", notes), readSuggested("{}", notes)]).toEqual([null, null]);
  expect(joinSuggested([{ name: "Кіт", icon: "heart", noteIds: ["a"] }], [{ name: "кіт", icon: "star", noteIds: ["b"] }, { name: "Сад", icon: "star", noteIds: ["c"] }]).map(({ noteIds }) => noteIds)).toEqual([["a", "b"], ["c"]]);
});
it("one note makes no new folder, an own one keeps its name, a new one gets a colour nobody has", () => {
  const { folders } = toProposal([{ name: "Сад", icon: "star", noteIds: ["d"] }, { name: "робота", icon: "star", noteIds: ["c"] }, { name: "Кіт", icon: "heart", noteIds: ["a", "b"] }], own, ids());
  expect(folders.map(({ name, ownId, color }) => [name, ownId, color])).toEqual([["Кіт", null, "accent2"], ["Робота", "w", "accent"]]);
});
it("a taken name joins two folders", () => {
  const first = toProposal([{ name: "Кіт", icon: "heart", noteIds: ["a", "b"] }, { name: "Дім", icon: "home", noteIds: ["c", "d"] }], own, ids());
  expect(renameProposed(first, "new1", { name: "дім", icon: "star" }, own).folders).toMatchObject([{ name: "Дім", noteIds: ["c", "d", "a", "b"] }]);
  expect(renameProposed(first, "new1", { name: "робота ", icon: "star" }, own).folders[0]).toMatchObject({ name: "Робота", ownId: "w", id: "w" });
  expect(renameProposed(first, "new1", { name: "Мурчик", icon: "star" }, own).folders[0]).toMatchObject({ name: "Мурчик", icon: "star", ownId: null });
});
it("counts only what would move, and finds the folder that stays empty", () => {
  const proposal = toProposal([{ name: "Кіт", icon: "heart", noteIds: ["a", "e", "gone"] }], own, ids());
  const rows = movesOf(proposal, notes);
  expect(rows[0]?.moves).toEqual(["a", "e"]);
  expect(emptied(rows, notes, own).map(({ id }) => id)).toEqual(["w"]);
  expect(emptied(rows.map((row) => ({ ...row, isOn: false })), notes, own)).toEqual([]);
});

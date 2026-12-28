import { expect, it, vi } from "vitest";
import { fixText, findPlace, planTidy, titlesFor, type TidyFolder, type TidyNote } from "./tidy";

const folders: TidyFolder[] = [
  { id: "todo", name: "Справи", icon: "list", color: "accent", isNew: false },
  { id: "flat", name: "Нова квартира", icon: "home", color: "accent", isNew: false },
  { id: "health", name: "Здоров’я", icon: "heart", color: "accent", isNew: true },
];
const note = (id: string, folderId: string | null, more: Partial<TidyNote> = {}): TidyNote => ({ id, title: id, folderId, tags: [], body: "Текст.", isVoice: true, ...more });

it("makes a new folder only for several notes", () => {
  const notes = [note("a", null), note("b", null), note("c", null)];
  const all = (folderId: string) => notes.map(({ id }) => ({ noteId: id, folderId, tags: [] }));
  const plan = planTidy(notes, folders, all("health"), {});
  expect(plan.changes.map(({ noteId, to }) => [noteId, to])).toEqual([["a", "health"], ["b", "health"], ["c", "health"]]);
  expect(planTidy(notes.slice(0, 2), folders, all("health"), {})).toEqual({ folders: folders.slice(0, 2), changes: [], texts: [] });
});
it("moves a note of the rules to a topic, and never from a topic to a folder that takes anything", () => {
  const to = (from: string, folderId: string) => planTidy([note("a", from)], folders, [{ noteId: "a", folderId, tags: [], said: "todo" }], {}).changes.map((change) => change.to);
  expect([to("todo", "flat"), to("flat", "todo"), to("todo", "todo"), to("todo", "health")]).toEqual([["flat"], [], [], []]);
});
it("adds only tags that will find more than one note", () => {
  const notes = [note("a", "todo", { tags: ["ремонт"] }), note("b", "todo")];
  const plan = planTidy(notes, folders, [{ noteId: "a", folderId: null, tags: ["ремонт", "драбина"] }, { noteId: "b", folderId: "todo", tags: ["ремонт"] }], { ремонт: 1 });
  expect(plan.changes).toEqual([{ noteId: "b", title: "b", to: null, from: "todo", tags: ["ремонт"] }]);
});
it("leaves the tags of a note that has some", () => {
  const plan = planTidy([note("a", "todo", { tags: ["сад"] })], folders, [{ noteId: "a", folderId: null, tags: ["плани"] }], { плани: 5 });
  expect(plan.changes).toEqual([]);
});
it("fixes the text of a dictation that was looked at, and of no other", () => {
  const notes = [note("a", "todo", { body: "без крапки" }), note("b", "todo", { body: "без крапки" })];
  expect(planTidy(notes, folders, [{ noteId: "a", folderId: null, tags: [] }], {})).toMatchObject({ changes: [], texts: [{ noteId: "a", text: "Без крапки" }] });
});
it.each([
  ["купити молоко і і хліб", "Купити молоко і хліб"],
  ["треба подзвонити треба подзвонити мамі. вона чекає", "Треба подзвонити мамі. Вона чекає"],
  ["Це дуже дуже добре", "Це дуже дуже добре"],
  ["Аналіз зліва", "Аналіз зліва"],
])("fixes dictated text: %s", (text, fixed) => expect(fixText(text)).toBe(fixed));

const own = [{ id: "flat", name: "New flat" }, { id: "mine", name: "Personal" }];
const fresh = [{ id: "home", name: "Home" }, { id: "health", name: "Health" }];
/** Answers the first question, then the second one, each with tags of its own. */
const model = (...answers: (string | null)[]) => vi.fn(async () => ({ folderId: answers.shift() ?? null, tags: [answers.length === 0 ? "last" : "first"] }));
it("keeps the folder of the person that fits, whatever new one is named", async () => {
  const ask = model("flat", "home");
  expect(await findPlace(ask, own, fresh)).toEqual({ folderId: "flat", tags: ["last"] });
  expect(ask.mock.calls).toEqual([[own], [fresh]]);
});
it("takes a new folder for a note about none of the folders, and for one in Personal, which takes everything", async () => {
  expect(await findPlace(model(null, "health"), own, fresh)).toEqual({ folderId: "health", tags: ["last"] });
  expect(await findPlace(model("mine", "health"), own, fresh)).toEqual({ folderId: "health", said: "mine", tags: ["last"] });
  expect(await findPlace(model("mine", null), own, fresh)).toMatchObject({ folderId: "mine" });
  expect(await findPlace(model("health"), [], fresh)).toEqual({ folderId: "health", tags: ["last"] });
});
it("makes the first folders for single notes too, when there are none", () => {
  const fresh = folders.filter(({ isNew }) => isNew);
  const plan = planTidy([note("a", null), note("b", null)], fresh, [{ noteId: "a", folderId: "health", tags: [] }, { noteId: "b", folderId: null, tags: [] }], {});
  expect(plan).toEqual({ folders: fresh, changes: [{ noteId: "a", title: "a", to: "health", from: null, tags: [] }], texts: [] });
});
it("a note for a new folder that is not made goes where its words point", () => {
  const guesses = [{ noteId: "a", folderId: "health", tags: [], said: "todo" }, { noteId: "b", folderId: "health", tags: [], said: null }];
  expect(planTidy([note("a", null), note("b", null)], folders, guesses, {})).toMatchObject({ folders: folders.slice(0, 2), changes: [{ noteId: "a", to: "todo" }] });
  expect(planTidy([note("a", "flat")], folders, guesses, {}).changes).toEqual([]);
});
it("shows fewer titles when there are many folders", () => {
  const titles = ["a", "b", "c", "d", "e"];
  expect([1, 6, 10, 15, 40].map((count) => titlesFor(count, titles).length)).toEqual([4, 4, 3, 2, 0]);
});

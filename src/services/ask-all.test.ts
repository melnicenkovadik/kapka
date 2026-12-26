import { beforeEach, expect, it, vi } from "vitest";
import { AiError, type TextModel } from "@/kapka-ai";
import { createNote, getNote, listFolders, model, trashNote, undoBatch, updateNote, world } from "./pipeline-testbed";
import { getSettings } from "@/db/settings";
import { applyAsk, canAskAll, canSearchFor, lookThrough, withoutGone } from "./ask-all";
import { proposalOf } from "@/lib/ask-all";

const mind = vi.hoisted(() => ({ asked: [] as string[], failsAt: "" }));
vi.mock("./phone-ai", () => ({ phoneMind: () => ({
  ask: async () => "{}",
  sureOf: async (question: string) => { const note = /Note: (.*)/.exec(question)?.[1] ?? ""; if (mind.failsAt !== "" && note.includes(mind.failsAt)) throw new Error("the model fell"); mind.asked.push(note); return note.includes("кіт") ? 5 : -5; },
}) }));
vi.mock("./phone-fit", () => ({ hasPhoneModels: true }));
beforeEach(() => { world.source = "key"; world.locale = "uk-UA"; world.comes = { id: "gemma4-e2b" }; });

/** A vendor that says "yes" to every note with the word. */
const vendor = (word: string): TextModel => ({
  ...model(async () => { throw new AiError("bad_output"); }),
  answer: async ({ input }) => {
    const asked = input.startsWith("{") ? (JSON.parse(input) as { notes: { n: number; text: string }[] }) : null;
    return `\`\`\`json\n${JSON.stringify(asked === null ? { english: "", words: [] } : { yes: asked.notes.filter(({ text }) => text.includes(word)).map(({ n }) => n), maybe: [] })}\n\`\`\``;
  },
});

it("a key only searches, and what is applied is what was looked at", async () => {
  world.model = vendor("кіт");
  const [cat, moved] = [createNote({ body: "кіт і корм", source: "text" }), createNote({ body: "кіт і лоток", source: "text" })];
  createNote({ body: "хліб", source: "text" });
  const seen: number[] = [];
  const { proposal, search } = await lookThrough({ request: "Збери все про кота в папку Кіт" }, new AbortController().signal, ({ proposal: { kind, ...rest } }) => { if (kind !== "ask" && "looked" in rest) seen.push(rest.looked); });
  expect(proposal).toMatchObject({ kind: "find", isChangeAsked: true, looked: 3, total: 3 });
  expect([listFolders().some(({ name }) => name === "Кіт"), seen]).toEqual([false, [3]]);
  if (search === null) throw new Error("nothing was found");

  const change = proposalOf({ ...search, canChange: true });
  if (change.kind !== "change") throw new Error("no change");
  // The person has worked on one of them while the list was on the screen.
  updateNote(moved, { body: "кіт у відпустці" });
  const { batchId, noteIds, missed } = applyAsk(change, new Set([cat, moved]), search);
  expect([noteIds, missed, getNote(moved)?.folderId]).toEqual([[cat], 1, null]);
  expect(listFolders().find(({ id }) => id === getNote(cat)?.folderId)?.name).toBe("Кіт");
  expect(undoBatch(batchId ?? "")).toEqual({ left: 0 });
  expect([getNote(cat)?.folderId, listFolders().some(({ name }) => name === "Кіт")]).toEqual([null, false]);
});

it("no ticked note makes no empty folder", async () => {
  world.model = vendor("кіт");
  createNote({ body: "кіт", source: "text" });
  const { search } = await lookThrough({ request: "Збери все про кота в папку Кіт" }, new AbortController().signal, () => undefined);
  if (search === null) throw new Error("nothing was found");
  const change = proposalOf({ ...search, canChange: true });
  if (change.kind !== "change") throw new Error("no change");
  const before = listFolders().length;
  expect(applyAsk(change, new Set(), search)).toEqual({ batchId: null, noteIds: [], missed: 0 });
  expect(listFolders()).toHaveLength(before);
});

it("the model of the phone is offered only for the languages it searches well in", async () => {
  world.source = "model";
  const german = await lookThrough({ request: "Finde alles über die Katze" }, new AbortController().signal, () => undefined);
  expect(german.proposal).toEqual({ kind: "ask", why: "language" });
  world.locale = "de-DE";
  expect(canAskAll(getSettings())).toBe(false);
  world.source = "key";
  expect(canAskAll(getSettings())).toBe(true);
  world.locale = "uk-UA";
});

it("offers the search only for a model that searches well and will really be here, and for a language it was checked in", () => {
  world.source = "rules";
  const isOffered = (locale: string): boolean => { world.locale = locale; return canAskAll(getSettings()); };
  expect(["uk-UA", "ru-RU", "en-US", "fr-FR", "pl-PL", "it-IT", "es-ES", "de-DE"].filter(isOffered)).toEqual(["uk-UA", "ru-RU", "en-US", "fr-FR"]);
  // Little space: the medium one would come.
  world.comes = { id: "qwen3.5-2b", isSmall: true };
  expect(isOffered("uk-UA")).toBe(false);
  world.comes = null;
  expect(isOffered("uk-UA")).toBe(false);
});
it("does not refuse a request because of one foreign word", () => {
  world.source = "model";
  expect(["Знайди Las Vegas", "Find red hat", "Find all war movies", "Finde alles über die Katze"].map((request) => canSearchFor(request))).toEqual([true, true, true, false]);
});
it("keeps what was found when the model falls, and goes on from the same note", async () => {
  world.source = "model";
  const bodies = ["хліб", "молоко", "сіль", "цукор", "чай", "рис", "кіт і корм"];
  for (const body of bodies) createNote({ body, source: "text" });
  mind.failsAt = "молоко";
  const first = await lookThrough({ request: "Знайди про кота" }, new AbortController().signal, () => undefined);
  expect(first).toMatchObject({ problem: "busy", proposal: { kind: "find", noteIds: [expect.any(String)], total: 7 } });
  const done = first.search?.sure.length ?? 0;
  expect(done).toBeGreaterThan(0);
  mind.failsAt = "";
  mind.asked = [];
  if (first.search === null) throw new Error("nothing was kept");
  const { proposal, problem } = await lookThrough({ search: first.search }, new AbortController().signal, () => undefined);
  expect([problem, proposal.kind === "find" && proposal.looked]).toEqual([undefined, 7]);
  expect(mind.asked.filter((body) => bodies.includes(body))).toHaveLength(7 - done);
});
it("a note that went to Trash leaves the answer and its count", async () => {
  world.model = vendor("кіт");
  const [cat, gone] = [createNote({ body: "кіт і корм", source: "text" }), createNote({ body: "кіт і лоток", source: "text" })];
  const { proposal } = await lookThrough({ request: "Знайди про кота" }, new AbortController().signal, () => undefined);
  trashNote(gone);
  expect(withoutGone(proposal)).toMatchObject({ noteIds: [cat] });
});

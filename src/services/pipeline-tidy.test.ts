import { afterEach, describe, expect, it, vi } from "vitest";
import { MIGRATIONS, answer, applySuggest, closeSuggest, countOpen, createFolder, createNote, deleteFolder, dropSuggest, dropTidy, getFolder, getNote, kvGet, kvSet, listFolders, model, nameProposed, noteChanges, processNote, proposalNow, resumeSuggest, resumeTidy, screen, setTags, startSuggest, startTidy, stopTidy, suggestNow, tickProposed, tickRemoved, tidyNow, titleOf, trashNote, undoSorting, undoTidy, undoTidyOf, updateNote, work, world } from "./pipeline-testbed";

type LastTidy = import("./tidy").LastTidy;
const lastTidy = (): LastTidy => JSON.parse(kvGet("lastTidy") ?? "null") as LastTidy;
/** Asks about one note at a time in the order of the list, as the model on the phone answers. */
const placing = (place: (text: string) => Promise<string | null> | string | null): string[] => {
  const asked: string[] = [];
  world.model = { ...model(async () => answer({})), place: async ({ text, folders }) => {
    // The second question of the two, with the new folders: this model knows none.
    if (!folders.some(({ id }) => id === work)) return { folderId: null, tags: [] };
    asked.push(text);
    return { folderId: await place(text), tags: [] };
  } };
  return asked;
};
const loose = (...texts: string[]): string[] => texts.map((body) => createNote({ body, source: "text" }));
const placeOf = (id: string) => { const note = getNote(id); return [note?.folderId ?? null, note?.placedBy ?? null]; };

describe("tidy up when some answers are no good", () => {
  const tidyWith = async (answers: (text: string, tries: number) => string | null) => {
    const ids = loose("один", "два", "три", "чотири", "п’ять", "шість");
    const tried = new Map<string, number>();
    placing((text) => {
      const tries = (tried.get(text) ?? 0) + 1;
      tried.set(text, tries);
      const fault = answers(text, tries);
      if (fault !== null) throw new Error(fault);
      return work;
    });
    await startTidy();
    const { problem, missed } = lastTidy();
    return { sorted: ids.map((id) => getNote(id)?.folderId === work), problem, missed };
  };
  it("a note with a bad answer is asked about once more", async () => {
    expect(await tidyWith((text, tries) => (text === "два" && tries === 1 ? "bad" : null))).toEqual({ sorted: [true, true, true, true, true, true], problem: null, missed: 0 });
  });
  it("then it is skipped and counted, however many there are in a row, and the others are placed", async () => {
    expect(await tidyWith((text) => (text === "шість" ? null : "bad"))).toEqual({ sorted: [false, false, false, false, false, true], problem: null, missed: 5 });
  });
  it("an engine that never answers is not asked about every note, and that is not 'all in place'", async () => {
    expect(await tidyWith(() => "stopped")).toEqual({ sorted: [false, false, false, false, false, false], problem: "busy", missed: 6 });
  });
});

describe("tidy up works without a page", () => {
  const other = () => listFolders().find(({ id }) => id !== work)?.id ?? "";
  it("takes notes outside folders and those the rules have placed, never those of the person or of a model", async () => {
    const [free, ruled, own, modelled, takenOut] = loose("free", "ruled", "own", "modelled", "taken out") as [string, string, string, string, string];
    updateNote(ruled, { folderId: other(), placedBy: "rules" });
    updateNote(own, { folderId: other() });
    updateNote(modelled, { folderId: other(), placedBy: "model" });
    updateNote(takenOut, { folderId: other() });
    updateNote(takenOut, { folderId: null });
    const asked = placing(() => work);
    await startTidy();
    expect(asked.sort()).toEqual(["free", "ruled"]);
    expect([free, ruled, own, modelled, takenOut].map(placeOf)).toEqual([[work, "model"], [work, "model"], [other(), "person"], [other(), "model"], [null, "person"]]);
    expect(lastTidy()).toMatchObject({ count: 2, seen: 5, missed: 0, problem: null, isStopped: false });
    // Notes written after it bring the button back, see features/sorting.tsx.
    expect(countOpen((lastTidy().at ?? 0) + 1)).toBe(0);
    createNote({ body: "Something new", source: "text", createdAt: (lastTidy().at ?? 0) + 5 });
    expect(countOpen((lastTidy().at ?? 0) + 1)).toBe(1);
    expect(tidyNow()).toBeNull();
  });
  it("keeps what is written, moved and deleted while it works", async () => {
    const [edited, moved, gone] = ["a", "b", "c"].map((title) => createNote({ title, body: "buy buy bread", source: "voice" })) as [string, string, string];
    let isFirst = true;
    placing(() => {
      if (isFirst) { updateNote(edited, { body: "Call 123. New line" }); updateNote(moved, { folderId: other() }); trashNote(gone); }
      isFirst = false;
      return work;
    });
    await startTidy();
    expect([edited, moved].map((id) => [getNote(id)?.body, getNote(id)?.folderId])).toEqual([["Call 123. New line", work], ["buy buy bread", other()]]);
    expect(getNote(gone)?.folderId).toBeNull();
  });
  it("goes on from the same note after the app was closed", async () => {
    loose("one", "two", "three", "four", "five", "six");
    let count = 0;
    placing(() => { count += 1; return count > 2 ? new Promise<string>(() => undefined) : work; });
    void startTidy();
    await vi.waitFor(() => expect(count).toBe(6), { timeout: 20_000 });
    const saved = kvGet("tidyRun") ?? "";
    expect((JSON.parse(saved) as { left: string[] }).left).toHaveLength(4);
    // The process is killed: only what is on disk stays.
    dropTidy();
    kvSet("tidyRun", saved);
    const asked = placing(() => work);
    await resumeTidy();
    expect(asked).toHaveLength(4);
    expect(lastTidy()).toMatchObject({ count: 6, done: 6, total: 6 });
    expect(kvGet("tidyRun")).toBeNull();
    await resumeTidy();
    expect(asked).toHaveLength(4);
  }, 30_000);
  it("a stop writes what is ready, and nothing ready is said as a stop", async () => {
    const ids = loose("one", "two", "three", "four", "five", "six");
    placing((text) => { if (text === "six") stopTidy(); return work; });
    await startTidy();
    expect(lastTidy().isStopped).toBe(true);
    expect(lastTidy().count).toBe(ids.filter((id) => getNote(id)?.folderId === work).length);
  });
  it("a stop does not wait for the answer that is on its way, and that answer changes nothing", async () => {
    const [id] = loose("one") as [string];
    let late: (folderId: string) => void = () => undefined;
    placing(() => new Promise<string>((resolve) => { late = resolve; stopTidy(); }));
    await startTidy();
    expect(lastTidy()).toMatchObject({ isStopped: true, count: 0 });
    late(work);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([getNote(id)?.folderId, kvGet("tidyRun"), tidyNow()]).toEqual([null, null, null]);
  });
  it("undo puts everything back after a restart, and one note can go back alone", async () => {
    const [first, second] = loose("one", "two") as [string, string];
    updateNote(second, { folderId: other(), placedBy: "rules" });
    placing(() => work);
    await startTidy();
    const before = lastTidy();
    const change = noteChanges(before.batchId ?? "").find(({ noteId }) => noteId === first);
    if (change === undefined) throw new Error("no change");
    undoTidyOf(before, change);
    // The person has said where it belongs, so the next one leaves it.
    expect(placeOf(first)).toEqual([null, "person"]);
    expect(lastTidy().count).toBe(1);
    undoTidy(lastTidy());
    expect(placeOf(second)).toEqual([other(), "rules"]);
    expect(kvGet("lastTidy")).toBeNull();
  });
  it("an app that left the screen is no failure, and the end is told once", async () => {
    Object.assign(screen, { news: [] });
    const [id] = loose("one") as [string];
    let isFirst = true;
    placing(() => {
      if (!isFirst) return work;
      isFirst = false;
      Object.assign(screen, { isOn: false, leaves: screen.leaves + 1 });
      setTimeout(() => { screen.isOn = true; screen.back.splice(0).forEach((back) => back()); screen.isOn = false; }, 20);
      throw new Error("network");
    });
    await startTidy();
    screen.isOn = true;
    expect(getNote(id)?.folderId).toBe(work);
    expect(lastTidy()).toMatchObject({ problem: null, missed: 0 });
    expect(screen.news).toEqual(["tidyDone: notesChanged"]);
  });
  it("work that closes the app every time is not started for ever", async () => {
    loose("one");
    // Of someone else's server. The model on the phone has its own count, see phone-ai.test.ts.
    const asked: string[] = [];
    world.model = { ...model(async () => answer({})), structure: async ({ text }) => { asked.push(text); return answer({ folderId: work }); } };
    kvSet("tidyRun", JSON.stringify({ left: ["x"], total: 1, seen: 1, fresh: [], guesses: [], missed: 0, tries: 3 }));
    await resumeTidy();
    expect(asked).toEqual([]);
    expect(lastTidy()).toMatchObject({ problem: "busy", missed: 1 });
  });
});

describe("suggest folders", () => {
  const note = (body: string, patch: { folderId?: string; placedBy?: "person" | "rules" | "model" } = {}): string => { const id = createNote({ body, source: "text" }); updateNote(id, { sortState: "sorted", ...patch }); return id; };
  /** Notes are named by the folder they belong to: "кіт 1" goes to "Кіт". */
  const choosing = (reply?: () => Promise<string>) => {
    world.source = "key";
    const asked: string[] = [];
    world.model = { ...model(async () => answer({})), edit: async ({ text }) => {
      asked.push(text);
      if (reply !== undefined) return reply();
      const names = text.split("\n").map((line) => line.replace(/^\d+\. /, "").split(" ")[0] ?? "");
      return JSON.stringify({ folders: [{ name: "кіт", icon: "heart" }], notes: names.map((folder, at) => ({ n: at + 1, folder })) });
    } };
    return asked;
  };
  const home = () => listFolders().find(({ name }) => name === "Особисте")?.id ?? "";
  afterEach(() => { dropSuggest(); world.source = "model"; });
  it("proposes, changes nothing before the yes, and undo brings the removed folder back", async () => {
    const [a, b, c, mine] = [note("кіт 1"), note("кіт 2", { folderId: home(), placedBy: "model" }), note("робота 1"), note("кіт 3", { folderId: work, placedBy: "person" })];
    note("сад 1");
    const asked = choosing();
    const was = getFolder(home());
    await startSuggest();
    expect(asked[0]).not.toContain("кіт 3");
    expect(getNote(a)?.folderId).toBeNull();
    const view = proposalNow();
    expect(view?.fresh.map(({ name, icon, moves }) => [name, icon, moves.length])).toEqual([["Кіт", "heart", 2]]);
    expect(view?.added.map(({ name, moves }) => [name, moves])).toEqual([["Робота", [c]]]);
    // The person made it, so nothing is ticked for them.
    expect(view?.empty.map(({ id, isOn }) => [id, isOn])).toEqual([[was?.id, false]]);
    tickRemoved(was?.id ?? "", true);
    applySuggest();
    const cat = listFolders().find(({ name }) => name === "Кіт")?.id;
    expect([a, b, c, mine].map((id) => getNote(id)?.folderId)).toEqual([cat, cat, work, work]);
    expect(getFolder(was?.id ?? "")).toBeNull();
    const last = JSON.parse(kvGet("lastTidy") ?? "") as Parameters<typeof undoTidy>[0];
    expect(last.count).toBe(3);
    undoTidy(last);
    expect(getFolder(was?.id ?? "")).toEqual(was);
    expect([a, b, c].map(placeOf)).toEqual([[null, null], [was?.id, "model"], [null, null]]);
    expect(cat === undefined ? undefined : getFolder(cat)).toBeNull();
  });
  it("the card counts what the page shows, and goes when there is nothing to show", async () => {
    const all = [note("кіт 1"), note("кіт 2"), note("сад 1"), note("сад 2")];
    choosing();
    await startSuggest();
    const shown = () => { const card = suggestNow(); return card?.at === "ready" ? titleOf(card.view, ((key: string, params?: { n: number }) => `${key} ${params?.n ?? ""}`) as Parameters<typeof titleOf>[1]) : null; };
    const many = shown();
    all.slice(0, 2).forEach(trashNote);
    expect([many, shown(), proposalNow()?.fresh.length]).toEqual(["foldersReady 2", "foldersReady 1", 1]);
    all.slice(2).forEach(trashNote);
    expect([shown(), suggestNow()]).toEqual([null, null]);
  });
  it("one note goes back into the folder that went with it", async () => {
    const b = note("кіт 2", { folderId: home(), placedBy: "model" });
    note("кіт 1");
    const was = home();
    choosing();
    await startSuggest();
    tickRemoved(was, true);
    applySuggest();
    const last = JSON.parse(kvGet("lastTidy") ?? "") as Parameters<typeof undoTidy>[0];
    const change = noteChanges(last.batchId ?? "").find(({ noteId }) => noteId === b);
    if (change === undefined) throw new Error("no change");
    undoTidyOf(last, change);
    expect(getNote(b)?.folderId).toBe(was);
  });
  it("what the person did while it waited stays", async () => {
    const [a, b, c] = [note("кіт 1"), note("кіт 2"), note("кіт 3")];
    choosing();
    await startSuggest();
    updateNote(a, { folderId: work });
    trashNote(b);
    applySuggest();
    expect([getNote(a)?.folderId, getNote(b)?.folderId]).toEqual([work, null]);
    expect(getFolder(getNote(c)?.folderId ?? "")?.name).toBe("Кіт");
  });
  it("an unticked folder is not made, a taken name joins the two", async () => {
    const [a, b] = [note("кіт 1"), note("кіт 2")];
    const s = [note("сад 1"), note("сад 2")];
    choosing();
    await startSuggest();
    const [first, second] = proposalNow()?.fresh ?? [];
    if (first === undefined || second === undefined) throw new Error("two folders");
    const [cat, garden] = first.name === "Кіт" ? [first, second] : [second, first];
    tickProposed(garden.id);
    nameProposed(cat.id, { name: "робота", icon: "star" });
    applySuggest();
    expect([a, b, ...s].map((id) => getNote(id)?.folderId)).toEqual([work, work, null, null]);
  });
  it("many notes go in parts, and a folder of two parts is one", async () => {
    for (let at = 0; at < 61; at += 1) note(`кіт ${at}`);
    const asked = choosing();
    await startSuggest();
    expect(asked.map((text) => text.split("\n").length)).toEqual([60, 1]);
    expect(proposalNow()?.fresh.map(({ moves }) => moves.length)).toEqual([61]);
  }, 60_000);
  it("a stop and a failure leave the proposal that was there, and a closed app begins again", async () => {
    note("кіт 1"); note("кіт 2");
    choosing();
    await startSuggest();
    choosing(() => new Promise(() => undefined));
    void startSuggest("more");
    await vi.waitFor(() => expect(kvGet("suggest")).toContain("choosing"));
    closeSuggest();
    expect(proposalNow()?.fresh).toHaveLength(1);
    const asked = choosing(async () => "no");
    await startSuggest();
    expect([asked.length, (JSON.parse(kvGet("suggest") ?? "") as { at: string }).at]).toEqual([2, "failed"]);
    closeSuggest();
    expect(proposalNow()?.fresh).toHaveLength(1);
    kvSet("suggest", JSON.stringify({ at: "choosing", amount: null, tries: 1, before: null }));
    choosing();
    await resumeSuggest();
    expect(proposalNow()?.fresh).toHaveLength(1);
    // Without the key there is nobody to ask.
    kvSet("suggest", JSON.stringify({ at: "choosing", amount: null, tries: 1, before: null }));
    world.source = "model";
    await resumeSuggest();
    expect(kvGet("suggest")).toBeNull();
  });
});

describe("tags", () => {
  const note = (body: string): string => createNote({ body, source: "text" });
  const tagsOf = (id: string) => getNote(id)?.tags;
  it("are kept as they were written, and one tag has one spelling", () => {
    const [a, b, c] = [note("перша"), note("друга"), note("третя")];
    setTags(a, ["Arbeit", "#arbeit", "Übung"]);
    setTags(b, ["arbeit", "übung", "Дім"]);
    setTags(c, ["дім"]);
    expect([a, b, c].map((id) => [...(tagsOf(id) ?? [])].sort())).toEqual([["Arbeit", "Übung"], ["Arbeit", "Übung", "Дім"], ["Дім"]]);
  });
  it("what was there stays as it is, and a tag that nobody has any more can be written anew", () => {
    const [a, b] = [note("перша"), note("друга")];
    setTags(a, ["robot"]);
    setTags(b, ["Robot"]);
    expect([tagsOf(a), tagsOf(b)]).toEqual([["robot"], ["robot"]]);
    setTags(a, []); setTags(b, []);
    setTags(a, ["Robot"]);
    expect(tagsOf(a)).toEqual(["Robot"]);
  });
});

describe("who has placed a note", () => {
  it("the person by hand and with the folder it was written in, a model by its answer, nobody when the folder is deleted", async () => {
    const id = createNote({ body: "Лист", source: "text", folderId: work });
    expect(placeOf(id)).toEqual([work, "person"]);
    deleteFolder(work);
    expect(placeOf(id)).toEqual([null, null]);
    const folder = createFolder({ name: "Листи", icon: "text", color: "text" });
    world.model = model(async () => answer({ folderId: folder }));
    const sorted = createNote({ body: "Лист до редакції", source: "text" });
    await processNote(sorted);
    expect(placeOf(sorted)).toEqual([folder, "model"]);
    undoSorting(sorted);
    expect(placeOf(sorted)[1]).not.toBe("model");
  });
  it("old notes count as placed by the rules, unless the person moved them", () => {
    const at = MIGRATIONS.length - 1;
    expect(MIGRATIONS[at]).toContain("placed_by");
    world.sql("ALTER TABLE notes DROP COLUMN placed_by");
    world.sql(`INSERT INTO notes (id, title, body, source, folder_id, created_at, updated_at, sort_state) VALUES ('old', '', 'x', 'text', '${work}', 1, 1, 'sorted'), ('free', '', 'x', 'text', NULL, 1, 1, 'sorted')`);
    world.sql(MIGRATIONS[at] ?? "");
    expect([placeOf("old"), placeOf("free")]).toEqual([[work, "rules"], [null, null]]);
  });
});

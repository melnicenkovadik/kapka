import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { StructureResponse, TextModel } from "@/kapka-ai";
import { toOffsetIso } from "@/lib/dates";
import { WORK_NOTE, addPlans, answer, createFolder, createNote, createReminder, deleteFolder, deleteReminder, findPlans, getBatch, getFolder, getNote, listFolders, listForNote, listNotes, listOpen, model, offersOf, openOffers, processNote, replaceText, restoreNote, runActions, setTags, snoozeReminder, sortWaiting, trashNote, undoBatch, undoSorting, unseenBatch, updateNote, updateReminder, work, world } from "./pipeline-testbed";

it.each<[string, () => TextModel | null]>([
  ["simple rules", () => null],
  ["a model that names the deleted folder", () => model(async () => answer({ folderId: work }))],
  ["a model that fails", () => model(async () => { throw new Error("out of memory"); })],
])("a note about work is saved without the folder Work: %s", async (_, make) => {
  deleteFolder(work);
  world.model = make();
  const id = createNote({ body: WORK_NOTE, source: "voice" });
  await processNote(id);
  expect(getNote(id)).toMatchObject({ sortState: "sorted", folderId: null });
  expect(listNotes({ limit: 4 }).map((note) => note.id)).toEqual([id]);
  expect(listForNote(id)).toHaveLength(1);
});

it("the folder is deleted while the model is thinking", async () => {
  world.model = model(async () => { deleteFolder(work); return answer({ folderId: work }); });
  const id = createNote({ body: WORK_NOTE, source: "text", folderId: work });
  await processNote(id);
  expect(getNote(id)).toMatchObject({ sortState: "sorted", folderId: null });
});

it("a note written for a folder that is gone is still saved", () => {
  deleteFolder(work);
  expect(getNote(createNote({ body: WORK_NOTE, source: "text", folderId: work }))).toMatchObject({ body: WORK_NOTE, folderId: null });
});

// In the evening itself the hour of "tonight" is a guess, so that plan is offered and not made.
it.each<[number, string[], string[]]>([
  [10, ["Випустити застосунок у App Store", "Закачати фільм месники", "Помити лоток коту"], []],
  [21, ["Випустити застосунок у App Store", "Помити лоток коту"], ["Закачати фільм месники"]],
])("a model that forgets reminders does not lose them, at %i:00", async (hour, made, offered) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, hour) });
  onTestFinished(() => { vi.useRealTimers(); });
  world.model = { ...model(async () => answer({ items: [{ kind: "task", title: "Помити лоток кота", dueAt: null, allDay: false, repeat: null }] })), engine: "local/test" };
  const id = createNote({ body: "Сьогодні ввечері нагадай мені закачати фільм месники завтра ввечері нагадай мені помити лоток коту а через 3 дні створи нагадування про те що треба випустити застосунок у App Store", source: "voice" });
  await processNote(id);
  expect(listForNote(id).map(({ title, dueAt }) => [title, dueAt !== null]).sort()).toEqual(made.map((title) => [title, true]));
  expect(openOffers(Date.now()).flatMap(({ offers }) => offers.map(({ title }) => title))).toEqual(offered);
});

it("the rules place the note before the model answers, and the model takes over", async () => {
  // On a Friday "tomorrow, and on Friday" is another Friday than the one of the second sentence alone, and then the words stay as they were said.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 10) });
  onTestFinished(() => { vi.useRealTimers(); });
  let early: unknown[] = [];
  const id = createNote({ body: "ну подзвонити мамі завтра о десятій і зустріч з лікарем у п'ятницю о 15", source: "voice" });
  world.model = model(async () => {
    early = [listForNote(id).length, getNote(id)?.folderId, getNote(id)?.tags];
    return answer({ title: "Лікар", cleanText: "Подзвонити мамі завтра о десятій. Зустріч з лікарем у п'ятницю о 15.", newFolderName: "Здоров’я", tags: ["лікар"] });
  });
  await processNote(id);
  expect(early).toEqual([2, null, []]);
  expect(listForNote(id)).toHaveLength(2);
  expect(getNote(id)).toMatchObject({ title: "Лікар", body: "Подзвонити мамі завтра о десятій. Зустріч з лікарем у п'ятницю о 15.", tags: ["лікар"] });
  expect(getFolder(getNote(id)?.folderId ?? "")).toMatchObject({ name: "Здоров’я", icon: "heart" });
});

it("what the person removed while the model was thinking is not made again", async () => {
  const id = createNote({ body: "подзвонити мамі завтра о десятій", source: "voice" });
  world.model = model(async () => { listForNote(id).forEach((plan) => deleteReminder(plan.id)); return answer({ cleanText: "Мама" }); });
  await processNote(id);
  expect(listForNote(id)).toEqual([]);
  expect(getNote(id)?.body).not.toBe("Мама");
  expect(getNote(id)?.title).toBe("Звіт");
});

it("a name the person wrote while the model was thinking stays", async () => {
  const id = createNote({ body: "подзвонити мамі завтра о десятій", source: "voice" });
  world.model = model(async () => { updateNote(id, { title: "Моя назва" }); return answer({}); });
  await processNote(id);
  expect(getNote(id)?.title).toBe("Моя назва");
});

it("a note put into Personal gets a second look with the titles of the folders, any other place stands", async () => {
  const flat = createFolder({ name: "Нова квартира", icon: "home", color: "accent" });
  const personal = listFolders().find(({ name }) => name === "Особисте")?.id ?? "";
  createNote({ title: "План для коридору", body: "сіра фарба", source: "text", folderId: flat });
  const place = vi.fn(async () => ({ folderId: flat, tags: [] }));
  const sorted = async (first: string, look: TextModel["place"]) => {
    world.model = { ...model(async () => answer({ folderId: first })), place: look };
    const id = createNote({ body: "третій поверх ліфта немає", source: "text" });
    await processNote(id);
    return getNote(id)?.folderId;
  };
  expect(await sorted(personal, place)).toBe(flat);
  expect(place).toHaveBeenCalledWith(expect.objectContaining({ folders: expect.arrayContaining([{ id: flat, name: "Нова квартира", notes: ["План для коридору"] }]) }));
  expect(await sorted(work, place)).toBe(work);
  expect(place).toHaveBeenCalledTimes(1);
  expect(await sorted(personal, async () => ({ folderId: null, tags: [] }))).toBe(personal);
  expect(await sorted(personal, async () => { throw new Error("out of memory"); })).toBe(personal);
});

it("a note waits for the model on its way and is done again", async () => {
  world.isComing = true;
  world.model = null;
  const [a, b] = [createNote({ body: "ну подзвонити мамі завтра о десятій", source: "voice" }), createNote({ body: "купити хліб завтра", source: "voice" })];
  await processNote(a);
  await processNote(b);
  updateNote(b, { title: "Моя назва" });
  world.isComing = false;
  world.model = { ...model(async () => answer({})), structure: async ({ text }) => (text.includes("хліб") ? answer({ title: "Хліб", cleanText: "Купити завтра хліб." }) : answer({ title: "Мама", cleanText: "Подзвонити завтра о десятій мамі.", folderId: work })) };
  await sortWaiting();
  expect(getNote(a)).toMatchObject({ title: "Мама", body: "Подзвонити завтра о десятій мамі.", folderId: work, engine: "test" });
  expect(getNote(b)).toMatchObject({ title: "Моя назва", sortState: "sorted" });
  expect([listForNote(a).length, listForNote(b).length]).toEqual([1, 1]);
});

describe("one text on the screen, and the plans are read from it", () => {
  const RAW = "сегодня через 20 хвилин створи напоминание покорми кота завтра о 10 надо проверить продается ли на 17 те жовтня повторяю ще поминання";
  const CLEAN = "Сьогодні через 20 хвилин погодуй кота. Завтра о 10 треба перевірити, чи продається. На 17-те жовтня, повторюю, ще поминання.";
  const tidied = () => answer({ title: "Кіт", cleanText: CLEAN });
  const titles = (id: string) => listForNote(id).map(({ title }) => title).sort();
  it("plans of the broken words give way to plans of the clean text", async () => {
    const id = createNote({ body: RAW, source: "voice" });
    let early: string[] = [];
    world.model = model(async () => { early = titles(id); return tidied(); });
    await processNote(id);
    expect(early).toEqual(["Покорми кота", "Проверить продается ли"]);
    expect(getNote(id)?.body).toBe(CLEAN);
    expect(titles(id)).toEqual(["Перевірити, чи продається", "Погодуй кота"]);
    expect(offersOf(id)).toMatchObject([{ title: "Поминання" }]);
    const dates = offersOf(id).map(({ dueAt }) => new Date(dueAt ?? 0));
    expect(dates.map((date) => [date.getMonth(), date.getDate()])).toEqual([[9, 17]]);
    // Everything goes back together, and what was taken away on the way does not count as the person's own doing.
    expect(undoSorting(id)).toEqual({ left: 0 });
    expect([getNote(id)?.body, listForNote(id)]).toEqual([RAW, []]);
  });
  it("what the person has moved meanwhile stays, what they unticked is only asked about", async () => {
    const id = createNote({ body: RAW, source: "voice" });
    const moved = Date.now() + 5 * 86_400_000;
    world.model = model(async () => {
      for (const plan of listForNote(id)) { if (plan.title === "Покорми кота") deleteReminder(plan.id); else updateReminder(plan.id, { ...plan, dueAt: moved }); }
      return tidied();
    });
    await processNote(id);
    expect(getNote(id)?.body).toBe(CLEAN);
    expect(listForNote(id)).toMatchObject([{ title: "Проверить продается ли", dueAt: moved }]);
    expect(offersOf(id).map(({ title }) => title)).toContain("Погодуй кота");
  });
  it("a text that has lost a date is not shown", async () => {
    const id = createNote({ body: RAW, source: "voice" });
    world.model = model(async () => answer({ title: "Кіт", cleanText: "Погодуй кота." }));
    await processNote(id);
    expect(getNote(id)?.body).toContain("проверить продается ли");
    expect(titles(id)).toEqual(["Покорми кота", "Проверить продается ли"]);
  });
});

describe("actions", () => {
  const plan = { type: "add_reminder" as const, title: "Подзвонити мамі", dueAt: Date.now() + 86_400_000, allDay: false, repeat: null };
  it("are written together and taken back together", () => {
    const [a, b] = [createNote({ body: "ну подзвонити мамі", source: "voice" }), createNote({ body: "хліб", source: "text" })];
    setTags(b, ["їжа"]);
    const folderId = randomUUID();
    const batch = runActions([
      { type: "add_folder", folderId, name: "Родина", icon: "folder", color: "accent" }, { type: "rename_folder", folderId: work, name: "Офіс" },
      { type: "set_title", noteId: a, text: "Мама" }, { type: "set_clean_text", noteId: a, text: "Подзвонити мамі." }, { type: "set_folder", noteId: a, folderId }, { type: "add_tags", noteId: a, tags: ["#Мама"] }, { ...plan, noteId: a },
      { type: "add_event", noteId: a, title: "Зустріч", dueAt: plan.dueAt, allDay: false, repeat: null, minutes: 90, place: "Кафе" }, { type: "merge_tags", from: "їжа", to: "продукти" },
    ]) ?? "";
    expect(getNote(a)).toMatchObject({ title: "Мама", body: "Подзвонити мамі.", rawText: "ну подзвонити мамі", folderId, tags: ["Мама"] });
    expect(getNote(b)?.tags).toEqual(["продукти"]);
    expect(listForNote(a)).toMatchObject([{ kind: "reminder", title: "Подзвонити мамі" }, { kind: "event", minutes: 90, place: "Кафе", lead: 0 }]);
    expect([getFolder(work)?.name, unseenBatch(), getBatch(batch)?.changes.length]).toEqual(["Офіс", null, 3]);
    expect(undoBatch(batch)).toEqual({ left: 0 });
    expect(getNote(a)).toMatchObject({ title: "", body: "ну подзвонити мамі", folderId: null, tags: [] });
    expect([getNote(b)?.tags, listForNote(a), getFolder(folderId), getFolder(work)?.name]).toEqual([["їжа"], [], null, "Робота"]);
  });
  it("a note goes to Trash with its plans, and Undo of the whole batch leaves the database as it was", () => {
    const [old, tagged] = [createNote({ body: "Купити хліб", source: "text", folderId: work }), createNote({ body: "Борщ", source: "text" })];
    const once = createReminder({ kind: "reminder", title: "Хліб", noteId: old, dueAt: plan.dueAt, allDay: false, repeat: null });
    createReminder({ kind: "event", title: "Ярмарок", noteId: old, dueAt: plan.dueAt, allDay: false, repeat: "weekly", minutes: 90, place: "Поділ" });
    snoozeReminder(once, plan.dueAt + 60_000);
    const tables = () => [["notes", "id"], ["reminders", "id"], ["note_tags", "note_id, tag"], ["folders", "id"], ["notes_fts", "note_id"]].map(([table, order]) =>
      (JSON.parse(world.sql(`SELECT * FROM ${table} ORDER BY ${order}`) || "[]") as object[]).map((row) => ({ ...row, updated_at: null })));
    const [was, rings] = [tables(), listOpen()];
    const folderId = randomUUID();
    const batch = runActions([{ type: "add_folder", folderId, name: "Рецепти", icon: "folder", color: "accent" }, { type: "set_folder", noteId: tagged, folderId, isAsked: true },
      { type: "add_tags", noteId: tagged, tags: ["супи"] }, { type: "trash_note", noteId: old }]) ?? "";
    expect([getNote(old)?.deletedAt, listOpen(), getNote(tagged)?.placedBy]).toEqual([expect.any(Number), [], "person"]);
    expect(undoBatch(batch)).toEqual({ left: 0 });
    expect(tables()).toEqual(was);
    expect(listOpen().map((item) => ({ ...item, updatedAt: 0 }))).toEqual(rings.map((item) => ({ ...item, updatedAt: 0 })));
  });
  it("that make no sense are left out, the others stay", () => {
    const id = createNote({ body: "хліб", source: "text", title: "Хліб" });
    expect(runActions([
      { type: "set_folder", noteId: id, folderId: randomUUID() }, { type: "set_title", noteId: randomUUID(), text: "x" }, { type: "set_clean_text", noteId: id, text: "  " },
      { type: "add_folder", folderId: randomUUID(), name: "робота", icon: "folder", color: "accent" }, { ...plan, noteId: id, dueAt: NaN }, { ...plan, noteId: id, title: "" },
    ])).toBeNull();
    expect([getNote(id)?.title, listForNote(id), listFolders().length]).toEqual(["Хліб", [], 2]);
    runActions([{ ...plan, noteId: id }, { ...plan, noteId: id, title: "подзвонити мамі" }]);
    expect(listForNote(id)).toHaveLength(1);
  });
  it("undo leaves the note the person has worked on since", () => {
    const [a, b] = [createNote({ body: "a", source: "text" }), createNote({ body: "b", source: "text" })];
    const batch = runActions([{ type: "set_title", noteId: a, text: "A" }, { type: "set_title", noteId: b, text: "B" }]) ?? "";
    updateNote(b, { title: "Моя назва" });
    expect(undoBatch(batch)).toEqual({ left: 1 });
    expect([getNote(a)?.title, getNote(b)?.title]).toEqual(["", "Моя назва"]);
  });
  it("a plan without a date that only the model saw is offered, not made", async () => {
    world.model = model(async () => answer({ items: [{ kind: "task", title: "Записатися в спортзал", dueAt: null, allDay: false, repeat: null }] }));
    const id = createNote({ body: "Олег каже спортзал біля дому непоганий", source: "text" });
    await processNote(id);
    expect(listForNote(id)).toEqual([]);
  });
});

/** Steps from research/CODEX-REVIEW-EARLY.md. */
describe("a model only adds to what the rules made", () => {
  const at = (day: number, hour = 0, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime();
  const iso = (time: number): string => toOffsetIso(time);
  const item = (title: string, dueAt: number | null, more: Partial<StructureResponse["items"][number]> = {}): StructureResponse["items"][number] => ({ kind: "reminder", title, dueAt: dueAt === null ? null : iso(dueAt), allDay: false, repeat: null, ...more });
  const say = (body: string, createdAt?: number): string => createNote({ body, source: "voice", createdAt });
  /** The model answers, but first the person does something. */
  const meanwhile = (act: () => void, items: StructureResponse["items"] = []): void => { world.model = model(async () => { act(); return answer({ items }); }); };
  const only = (id: string) => { const [plan, ...more] = listForNote(id); if (plan === undefined || more.length > 0) throw new Error(`${more.length} more plans`); return plan; };
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: at(24, 10) }); world.isComing = false; });
  afterEach(() => { vi.useRealTimers(); });

  it("5: what the person set in an event stays, and Undo does not delete it", async () => {
    const id = say("Meeting tomorrow at 11 am");
    meanwhile(() => { const plan = only(id); updateReminder(plan.id, { ...plan, place: "Suite 5", minutes: 90, lead: 10 }); }, [item("Meeting", at(25, 11), { kind: "event" })]);
    await processNote(id);
    expect(only(id)).toMatchObject({ place: "Suite 5", minutes: 90, lead: 10 });
    undoSorting(id);
    expect(only(id)).toMatchObject({ place: "Suite 5", minutes: 90, lead: 10 });
  });
  it("5: a snoozed reminder is not deleted by Undo", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    meanwhile(() => snoozeReminder(only(id).id, at(25, 12)));
    await processNote(id);
    undoSorting(id);
    expect(only(id).snoozedUntil).toBe(at(25, 12));
  });
  it("6: a plan keeps its id, so an open editor saves into it", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    let opened = "";
    meanwhile(() => { opened = only(id).id; }, [item("Call Bob", at(25, 10))]);
    await processNote(id);
    updateReminder(opened, { ...only(id), title: "Call Bob about the car" });
    expect(only(id)).toMatchObject({ id: opened, title: "Call Bob about the car" });
  });
  it("a day gets its hour in the same plan, and one Undo takes everything back", async () => {
    const id = say("Dentist tomorrow. At 11");
    const dentist = () => listForNote(id).find(({ title }) => title === "Dentist");
    let opened = dentist();
    meanwhile(() => { opened = dentist(); }, [item("Dentist", at(25, 11), { kind: "event", minutes: 40, place: "Clinic" })]);
    await processNote(id);
    expect(opened).toMatchObject({ allDay: true });
    expect(dentist()).toMatchObject({ id: opened?.id, dueAt: at(25, 11), allDay: false, minutes: 40, place: "Clinic" });
    undoSorting(id);
    expect(listForNote(id)).toEqual([]);
    expect(getNote(id)).toMatchObject({ title: "", body: "Dentist tomorrow. At 11" });
  });
  it("12: a model does not move a plan to another day", async () => {
    const id = say("Call Alice tomorrow. Meeting on Saturday at 11:00");
    meanwhile(() => undefined, [item("Call Alice", at(26, 11)), item("Meeting", at(26, 11), { kind: "event" })]);
    await processNote(id);
    expect(listForNote(id)).toMatchObject([{ title: "Call Alice", dueAt: at(25), allDay: true }, { title: "Meeting", dueAt: at(26, 11) }]);
  });
  it("13: a reminder that became an event still rings when it was promised", async () => {
    const id = say("Call David at 10:15 am today");
    meanwhile(() => undefined, [item("Call David", at(24, 10, 15), { kind: "event" })]);
    await processNote(id);
    expect(only(id)).toMatchObject({ kind: "event", dueAt: at(24, 10, 15), lead: 0 });
  });
  it("13: an event rings at the hour that was said, on every way to a plan", async () => {
    const said = "Meeting tomorrow at 12:00";
    const event = item("Meeting", at(25, 12), { kind: "event" });
    const rings = (id: string) => expect(only(id)).toMatchObject({ kind: "event", dueAt: at(25, 12), lead: 0 });
    world.model = null;
    const byRules = say(said);
    await processNote(byRules);
    rings(byRules);
    const again = say("Meeting");
    await processNote(again);
    listForNote(again).forEach(({ id }) => deleteReminder(id));
    updateNote(again, { body: said });
    meanwhile(() => undefined, [event]);
    await processNote(again);
    rings(again);
    const asked = createNote({ body: said, source: "text" });
    addPlans(asked, (await findPlans(getNote(asked)!, said)).items);
    rings(asked);
  });
  it("13: a lead is there when it was asked for in words", async () => {
    world.model = null;
    for (const [body, lead] of [["Meeting tomorrow at 12:00, remind me 15 minutes before", 15], ["Зустріч завтра о 12:00, нагадай за пів години", 30], ["Встреча завтра в 12:00, напомни за час", 60]] as const) {
      const id = say(body);
      await processNote(id);
      expect(only(id)).toMatchObject({ kind: "event", dueAt: at(25, 12), lead });
    }
  });
  it("14: Undo while the model is thinking stays undone", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    meanwhile(() => undoSorting(id), [item("Call Bob", at(25, 10))]);
    await processNote(id);
    expect(listForNote(id)).toEqual([]);
    expect(getNote(id)).toMatchObject({ title: "", sortState: "sorted" });
  });
  it("14: Undo while the note waits for a model on its way stays undone", async () => {
    world.isComing = true;
    world.model = null;
    const id = say("Call Bob tomorrow at 10 am");
    await processNote(id);
    undoSorting(id);
    meanwhile(() => undefined, [item("Call Bob", at(25, 10))]);
    await sortWaiting();
    expect(listForNote(id)).toEqual([]);
  });
  it("15: a note thrown away while the model is thinking comes back with its plans", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    meanwhile(() => trashNote(id), [item("Call Bob", at(25, 10))]);
    await processNote(id);
    restoreNote(id);
    expect(only(id)).toMatchObject({ title: "Call Bob", dueAt: at(25, 10) });
    expect(getNote(id)?.sortState).toBe("sorted");
  });
  it("16: rules and a model that came later count from the moment the words were said", async () => {
    world.isComing = true;
    world.model = null;
    const id = say("Remind me in five minutes to check the oven", at(24, 9, 54));
    await processNote(id);
    expect(only(id).dueAt).toBe(at(24, 9, 59));
    vi.setSystemTime(at(24, 10, 2));
    meanwhile(() => undefined, [item("Check the oven", at(24, 9, 59))]);
    await sortWaiting();
    expect(only(id)).toMatchObject({ title: "Check the oven", dueAt: at(24, 9, 59) });
  });
  it("18: sorting again keeps both plans with one title", async () => {
    world.model = null;
    const id = say("Call Bob tomorrow at 10 am");
    await processNote(id);
    updateNote(id, { body: "Call Bob tomorrow at 8 am. Call Bob tomorrow at 10 am." });
    await processNote(id);
    expect(listForNote(id).map(({ dueAt }) => dueAt)).toEqual([at(25, 8), at(25, 10)]);
  });
  it("17: Find tasks in Ask goes through the same merge and the same executor", async () => {
    // Only the model on the phone is not believed when it names an hour that nobody has said. One on a server is asked about.
    meanwhile(() => undefined, [item("Meeting with Alice", at(25, 11), { kind: "event" })]);
    if (world.model !== null) world.model = { ...world.model, engine: "local/test" };
    const id = createNote({ body: "Call Alice tomorrow at 9 am", source: "text" });
    const { items } = await findPlans(getNote(id)!, "Call Alice tomorrow at 9 am");
    expect(items).toContainEqual(expect.objectContaining({ title: "Call Alice", dueAt: at(25, 9) }));
    expect(items.map(({ dueAt }) => dueAt)).not.toContain(at(25, 11));
    const batch = addPlans(id, [...items.filter(({ dueAt }) => dueAt !== null), { kind: "event", title: "Meeting", dueAt: at(25, 15), allDay: false, repeat: null, minutes: 45, place: "Cafe" }]);
    expect(listForNote(id)).toMatchObject([{ title: "Call Alice" }, { kind: "event", minutes: 45, place: "Cafe" }]);
    snoozeReminder(listForNote(id)[0]!.id, at(25, 12));
    // The meeting nobody touched goes, the snoozed call stays and is counted.
    expect(undoBatch(batch.batchId ?? "")).toEqual({ left: 1 });
    expect(only(id).title).toBe("Call Alice");
    expect(addPlans(id, items.filter(({ dueAt }) => dueAt !== null))).toEqual({ batchId: null, added: 0 });
  });
});

/** Steps from research/RECHECK-25.md (numbers) and research/RECHECK-REGRESSIONS.md (R and a number). */
describe("the text the person wrote is never lost", () => {
  it("3: Undo of a translation leaves a text that was changed after it", () => {
    const id = createNote({ body: "Привіт", source: "text" });
    replaceText(id, "Привіт", "Hello", "done");
    expect(getNote(id)?.body).toBe("Hello");
    world.undo?.();
    expect(getNote(id)?.body).toBe("Привіт");
    replaceText(id, "Привіт", "Hello", "done");
    updateNote(id, { body: "Hello. One more line" });
    world.undo?.();
    expect(getNote(id)?.body).toBe("Hello. One more line");
    replaceText(id, "Hello", "Bonjour", "done");
    expect(getNote(id)?.body).toBe("Hello. One more line");
  });
  it("a sorted recording is not rewritten when something was typed into it", async () => {
    world.model = model(async () => answer({ cleanText: "Хліб." }));
    const id = createNote({ body: "Мій абзац\n\nну купити хліб завтра", rawText: "ну купити хліб завтра", source: "voice" });
    await processNote(id);
    expect(getNote(id)?.body).toBe("Мій абзац\n\nну купити хліб завтра");
  });
});

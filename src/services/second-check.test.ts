import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StructureResponse } from "@/kapka-ai";
import { toOffsetIso } from "@/lib/dates";
import { addPlans, answer, bringNoteBack, createNote, deleteReminder, findPlans, getNote, kvGet, listForNote, markDone, model, offersOf, processNote, resetStuckSorting, runActions, sortWaiting, trashNote, undoSorting, updateNote, updateReminder, world } from "./pipeline-testbed";

describe("the second check", () => {
  const at = (day: number, hour = 0, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime();
  const item = (title: string, dueAt: number | null, more: Partial<StructureResponse["items"][number]> = {}): StructureResponse["items"][number] => ({ kind: "reminder", title, dueAt: dueAt === null ? null : toOffsetIso(dueAt), allDay: false, repeat: null, ...more });
  const day = (title: string, date: number) => item(title, at(date), { kind: "task", allDay: true });
  const say = (body: string, more: object = {}): string => createNote({ body, source: "voice", ...more });
  const thinks = (items: StructureResponse["items"], act: () => void = () => undefined): void => { world.model = model(async () => { act(); return answer({ title: "Назва", tags: ["мітка"], items }); }); };
  const plans = (id: string) => listForNote(id).map(({ title, dueAt }) => [title, dueAt]);
  const sorted = async (body: string, more: object = {}): Promise<string> => { const id = say(body, more); await processNote(id); return id; };
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: at(24, 10) }); world.isComing = false; world.model = null; });
  afterEach(() => { vi.useRealTimers(); });

  it("R1: every plan of one moment is made: by a model, by ticking an offer, from Ask", async () => {
    thinks([day("Купити квитки на потяг", 25), day("Полити квіти", 25)]);
    if (world.model !== null) world.model = { ...world.model, engine: "local/test" };
    const flowers = await sorted("Завтра купити квитки на потяг. Ще б полити квіти");
    expect(plans(flowers).map(([title]) => title)).toEqual(["Купити квитки на потяг"]);
    // The rules took "it would be good to water" for no promise, so only the person makes it a plan.
    expect(offersOf(flowers).map(({ title }) => title)).toEqual(["Полити квіти"]);
    expect(addPlans(flowers, offersOf(flowers)).added).toBe(1);
    const photo = createNote({ body: "", source: "image" });
    for (const title of ["Купити фарбу", "Викликати майстра"]) runActions([{ type: "add_reminder", noteId: photo, title, dueAt: at(25), allDay: true, repeat: null }]);
    expect(plans(photo)).toHaveLength(2);
    const ask = say("Call Bob tomorrow at 10 am. Pay the landlord tomorrow at 10 am");
    const { items } = await findPlans({ ...getNote(ask)! }, "Call Bob tomorrow at 10 am. Pay the landlord tomorrow at 10 am");
    expect(addPlans(ask, items.filter(({ dueAt }) => dueAt === at(25, 10))).added).toBe(2);
  });
  it("18: one title at another moment is another plan, also beside a finished one", async () => {
    const id = await sorted("Call Bob tomorrow at 10 am");
    markDone(listForNote(id)[0]!, at(24, 11));
    updateNote(id, { body: "Call Bob tomorrow at 10 am. Call Bob on Monday at 9 am." });
    await processNote(id);
    expect(listForNote(id).filter(({ doneAt }) => doneAt === null).map(({ title, dueAt }) => [title, dueAt])).toEqual([["Call Bob", at(28, 9)]]);
    expect(addPlans(id, [{ kind: "reminder", title: "Call Bob", dueAt: at(25, 8), allDay: false, repeat: null }]).added).toBe(1);
  });
  it("R14: a renamed and moved plan does not come back, also after a model gave it the hour", async () => {
    thinks([item("Dentist", at(25, 11))]);
    const id = await sorted("Dentist tomorrow. At 11");
    const plan = listForNote(id).find(({ title }) => title === "Dentist")!;
    const count = listForNote(id).length;
    updateReminder(plan.id, { ...plan, title: "Стоматолог", dueAt: at(26, 15) });
    world.model = null;
    await processNote(id);
    expect(listForNote(id)).toHaveLength(count);
  });
  it("12: a plan without an hour does not get the hour of its neighbour", async () => {
    thinks([item("Buy a gift", at(26, 11)), item("Meeting", at(26, 11), { kind: "event" })]);
    expect(plans(await sorted("Buy a gift. Meeting on Saturday at 11:00"))).toContainEqual(["Buy a gift", null]);
    expect(plans(await sorted("Buy a gift. Meeting on Saturday at 11:00"))).toContainEqual(["Meeting", at(26, 11)]);
  });
  it("R11: a plan in two hours becomes an event at any second of the clock", async () => {
    vi.setSystemTime(at(24, 10) + 17_483);
    thinks([item("Приїде сантехнік", at(24, 12) + 17_000, { kind: "event" })]);
    const id = await sorted("через дві години приїде сантехнік");
    expect(listForNote(id)).toMatchObject([{ kind: "event", dueAt: at(24, 12) + 17_000 }]);
  });
  it("16: tomorrow counts from the recording, whenever it is sorted, and from the edit for what was added", async () => {
    const id = await sorted("Завтра купити фарбу", { createdAt: at(21, 9), audioMs: 5000 });
    expect(plans(id)).toEqual([["Купити фарбу", at(22)]]);
    vi.setSystemTime(at(26, 9));
    await processNote(id);
    expect(plans(id)).toEqual([["Купити фарбу", at(22)]]);
    updateNote(id, { body: "Завтра купити фарбу. Завтра забрати посилку." });
    vi.setSystemTime(at(28, 9));
    await processNote(id);
    expect(plans(id)).toEqual([["Купити фарбу", at(22)], ["Забрати посилку", at(27)]]);
    expect((await findPlans(getNote(id)!, getNote(id)!.body)).items.map(({ dueAt }) => dueAt)).toEqual([at(22), at(27)]);
  });
  it("16: the words of a recording that was read days later count from the recording", async () => {
    const id = await sorted("Завтра забрати пальто", { createdAt: at(21, 9), audioMs: 5000, rawText: "" });
    updateNote(id, { body: "Завтра забрати пальто\n\nзавтра купити фарбу", rawText: "завтра купити фарбу" });
    await processNote(id, null, true);
    expect(plans(id)).toEqual([["Забрати пальто", at(22)], ["Купити фарбу", at(22)]]);
  });
  it("14: Undo after an edit takes back what nobody touched, stops the model and says what stayed", async () => {
    const id = say("Call Bob tomorrow at 10 am. Pay the landlord tomorrow at 12:00");
    let told = 0;
    thinks([], () => {
      const [bob] = listForNote(id);
      updateReminder(bob!.id, { ...bob!, title: "Call Robert" });
      told = undoSorting(id).left;
    });
    await processNote(id);
    expect(told).toBe(1);
    expect(plans(id)).toEqual([["Call Robert", at(25, 10)]]);
    expect(getNote(id)).toMatchObject({ title: "", tags: [], folderId: null });
  });
  it("14: a text or a name changed by hand stays, the rest of the note goes back", async () => {
    thinks([]);
    const id = await sorted("подзвонити мамі завтра о десятій");
    updateNote(id, { title: "Моя назва" });
    expect(undoSorting(id)).toEqual({ left: 1 });
    expect(getNote(id)).toMatchObject({ title: "Моя назва", tags: [] });
    expect(plans(id)).toEqual([]);
  });
  it("14: a plan that was thrown away is not counted as left", async () => {
    const id = await sorted("Call Bob tomorrow at 10 am");
    deleteReminder(listForNote(id)[0]!.id);
    expect(undoSorting(id)).toEqual({ left: 0 });
  });
  it("15: a note thrown away before its first sorting is sorted when it comes back", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    const going = processNote(id);
    trashNote(id);
    await going;
    expect([getNote(id)?.sortState, plans(id)]).toEqual(["raw", []]);
    bringNoteBack(id);
    await vi.waitFor(() => expect(getNote(id)?.sortState).toBe("sorted"));
    expect(plans(id)).toEqual([["Call Bob", at(25, 10)]]);
  });
  it("15: thrown away while the model was thinking, it gets the model when it comes back", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    thinks([], () => trashNote(id));
    await processNote(id);
    expect(getNote(id)?.tags).toEqual([]);
    thinks([]);
    bringNoteBack(id);
    await vi.waitFor(() => expect(getNote(id)?.tags).toEqual(["мітка"]));
    expect(plans(id)).toHaveLength(1);
  });
  it("R8: a sentence deleted while the model was thinking is offered, not made", async () => {
    for (const body of ["Завтра о десятій подзвонити мамі. Олегу торт у суботу", "Олегу торт у суботу"]) {
      const id = say(body, { title: "Своя назва" });
      thinks([day("Торт Олегу", 26)], () => updateNote(id, { body: "Подзвонити мамі" }));
      await processNote(id);
      expect(plans(id).map(([title]) => title)).not.toContain("Торт Олегу");
    }
  });
  it("R12: a sorting that the app did not finish goes on at the next start, and so does the rest of the queue", async () => {
    const [a, b, c] = [say("Call Bob tomorrow at 10 am"), say("Call Alice tomorrow at 10 am"), say("Call Carol tomorrow at 10 am")];
    // The app is closed: the answer never comes.
    world.model = model(() => new Promise<StructureResponse>(() => undefined));
    void processNote(a);
    void processNote(b);
    await vi.waitFor(() => expect([a, b].map((id) => plans(id).length)).toEqual([1, 1]));
    world.isComing = true;
    world.model = null;
    await processNote(c);
    resetStuckSorting();
    thinks([]);
    await sortWaiting();
    expect([a, b, c].map((id) => [getNote(id)?.tags, plans(id).length])).toEqual([[["мітка"], 1], [["мітка"], 1], [["мітка"], 1]]);
    expect(kvGet("waitingForModel")).toBeNull();
  });
  it("R12: a model that closes the app every time is left alone after three tries, and the plans stay", async () => {
    const id = say("Call Bob tomorrow at 10 am");
    let asked = 0;
    world.model = model(() => { asked += 1; return new Promise<StructureResponse>(() => undefined); });
    void processNote(id);
    for (let start = 1; start <= 5; start += 1) {
      await vi.waitFor(() => expect(asked).toBe(Math.min(start, 3)));
      resetStuckSorting();
      void sortWaiting();
    }
    await vi.waitFor(() => expect(kvGet("waitingForModel")).toBeNull());
    expect([asked, getNote(id)?.sortState, plans(id).length]).toEqual([3, "sorted", 1]);
  });
  it("R15: the heading of a list is not a task", async () => {
    expect(plans(await sorted("Купити:\n- [ ] Молоко\n- [ ] Хліб"))).toEqual([]);
    const id = await sorted("Купити молоко і хліб завтра");
    updateNote(id, { body: "Купити завтра:\n- [ ] Молоко\n- [ ] Хліб" });
    await processNote(id);
    expect(plans(id)).toHaveLength(1);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StructureResponse, TextModel } from "@/kapka-ai";
import { toOffsetIso } from "@/lib/dates";
import { MIGRATIONS, answer, bringOfferBack, closeOffers, createFolder, createNote, createReminder, deleteReminder, dropOffer, findPlans, freshOffers, getNote, getReminder, kvGet, kvSet, leaveOrder, listFolders, listForNote, makeMissing, markDone, model, moveToTomorrow, offersOf, openOffers, orderOf, planAction, processAdded, processNote, redoOrders, rollEvents, runActions, setTags, sortWaiting, trashNote, undoBatch, undoOrders, undoSorting, updateNote, updateReminder, work, world } from "./pipeline-testbed";

describe("repeating plans", () => {
  const at = (month: number, day: number, hour = 9, year = 2027) => new Date(year, month, day, hour).getTime();
  const make = (patch: object = {}) => createReminder({ title: "Rent", kind: "task", dueAt: at(0, 31), allDay: false, repeat: "monthly", ...patch });
  const get = (id: string) => { const plan = getReminder(id); if (plan === null) throw new Error("gone"); return plan; };
  it("21: a monthly plan on the 31st goes back to the 31st after February", () => {
    const id = make();
    markDone(get(id), at(0, 31));
    expect(get(id).dueAt).toBe(at(1, 28));
    markDone(get(id), at(1, 28));
    expect(get(id).dueAt).toBe(at(2, 31));
    markDone(get(id), at(2, 31));
    expect(get(id).dueAt).toBe(at(3, 30));
  });
  it("21: so does an event that moves on by itself, and a yearly one from 29 February", () => {
    const id = make({ kind: "event" });
    rollEvents(at(1, 1));
    rollEvents(at(2, 1));
    expect(get(id).dueAt).toBe(at(2, 31));
    const year = make({ dueAt: at(1, 29, 9, 2028), repeat: "yearly" });
    for (let count = 0; count < 4; count += 1) markDone(get(year), get(year).dueAt ?? 0);
    expect(get(year).dueAt).toBe(at(1, 29, 9, 2032));
  });
  it("21: a new day chosen by hand counts, another title does not", () => {
    const id = make();
    markDone(get(id), at(0, 31));
    updateReminder(id, { ...get(id), title: "Rent and water" });
    markDone(get(id), at(1, 28));
    expect(get(id).dueAt).toBe(at(2, 31));
    updateReminder(id, { ...get(id), dueAt: at(3, 30) });
    markDone(get(id), at(3, 30));
    expect(get(id).dueAt).toBe(at(4, 30));
  });
  it("R2: a plan for a whole day stays on its day until the day is over", () => {
    const event = make({ kind: "event", allDay: true, repeat: "yearly", dueAt: at(0, 31, 0) });
    rollEvents(at(0, 31, 12));
    expect(get(event).dueAt).toBe(at(0, 31, 0));
    rollEvents(at(1, 1, 1));
    expect(get(event).dueAt).toBe(at(0, 31, 0, 2028));
    const pills = make({ allDay: true, repeat: "daily", dueAt: at(0, 30, 0) });
    markDone(get(pills), at(0, 31, 12));
    expect(get(pills).dueAt).toBe(at(0, 31, 0));
    markDone(get(pills), at(0, 31, 13));
    expect(get(pills).dueAt).toBe(at(1, 1, 0));
  });
  it("22: Tomorrow for a repeating plan without a time keeps the hour from the settings", () => {
    const id = make({ allDay: true, repeat: "daily", dueAt: at(0, 31, 0) });
    moveToTomorrow(get(id), at(0, 31, 12));
    expect(get(id).snoozedUntil).toBe(at(1, 1, 9));
  });
});

it("tags named after a day are cleaned once in notes that a model has sorted, and nowhere else", () => {
  const [byModel, byHand] = [createNote({ body: "а", source: "voice" }), createNote({ body: "б", source: "text" })];
  updateNote(byModel, { engine: "local/gemma4-e2b" });
  updateNote(byHand, { engine: "heuristic" });
  setTags(byModel, ["завтра", "покупки"]);
  setTags(byHand, ["завтра"]);
  world.sql(MIGRATIONS.at(-2) ?? "");
  expect([getNote(byModel)?.tags, getNote(byHand)?.tags]).toEqual([["покупки"], ["завтра"]]);
});

describe("one place in the text that names an hour makes one plan", () => {
  const TEXT = "завтра в школу принести гроші а в суботу в сім вечеря з Олею і через годину двадцять забрати посилку";
  const on = (day: number, hour: number) => toOffsetIso(new Date(2026, 11, day, hour));
  const dinner = (title: string, dueAt: string, more: object = {}) => ({ kind: "event" as const, title, dueAt, allDay: false, repeat: null, ...more });
  beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 24, 10), toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });
  const planned = (id: string) => listForNote(id).map(({ title, dueAt }) => [title, dueAt === null ? null : toOffsetIso(new Date(dueAt)).slice(5, 16)]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const RIGHT = [["Забрати посилку", "12-24T11:20"], ["В школу принести гроші", "12-25T00:00"], ["Вечеря з Олею", "12-26T19:00"]];

  it.each([
    ["the morning, another title", dinner("Вечеря з Олею в суботу", on(26, 7))], ["the evening, another title", dinner("Вечеря з Олею в суботу", on(26, 19))],
    ["the morning, a title of its own", dinner("Побачення", on(26, 7))], ["another day", dinner("Вечеря в суботу з Олею", on(25, 7))], ["only the day", dinner("Суботня вечеря з Олею", on(26, 0), { allDay: true })],
  ])("%s: sorting, sorting again and Find tasks", async (_, item) => {
    world.model = model(async () => answer({ items: [item] }));
    // A model on a server gives the name, and the hour is the one that was said all the same.
    const led = createNote({ body: TEXT, source: "text" });
    await processNote(led);
    // A day that nobody has said is a question.
    expect([...planned(led).map(([, due]) => due), ...offersOf(led).map(({ dueAt }) => (dueAt === new Date(2026, 11, 25, 7).getTime() ? "12-26T19:00" : ""))]).toEqual(RIGHT.map(([, due]) => due));
    world.model = { ...world.model, engine: "local/test" };
    const id = createNote({ body: TEXT, source: "text" });
    await processNote(id);
    expect(planned(id)).toEqual(RIGHT);
    await processNote(id);
    expect(planned(id)).toEqual(RIGHT);
    const note = getNote(id);
    if (note === null) throw new Error("no note");
    const { items } = await findPlans(note, TEXT);
    expect(items.filter(({ dueAt }) => dueAt === new Date(2026, 11, 26, 7).getTime())).toEqual([]);
    expect(items.filter(({ title }) => /вечеря/i.test(title))).toHaveLength(1);
  });
});

describe("one place in the text is one plan, also after the note was changed", () => {
  const at = (day: number, hour = 0, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime();
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: at(24, 10) }); world.isComing = false; world.model = null; });
  afterEach(() => { vi.useRealTimers(); });
  const say = async (body: string): Promise<string> => { const id = createNote({ body, source: "voice" }); await processNote(id); return id; };
  const again = async (id: string, body: string): Promise<void> => { updateNote(id, { body }); await processNote(id); };
  const plans = (id: string) => listForNote(id).map(({ title, dueAt, repeat }) => [title, dueAt, repeat]);

  it("12: a neighbour gives neither its hour nor its day", async () => {
    const phone = (structure: Parameters<typeof model>[0]) => ({ ...model(structure), engine: "local/test" });
    const wrong = { title: "Call Alice", dueAt: at(26, 11) };
    world.model = phone(async () => answer({ items: [{ ...wrong, dueAt: toOffsetIso(wrong.dueAt), kind: "reminder", allDay: false, repeat: null }] }));
    expect(plans(await say("Call Alice on Saturday. Meeting on Sunday at 11:00"))).toEqual([["Call Alice", at(26), null], ["Meeting", at(27, 11), null]]);
    world.model = phone(async () => answer({ items: [{ title: "Buy a gift", dueAt: toOffsetIso(at(26)), kind: "task", allDay: true, repeat: null }] }));
    expect(plans(await say("Buy a gift. Meeting on Saturday at 11:00"))).toEqual([["Meeting", at(26, 11), null], ["Buy a gift", null, null]]);
  });
  it("18: today's plan and the daily one do not hide each other", async () => {
    const id = await say("Сьогодні о 20 випити таблетки. Щодня о 20 випити таблетки");
    expect(plans(id)).toHaveLength(2);
    await processNote(id);
    expect(plans(id)).toHaveLength(2);
    const other = await say("Щотижня о 20 випити таблетки");
    await again(other, "Щодня о 20 випити таблетки");
    expect(plans(other)).toEqual([["Випити таблетки", at(24, 20), "daily"]]);
  });
  it("an hour put into the text moves its plan, one Undo takes it back", async () => {
    const id = await say("Завтра подзвонити мамі");
    await again(id, "Завтра о 10 подзвонити мамі");
    expect(plans(id)).toEqual([["Подзвонити мамі", at(25, 10), null]]);
    await again(id, "Завтра о 12 подзвонити мамі");
    expect(plans(id)).toEqual([["Подзвонити мамі", at(25, 12), null]]);
    undoSorting(id);
    expect(plans(id)).toEqual([["Подзвонити мамі", at(25, 10), null]]);
  });
  it("a plan the person has moved by hand is only offered another date", async () => {
    const id = await say("Завтра подзвонити мамі");
    const [plan] = listForNote(id);
    updateReminder(plan!.id, { ...plan!, dueAt: at(26) });
    await again(id, "Завтра о 10 подзвонити мамі");
    expect(plans(id)).toEqual([["Подзвонити мамі", at(26), null]]);
    const [offer] = offersOf(id);
    runActions([planAction(id, offer!)]);
    expect(plans(id)).toEqual([["Подзвонити мамі", at(25, 10), null]]);
    expect(offersOf(id)).toEqual([]);
  });
  it("another case and another language are the same plan, another matter at the same hour is not", async () => {
    const id = await say("Подзвонити мамі завтра о 10");
    await again(id, "Подзвонити маму завтра о 10");
    expect(plans(id)).toHaveLength(1);
    vi.setSystemTime(at(25, 9));
    await again(id, "Call mom tomorrow at 10 am");
    expect(plans(id)).toEqual([["Подзвонити мамі", at(25, 10), null]]);
    expect(offersOf(id)).toEqual([]);
    const other = await say("Подзвонити мамі завтра о 10");
    await again(other, "Купити торт завтра о 10");
    expect(plans(other).map(([title]) => title)).toEqual(["Подзвонити мамі", "Купити торт"]);
  });
  it("a plan that was thrown away comes back only as a question", async () => {
    const id = await say("Завтра о 10 подзвонити мамі");
    deleteReminder(listForNote(id)[0]!.id);
    await processNote(id);
    expect(plans(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ title: "Подзвонити мамі" }]);
  });
});

describe("a doubtful plan is offered", () => {
  const at = (day: number, hour = 0): number => new Date(2026, 11, day, hour).getTime();
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: at(24, 10) }); world.isComing = false; world.model = null; });
  afterEach(() => { vi.useRealTimers(); });
  const TEXT = "завтра о сьомій повечеряти з мамою";

  it("it is no plan until the tick, Home asks about it, and a moved plan is not offered again", async () => {
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    expect(listForNote(id)).toEqual([]);
    expect(openOffers(Date.now())).toMatchObject([{ id, offers: [{ title: "Повечеряти з мамою", dueAt: at(25, 19) }] }]);
    expect(openOffers(at(27))).toEqual([]);
    runActions([planAction(id, offersOf(id)[0]!)]);
    expect(openOffers(Date.now())).toEqual([]);
    const [plan] = listForNote(id);
    updateReminder(plan!.id, { ...plan!, dueAt: at(25, 20) });
    expect(offersOf(id)).toEqual([]);
  });
  it("left without a tick it stays in the note until its day is over, and Home is silent", async () => {
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    closeOffers(id);
    closeOffers(id);
    expect(openOffers(Date.now())).toEqual([]);
    expect(freshOffers(id, Date.now())).toMatchObject([{ title: "Повечеряти з мамою" }]);
    expect(freshOffers(id, at(27))).toEqual([]);
    runActions([planAction(id, freshOffers(id, Date.now())[0]!)]);
    closeOffers(id);
    expect(freshOffers(id, Date.now())).toEqual([]);
    expect(kvGet("offers") ?? "").not.toContain(id);
  });
  it("a swiped offer does not come back with words that are added later, and one that was seen is not asked on Home again", async () => {
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    const add = async (words: string) => { updateNote(id, { body: `${getNote(id)!.body}. ${words}` }); await processAdded(id); };
    closeOffers(id);
    await add("Купити корм післязавтра");
    expect([offersOf(id).length, openOffers(Date.now())]).toEqual([1, []]);
    const [offer] = offersOf(id);
    dropOffer(id, offer!);
    closeOffers(id);
    await add("Помити вікна в суботу");
    expect(offersOf(id)).toEqual([]);
    expect(listForNote(id).map(({ title }) => title)).toEqual(["Купити корм", "Помити вікна"]);
    bringOfferBack(id, offer!);
    await add("Полити квіти в неділю");
    expect(offersOf(id)).toHaveLength(1);
    dropOffer(id, offersOf(id)[0]!);
    await processNote(id);
    expect(offersOf(id)).toHaveLength(1);
  });
  it("words said into a note that is there become plans, also while it is being sorted", async () => {
    const id = createNote({ body: "Подзвонити мамі завтра о 10", source: "voice" });
    await processNote(id);
    updateNote(id, { body: "Подзвонити мамі завтра о 10. Купити корм післязавтра" });
    await processAdded(id);
    expect(listForNote(id).map(({ title }) => title)).toEqual(["Подзвонити мамі", "Купити корм"]);
    let isAdded = false;
    world.model = model(async () => {
      if (!isAdded) { isAdded = true; updateNote(id, { body: `${getNote(id)!.body}. Помити вікна в суботу` }); await processAdded(id); }
      return answer({ items: [] });
    });
    await processNote(id);
    expect(listForNote(id).map(({ title }) => title)).toContain("Помити вікна");
  });
  it("what was seen and left is not asked again by a model that comes later, but by the person's own Sort again", async () => {
    world.isComing = true;
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    closeOffers(id);
    world.isComing = false;
    world.model = model(async () => answer({ cleanText: TEXT }));
    await sortWaiting();
    expect(openOffers(Date.now())).toEqual([]);
    await processNote(id);
    expect(offersOf(id)).toHaveLength(1);
  });
  it("an offer opened for a correction and closed is an offer again, a corrected one stays", async () => {
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    const [offer] = offersOf(id);
    undoBatch(runActions([planAction(id, offer!)])!);
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toHaveLength(1);
    const batch = runActions([planAction(id, offer!)]);
    const [plan] = listForNote(id);
    updateReminder(plan!.id, { ...plan!, dueAt: at(25, 18) });
    undoBatch(batch!);
    expect(listForNote(id)).toMatchObject([{ dueAt: at(25, 18) }]);
    expect(offersOf(id)).toEqual([]);
  });
  it("a note in the bin asks nothing", async () => {
    const id = createNote({ body: TEXT, source: "voice" });
    await processNote(id);
    trashNote(id);
    expect(openOffers(Date.now())).toEqual([]);
  });
});

it("words that were recognised while the note was being sorted become plans too", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 10) });
  let isHeard = false;
  const id = createNote({ body: "Завтра купити торт", source: "voice" });
  world.model = model(async () => {
    if (!isHeard) {
      isHeard = true;
      updateNote(id, { body: "Завтра купити торт\n\nЗавтра о 12 подзвонити мамі", rawText: "Завтра о 12 подзвонити мамі" });
      await processNote(id, null, true);
    }
    return answer({});
  });
  await processNote(id);
  expect(listForNote(id).map(({ title }) => title)).toEqual(["Купити торт", "Подзвонити мамі"]);
  expect(getNote(id)?.sortState).toBe("sorted");
  vi.useRealTimers();
});

describe("the way through the internet while the model is coming", () => {
  const bridge = (structure: () => Promise<StructureResponse>): TextModel => ({ ...model(structure), engine: "bridge" });
  beforeEach(() => { world.isComing = true; });
  afterEach(() => { world.isComing = false; });
  it("a failure is silent: the reminder is there and the note waits for the model, however often it fails", async () => {
    world.model = bridge(async () => { throw new Error("busy"); });
    const id = createNote({ body: "подзвонити мамі завтра о десятій", source: "voice" });
    await processNote(id);
    for (let start = 0; start < 5; start += 1) await sortWaiting();
    expect(getNote(id)).toMatchObject({ engine: "heuristic", sortState: "sorted" });
    expect(listForNote(id)).toHaveLength(1);
    expect(kvGet("outageTold")).not.toBe("1");
    world.model = model(async () => answer({ title: "Мама", folderId: work }));
    await sortWaiting();
    expect(getNote(id)).toMatchObject({ engine: "test", title: "Мама", folderId: work });
    expect(kvGet("waitingForModel")).toBeNull();
  });
  it("what it sorted is not sorted again by the model on the phone", async () => {
    world.model = bridge(async () => answer({ title: "Мама" }));
    const id = createNote({ body: "подзвонити мамі завтра о десятій", source: "voice" });
    await processNote(id);
    expect(kvGet("waitingForModel")).toBeNull();
    world.model = model(async () => answer({ title: "Інше" }));
    await sortWaiting();
    expect(getNote(id)).toMatchObject({ engine: "bridge", title: "Мама" });
  });
  it("with AI turned off nothing waits", async () => {
    world.model = null;
    kvSet("settings", JSON.stringify({ aiSource: "rules", aiBefore: "model" }));
    await processNote(createNote({ body: "подзвонити мамі завтра о десятій", source: "voice" }));
    expect(kvGet("waitingForModel")).toBeNull();
  });
});

describe("orders said together with the note (SPEC 24.18 a)", () => {
  const say = (text: string): string => createNote({ body: text, rawText: text, source: "voice" });
  const names = (): string[] => listFolders().map(({ name }) => name);
  beforeEach(() => { world.model = null; });

  it("puts the note where the person says, whatever a model thinks, and records whose choice it was", async () => {
    const other = createFolder({ name: "Ідеї", icon: "bulb", color: "accent" });
    world.model = model(async () => answer({ cleanText: "Плитку беремо сіру.", folderId: other, tags: ["ремонт"] }));
    const id = say("Плитку беремо сіру поклади це в роботу тег вітальня");
    await processNote(id);
    expect(getNote(id)).toMatchObject({ body: "Плитку беремо сіру.", rawText: "Плитку беремо сіру поклади це в роботу тег вітальня", folderId: work, placedBy: "person" });
    expect(getNote(id)?.tags.sort()).toEqual(["вітальня", "ремонт"]);
  });
  it("makes a folder without a model, and Undo gives the words back and takes the empty folder away", async () => {
    const id = say("створи папку подорожі завтра о дев'ятій забрати квитки");
    await processNote(id);
    const folder = listFolders().find(({ name }) => name === "Подорожі");
    expect(getNote(id)?.folderId).toBe(folder?.id);
    expect(getNote(id)?.body).not.toMatch(/папку/);
    expect(listForNote(id)).toHaveLength(1);
    undoOrders(id);
    expect(getNote(id)).toMatchObject({ folderId: null, body: expect.stringMatching(/^Створи папку подорожі\. Завтра/) });
    expect(names()).not.toContain("Подорожі");
    expect(listForNote(id)).toHaveLength(1);
    redoOrders(id);
    expect(getNote(id)?.body).not.toMatch(/папку/);
    expect(getNote(id)?.folderId).toBe(listFolders().find(({ name }) => name === "Подорожі")?.id);
  });
  it("Undo while the model is thinking: it does not put the note into a folder instead", async () => {
    const id = say("Плитку беремо сіру поклади це в роботу");
    world.model = model(async () => { undoOrders(id); return answer({ folderId: work, newFolderName: "Ремонт" }); });
    await processNote(id);
    expect(getNote(id)).toMatchObject({ folderId: null, body: "Плитку беремо сіру. Поклади це в роботу" });
    expect(names()).not.toContain("Ремонт");
  });
  it("a folder that is not here is asked about, and made when the person says so", async () => {
    world.model = model(async () => answer({ title: "Поклади в папку Подорожі квитки до Лісабона", cleanText: "Поклади в папку Подорожі квитки до Лісабона.", newFolderName: "Подорожі" }));
    const id = say("поклади в папку Подорожі квитки до Лісабона");
    await processNote(id);
    expect(orderOf(id)?.missing).toBe("Подорожі");
    expect(getNote(id)?.folderId).toBeNull();
    expect(names()).not.toContain("Подорожі");
    makeMissing(id);
    expect(getNote(id)).toMatchObject({ title: "Квитки до Лісабона", body: "Квитки до Лісабона.", folderId: listFolders().find(({ name }) => name === "Подорожі")?.id });
  });
  it("the plans lose the words of the order together with the text when the folder is made", async () => {
    const id = say("Поклади в папку дача купити розсаду помідорів у суботу");
    await processNote(id);
    const [plan] = listForNote(id);
    expect(plan?.title).toMatch(/папку/);
    makeMissing(id);
    expect(getNote(id)).toMatchObject({ title: "Купити розсаду помідорів", body: "Купити розсаду помідорів у суботу." });
    expect(listForNote(id)).toEqual([expect.objectContaining({ id: plan?.id, title: "Купити розсаду помідорів", dueAt: plan?.dueAt })]);
  });
  it("a model that comes days later still knows what was asked, and then it is forgotten", async () => {
    world.isComing = true;
    const id = say("Плитку беремо сіру поклади це в роботу");
    await processNote(id);
    leaveOrder(id);
    expect(orderOf(id)?.isSeen).toBe(true);
    world.model = model(async () => answer({ cleanText: "Плитку беремо сіру!", folderId: null }));
    await sortWaiting();
    world.isComing = false;
    expect(getNote(id)).toMatchObject({ body: "Плитку беремо сіру!", folderId: work });
    expect(orderOf(id)).toBeNull();
  });
  it("a written note is never read for orders", async () => {
    const id = createNote({ body: "Плитку беремо сіру поклади це в роботу", source: "text" });
    await processNote(id);
    expect(getNote(id)).toMatchObject({ body: "Плитку беремо сіру поклади це в роботу", folderId: null });
  });
});

describe("an hour that was not heard for sure", () => {
  const at = (day: number, hour = 0, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime();
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: at(24, 10) }); world.isComing = false; world.model = null; });
  afterEach(() => { vi.useRealTimers(); });
  const TEXT = "Завтра о 1:30 (?) зустріч з братом біля старого вокзалу.";
  const ASKED = [{ title: "Зустріч з братом біля старого вокзалу", dueAt: at(25, 13, 30) }];
  const say = async (body = TEXT): Promise<string> => { const id = createNote({ body, source: "voice" }); await processNote(id); return id; };
  const again = async (id: string, body: string): Promise<void> => { vi.setSystemTime(Date.now() + 60_000); updateNote(id, { body }); await processNote(id); };
  const names = (id: string): string => [getNote(id)?.title ?? "", ...listFolders().map(({ name }) => name), ...world.sql("SELECT tag FROM note_tags").match(/(?<="tag":")[^"]*/g) ?? []].join("|");

  it("the plan waits for the person, and a confirmed one is not asked about again", async () => {
    const id = await say();
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject(ASKED);
    expect(getNote(id)).toMatchObject({ body: TEXT, title: ASKED[0]!.title });
    runActions([planAction(id, offersOf(id)[0]!)]);
    await processNote(id);
    await again(id, `${TEXT} Купити хліб.`);
    await again(id, `${TEXT.replace("старого", "нового")} Купити хліб.`);
    expect(offersOf(id)).toEqual([]);
    expect(listForNote(id).filter(({ title }) => title.startsWith("Зустріч"))).toMatchObject(ASKED);
  });
  it.each([
    ["the mark is taken out", TEXT.replace(" (?)", ""), at(25, 13, 30)],
    ["another hour is written, the mark is left", TEXT.replace("1:30", "2:30"), at(25, 14, 30)],
    ["another hour is written without the mark", TEXT.replace("1:30 (?)", "14:30"), at(25, 14, 30)],
  ])("the person has answered in the text: %s", async (_, body, dueAt) => {
    const id = await say();
    await again(id, body);
    expect(listForNote(id)).toMatchObject([{ title: ASKED[0]!.title, dueAt }]);
    expect(offersOf(id)).toEqual([]);
    expect(getNote(id)?.body).toBe(body);
  });
  it("an edit of another word is no answer about the hour", async () => {
    const id = await say();
    await again(id, TEXT.replace("старого", "нового"));
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ dueAt: at(25, 13, 30) }]);
  });
  it("a model that is sure of it changes nothing, and its names have no mark", async () => {
    world.model = model(async () => answer({
      title: "Зустріч о 1:30 (?) з братом", cleanText: "Завтра о 1:30 зустріч із братом біля старого вокзалу.", tags: ["зустріч (?)"], newFolderName: "Брат (?)",
      items: [{ kind: "event", title: "Зустріч із братом (?)", dueAt: new Date(at(25, 13, 30)).toISOString(), allDay: false, repeat: null }],
    }));
    const id = await say();
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ dueAt: at(25, 13, 30) }]);
    expect(offersOf(id)[0]?.title).not.toContain("?");
    expect(getNote(id)?.body).toBe("Завтра о 1:30 (?) зустріч із братом біля старого вокзалу.");
    expect(names(id)).not.toContain("?");
  });
  it("a list has no mark, and its hour is asked about as before", async () => {
    const id = await say("Завтра о 1:30 (?) купити хліб, молоко, сир і масло");
    const list = getNote(id)?.body ?? "";
    expect(list).toContain("- [ ] Молоко");
    expect(list).toContain("1:30");
    expect(list).not.toContain("?");
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ dueAt: at(25, 13, 30) }]);
    await again(id, `${list}\n- [ ] Сіль`);
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ dueAt: at(25, 13, 30) }]);
    // A list that was asked for makes no plans of its lines, with the mark or without it.
    expect(getNote(await say("Зроби список: завтра о 1:30 (?) купити хліб, молоко, сир"))?.body).toBe("- [ ] Завтра о 1:30 купити хліб\n- [ ] Молоко\n- [ ] Сир");
  });
  it("a list of a model that has lost the plan does not take the place of the words", async () => {
    world.model = model(async () => answer({ title: "Покупки", cleanText: "Завтра о 1:30 (?):\n- [ ] Хліб\n- [ ] Молоко" }));
    const id = await say("Завтра о 1:30 (?) треба взяти хліб та ще молоко");
    expect(getNote(id)?.body).toBe("Завтра о 1:30 (?) треба взяти хліб та ще молоко.");
    expect(listForNote(id)).toEqual([]);
    expect(offersOf(id)).toMatchObject([{ dueAt: at(25, 13, 30) }]);
  });
  it("(?) that the person typed stays where it was", async () => {
    world.model = model(async () => answer({ title: "Торт (?) для Олі", cleanText: "Купити торт (?) для Олі." }));
    const id = createNote({ body: "Купити торт (?) для Олі", source: "text" });
    await processNote(id);
    expect(getNote(id)).toMatchObject({ body: "Купити торт (?) для Олі", title: "Торт (?) для Олі" });
  });
});

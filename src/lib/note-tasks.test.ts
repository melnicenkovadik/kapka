import { describe, expect, it, vi } from "vitest";
import { structureText } from "./heuristic";
import { placeNote, placeQuestion, readPlace, readPlans, sortNote } from "./note-tasks";

const now = new Date(2026, 11, 24, 10);
const TEXT = "завтра о дев'ятій подзвонити в банк і купити папір";
const plan = { quote: "завтра о дев'ятій подзвонити в банк", title: "Подзвонити в банк", kind: "reminder", day: "завтра", time: "о дев'ятій" };
const plansOf = (...plans: object[]) => readPlans(JSON.stringify({ plans }), TEXT, now);
const folders = [{ id: "work", name: "Робота" }, { id: "shop", name: "Покупки" }];
const input = { text: TEXT, locale: "uk-UA", now, timezone: "Europe/Kyiv", source: "voice" as const, folders };

describe("what is believed of a phone model", () => {
  it("takes the date from the words, read by the rules", () => {
    const [item] = plansOf(plan);
    expect(item).toMatchObject({ title: "Подзвонити в банк", kind: "reminder", allDay: false });
    expect(new Date(item?.dueAt ?? 0)).toEqual(new Date(2026, 11, 25, 9));
  });
  it("dinner at seven is in the evening for a model too, breakfast beside it is not", () => {
    const text = "в суботу о сьомій сніданок з мамою а в неділю о восьмій вечеря з Олею";
    const read = readPlans(JSON.stringify({ plans: [{ quote: "в суботу о сьомій сніданок з мамою", title: "Сніданок", kind: "event", day: "в суботу", time: "о сьомій" }, { quote: "в неділю о восьмій вечеря з Олею", title: "Вечеря", kind: "event", day: "в неділю", time: "о восьмій" }] }), text, now);
    expect(read.map(({ dueAt }) => dueAt?.slice(5, 13))).toEqual(["12-26T07", "12-27T20"]);
  });
  it("a name that says nothing gives way to the plans themselves", () => {
    const read = (text: string, title: string) => { const own = { ...input, text }; return readPlace(JSON.stringify({ folder: "Робота", title, tags: [] }), structureText(own), own).title; };
    const several = "Завтра забрати посилку, у п'ятницю о десятій подзвонити Олі, у суботу о сьомій вечора тренування з тренером";
    expect(read(several, "Завтрашні справи та плани")).toBe("Забрати посилку, подзвонити Олі");
    expect(read("Завтра о десятій зустріч з Ігорем про ремонт", "Нагадування про зустріч")).toBe("Зустріч з Ігорем про ремонт");
    expect(read("План ремонту на кухні: плитка, фарба, світло", "План ремонту кухні")).toBe("План ремонту кухні");
    expect(read(several, "Посилка, Оля й тренування")).toBe("Посилка, Оля й тренування");
  });
  it("a cut off answer and words around the JSON are an error, a folder outside the list is no folder", async () => {
    const place = (answer: string) => placeNote(async () => answer, input);
    await expect(place('{"tags":["банк"],"fol')).rejects.toThrow();
    await expect(place('Ось відповідь: {"tags":["банк"],"folder":"Робота"}')).rejects.toThrow();
    expect(await place('{"tags":["банк"],"folder":"Фінанси"}')).toMatchObject({ folderId: null });
  });
  it("a meeting that nobody spoke of is neither in the name nor in the tags", () => {
    const read = (text: string) => { const own = { ...input, text }; return readPlace(JSON.stringify({ folder: "Робота", title: "Зустріч з Оленою", tags: ["зустрічі", "графік"] }), structureText(own), own); };
    expect(read("Повторяю ще каждой вторник на 5 утра Олену на роботу Нужна.")).toMatchObject({ title: "Олену на роботу", tags: ["графік"] });
    expect(read("завтра о 5 встретиться с Оленой").tags).toEqual(["зустрічі", "графік"]);
  });
  it("a note of one plan keeps its own words, a longer one takes the name of the model", () => {
    const read = (text: string, title: string) => { const own = { ...input, text }; return readPlace(JSON.stringify({ folder: "Робота", title, tags: [] }), structureText(own), own).title; };
    expect(read("каждой вторник на 5 утра Олену на роботу Нужна", "Щоденна рутина Олени")).toBe("Олену на роботу");
    expect(read("завтра о 9 здати звіт бухгалтеру", "Звіт бухгалтеру")).toBe("Звіт бухгалтеру");
    expect(read("Довга розмова з майстром про дах і воду в підвалі, він порахував матеріали. Завтра купити плівку", "Ремонт даху")).toBe("Ремонт даху");
  });
  it("the folder question is asked about the note, not about the talk around it", () => {
    expect(placeQuestion("Повторяю ще каждой вторник Олену на роботу", "uk", ["Робота"]).input).toContain("Note: каждой вторник Олену");
    expect(placeQuestion("Ну так", "uk", ["Робота"]).input).toContain("Note: Ну так");
  });
  it("drops one bad plan and keeps the others", () => {
    expect(plansOf({ ...plan, quote: "зустріч з директором" }, { ...plan, title: "" }, plan, plan).map(({ title }) => title)).toEqual(["Подзвонити в банк"]);
  });
  it("gives no day that stands beside another plan, unless the plan has an hour of its own", () => {
    const text = "call mom on Saturday and book a table for New Year's Eve and at five pick up Ann";
    const [table, ann] = readPlans(JSON.stringify({ plans: [
      { quote: "book a table for New Year's Eve", title: "Book a table", kind: "task", day: "on saturday", time: "none" },
      { quote: "at five pick up Ann", title: "Pick up Ann", kind: "reminder", day: "on saturday", time: "at five" },
    ] }), text, now);
    expect(table).toMatchObject({ dueAt: null });
    expect(ann?.dueAt?.slice(0, 10)).toBe("2026-12-26");
  });
  it("gives no date to a plan said before the day, and no hour of another plan", () => {
    const text = "купити папір а завтра о дев'ятій в банк";
    const [item] = readPlans(JSON.stringify({ plans: [{ quote: "купити папір", title: "Купити папір", kind: "reminder", day: "завтра", time: "о дев'ятій" }] }), text, now);
    expect(item).toMatchObject({ dueAt: null, kind: "task" });
  });
  it("keeps the title of the rules when letters of two alphabets are mixed in a word", () => {
    const base = structureText(input);
    expect(readPlace(JSON.stringify({ folder: "none", title: "Нагадування про застосуunku", tags: ["#Банк", "банк", "none"] }), base, { text: input.text, folders, now: input.now })).toMatchObject({ title: base.title, tags: ["Банк"] });
  });
  it("does not tag a note with a date or with the word plans", () => {
    const answer = JSON.stringify({ folder: "Без папки", title: "Мамі", tags: ["завтра", "плани", "родина"] });
    expect(readPlace(answer, structureText(input), { text: input.text, folders, now: input.now }).tags).toEqual(["родина"]);
  });
  it("says a tag the way it is already used", () => {
    const answer = JSON.stringify({ folder: "Без папки", title: "Мамі", tags: ["родини", "дзвінки"] });
    expect(readPlace(answer, structureText(input), { text: input.text, folders, now: input.now, tags: ["документи", "родина"] }).tags).toEqual(["родина", "дзвінки"]);
  });
  it("lets the smallest model name a folder only when the rules have none", () => {
    const base = { ...structureText(input), folderId: "shop", newFolderName: null };
    const answer = JSON.stringify({ folder: "Робота", title: "Банк", tags: [] });
    expect(readPlace(answer, base, { text: input.text, folders, now: input.now }).folderId).toBe("work");
    expect(readPlace(answer, base, { text: input.text, folders, now: input.now }, true).folderId).toBe("shop");
    expect(readPlace(answer, { ...base, folderId: null }, { text: input.text, folders, now: input.now }, true).folderId).toBe("work");
  });
  it("never loses what the rules found, even when the model finds nothing", async () => {
    const answers = [JSON.stringify({ plans: [] }), JSON.stringify({ folder: "none", title: "Банк", tags: [] })];
    const result = await sortNote(() => Promise.resolve(answers.shift() ?? ""), input);
    expect(result.items).toHaveLength(structureText(input).items.length);
  });
  it("tells the model about the person only when there is something to tell", () => {
    expect(placeQuestion(TEXT, "uk", [], "Вчителька, кіт Інжир").system).toContain("кіт Інжир");
    expect(placeQuestion(TEXT, "uk", []).system).not.toContain("The person about");
  });
});

describe("placeNote", () => {
  const note = { ...input, text: "Бюджет\nЗвести витрати команди" };
  const answer = (folder: string) => vi.fn(async () => JSON.stringify({ folder, tags: ["бюджет"] }));
  it("shows what is in the folders the person has", async () => {
    const ask = answer("Робота");
    expect(await placeNote(ask, { ...note, folders: [{ id: "work", name: "Робота", notes: ["Витрати на запуск"] }] })).toEqual({ folderId: "work", tags: ["бюджет"] });
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ input: "Folders:\n- Робота: Витрати на запуск\nNote: Бюджет\nЗвести витрати команди" }));
  });
  it("does not put a note into Personal when the model knows no folder", async () => {
    expect((await placeNote(answer("Без папки"), { ...note, folders: [{ id: "mine", name: "Особисте", notes: [] }] })).folderId).toBeNull();
  });
});

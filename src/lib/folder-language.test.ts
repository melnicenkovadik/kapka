import { expect, it } from "vitest";
import { detectLanguage } from "./heuristic";
import { folderLanguage, placeNote, sortNote, type Question } from "./note-tasks";

it.each([
  [["Робота", "Дім"], "ru", "uk"], [["Работа", "Дом"], "uk", "ru"], [["Робота", "Покупки"], "en", "uk"], [["Work", "Home"], "ru", "en"], [["Arbeit", "Einkaufen"], "en", "de"],
  // "Покупки" is a word of both.
  [["Покупки"], "ru", "ru"], [["Покупки"], "uk", "uk"],
  // Names of one's own.
  [["Кішка Луна"], "ru", "uk"], [["Сыр и вино"], "uk", "ru"], [["Дача"], "ru", "ru"], [["Garten"], "de", "de"], [["Garden"], "uk", "en"],
] as const)("folders %j and a note in %s are asked about in %s", (names, note, asked) => expect(folderLanguage(names, note)).toBe(asked));

const input = { text: "Полы\nЗавтра вымыть полы и пропылесосить дома.", locale: "ru-RU", timezone: "Europe/Rome", source: "voice" as const, now: new Date(2026, 11, 28, 11, 4), folders: [{ id: "home", name: "Дім" }, { id: "work", name: "Робота" }] };
const answers = (asked: Question[]) => async (question: Question) => {
  asked.push(question);
  const isUk = question.system.includes("Ukrainian");
  return JSON.stringify(question.input.startsWith("Folders") ? { folder: isUk ? "Дім" : "Без папки", title: isUk ? "Підлога" : "Полы", tags: [isUk ? "прибирання" : "уборка"] } : { plans: [] });
};
it("a Russian note among Ukrainian folders finds its folder and keeps a Russian title", async () => {
  const asked: Question[] = [];
  expect(await sortNote(answers(asked), input)).toMatchObject({ folderId: "home", title: "Полы", tags: ["уборка"] });
  expect(asked).toHaveLength(3);
  expect(await placeNote(answers([]), input)).toEqual({ folderId: "home", tags: [] });
});
it("one language is asked about once", async () => {
  const asked: Question[] = [];
  await sortNote(answers(asked), { ...input, folders: [{ id: "home", name: "Дом" }, { id: "work", name: "Работа" }] });
  expect(asked).toHaveLength(2);
});
it("a short text that could be either is in the language it was spoken in", () => {
  expect(["ru-RU", "uk-UA", "en-US"].map((locale) => detectLanguage("В пятницу в 10 к стоматологу, болит зуб", locale))).toEqual(["ru", "uk", "uk"]);
  expect(detectLanguage("Купити хліб і сир", "ru-RU")).toBe("uk");
});

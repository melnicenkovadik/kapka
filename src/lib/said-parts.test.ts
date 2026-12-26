import { expect, it } from "vitest";
import { splitAdded } from "./said-parts";

it("words that were added to a note are told from those it was sorted with", () => {
  expect(splitAdded("Завтра купити фарбу", ["Завтра купити фарбу"])).toEqual({ old: "Завтра купити фарбу", added: "" });
  expect(splitAdded("завтра купити фарбу завтра забрати посилку", ["завтра купити фарбу"])).toEqual({ old: "завтра купити фарбу", added: "завтра забрати посилку" });
  expect(splitAdded("Купити фарбу. Подзвонити Олі завтра.", ["Купити фарбу. Забрати одяг."])).toEqual({ old: "Купити фарбу.", added: "Подзвонити Олі завтра." });
});
it("a corrected sentence is the old one, a new one like it is not", () => {
  expect(splitAdded("Завтра купити білу фарбу.", ["Завтра купити фарбу."]).added).toBe("");
  expect(splitAdded("Завтра купити фарбу.\nЗавтра купити хліб.", ["Завтра купити фарбу."]).added).toBe("Завтра купити хліб.");
});
it("a sentence that goes on is read whole, by the clock of its new half", () => {
  expect(splitAdded("Meeting tomorrow at 12:00", ["Meeting"])).toEqual({ old: "", added: "Meeting tomorrow at 12:00" });
  expect(splitAdded("Купити фарбу. Зустріч з Олею завтра о 12", ["Купити фарбу. Зустріч з Олею"])).toEqual({ old: "Купити фарбу.", added: "Зустріч з Олею завтра о 12" });
  expect(splitAdded("Meeting\nCall Bob tomorrow", ["Meeting"])).toEqual({ old: "Meeting", added: "Call Bob tomorrow" });
});

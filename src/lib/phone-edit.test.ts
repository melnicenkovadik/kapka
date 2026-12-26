import { expect, it } from "vitest";
import { closeAsides, editQuestion, phoneEdit, withoutStutter } from "./phone-edit";

it("words said aside get the comma on their other side, and nothing else moves", () => {
  expect(closeAsides("Ліфта немає, але чесно кажучи, світла багато.")).toBe("Ліфта немає, але, чесно кажучи, світла багато.");
  expect(closeAsides("Лифта нет, но честно говоря, света много.")).toBe("Лифта нет, но, честно говоря, света много.");
  const fine = ["Але, на жаль, ні.", "Він говорив, але чесно кажучи правду, помилявся.", "Важко, але здається легким.", "Not cheap, but honestly, I like it.", "Коала, на диво, спить."];
  expect(fine.map(closeAsides)).toEqual(fine);
});

it("only the correction works without chance and with examples in the language of the note", () => {
  const ask = (action: "fix" | "shorten", text: string) => editQuestion({ action, text, locale: "uk-UA" });
  expect(ask("fix", "so the flat is on the third floor")).toMatchObject({ temperature: 0, penalty_repeat: 1, examples: [{ content: expect.stringContaining("luckily") }, {}, {}, {}] });
  expect(ask("shorten", "квартира на третьому поверсі")).toMatchObject({ temperature: 0.2, examples: [] });
});

it("a corrected note keeps its lines, also when the model writes a list as a sentence", async () => {
  const fix = async (text: string, answers: string[]) => {
    const asked: string[] = [];
    const result = await phoneEdit(async ({ input }) => { asked.push(input.split("Text: ")[1] ?? ""); return answers.shift() ?? ""; }, { action: "fix", text, locale: "en-US" });
    return { result, asked: asked.length };
  };
  expect(await fix("call the bank\n\nask maria", ["Call the bank.\nAsk Maria."])).toEqual({ result: "Call the bank.\n\nAsk Maria.", asked: 1 });
  expect(await fix("to buy\n- [ ] oat milk\neggs\nhttps://a.b/c", ["To buy: oat milk, eggs.", "To buy", "Oat milk"])).toEqual({ result: "To buy\n- [ ] Oat milk\neggs\nhttps://a.b/c", asked: 3 });
});

it("a joining word said twice stays once, and what is doubled on purpose stays", () => {
  expect(["hell aber aber klein", "grande ma ma cara", "але але дорого", "но но нам хватит", "big but but but cold"].map(withoutStutter)).toEqual(["hell aber klein", "grande ma cara", "але дорого", "но нам хватит", "big but cold"]);
  const meant = ["sehr sehr gut", "piano piano", "ось-ось", "дуже дуже", "Emma ma non oggi", "plan A a potem", "milk and\nand eggs", "ма-ма"];
  expect(meant.map(withoutStutter)).toEqual(meant);
});

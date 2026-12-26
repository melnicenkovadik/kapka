import { expect, it } from "vitest";
import { marksOf } from "./marks";

const marked = (text: string, query: string): string[] => { const pattern = marksOf(query); return pattern === null ? [] : text.split(pattern).filter((_, at) => at % 2 === 1); };
it("marks words from their beginning, and not the small ones", () => {
  expect(marked("Нагадування: у вівторок купити хліб в магазині", "купити в магазині")).toEqual(["купити", "магазині"]);
  expect(marked("Плитка для ремонту, переремонт", "ремонт")).toEqual(["ремонт"]);
  expect(marked("The theatre is in the garden, within reach", "in the garden")).toEqual(["garden"]);
  expect(marked("l'école, д'Артаньян", "école артаньян")).toEqual(["école", "Артаньян"]);
  expect(marked("Поїзд о 7:40, квиток 740", "7")).toEqual(["7", "7"]);
  expect([marksOf("в"), marksOf("на і"), marksOf("")]).toEqual([null, null, null]);
});

import { expect, it } from "vitest";
import { wishedFolder } from "./wishes";

const FOLDERS = ["Школа", "Дім", "Робота", "Work"].map((name) => ({ id: name, name }));
it.each([
  ["Усе про Марка в папку Школа", "Маркові потрібен зошит", "Школа"],
  ["Рецепти окремо від покупок. Ремонт у Дім", "Ремонт ванної почати з плитки", "Дім"],
  ["Everything about Maria into Work.", "Budget for Maria", "Work"],
  ["Усе про Марка в одну папку", "Марк забув зошит", null],
  ["Усе про Марка в папку Спорт", "Марк забув зошит", null],
  ["Усе про Марка в папку Школа", "Купити хліб", null],
  ["Роботу за клієнтами", "Дзвінок клієнтові", null],
  ["", "Марк", null],
])("%s", (wishes, text, folder) => { expect(wishedFolder(wishes, text, FOLDERS)).toBe(folder); });

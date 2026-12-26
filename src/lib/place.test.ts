import { expect, it } from "vitest";
import { placeBeside, readPlace } from "./place";

it.each([
  ["Зустріч з Оленою в кафе Львівські круасани", "в кафе Львівські круасани"],
  ["Майстер-клас з кераміки на Подолі", "на Подолі"],
  ["Концерт у Палаці спорту дві години", "у Палаці спорту"],
  ["Встреча в офисе на Печерске минут на сорок", "в офисе на Печерске"],
  ["Пікнік у парку з друзями", "у парку"],
  ["Lunch with Sam at Blue Bottle", "Blue Bottle"],
  ["Yoga class at the community center", "community center"],
  ["Team offsite in Brooklyn", "Brooklyn"],
  ["Созвон в Zoom", "в Zoom"],
  ["Зустріч у школі обговорити виставу", "у школі"],
  ["Запис на стрижку", null], ["Зустріч на каву", null], ["Прийом у юриста", null], ["Йдемо в гості", null], ["Interview in English", null],
  ["День народження Марка", null], ["Lunch with Sam", null], ["Зустріч на тему бюджету", null], ["Іспит", null],
])("%s", (title, place) => { expect(readPlace(title, undefined)).toBe(place); });
it("looks at the words of the note when the name is shorter", () => { expect(readPlace("Зустріч з Оленою", "завтра о третій на півтори години зустріч з Оленою в кафе Львівські круасани")).toBe("в кафе Львівські круасани"); });
it("is not said twice", () => { expect([placeBeside("Концерт у Палаці спорту", "у Палаці спорту"), placeBeside("Концерт", "у Палаці спорту"), placeBeside("Концерт", "")]).toEqual([null, "у Палаці спорту", null]); });

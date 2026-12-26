import { expect, it } from "vitest";
import { clockSpan, clockText } from "./clock";

const at = (hour: number, minute = 0): number => new Date(2026, 11, 29, hour, minute).getTime();
const plain = (text: string): string => text.replace(/\u00A0/g, " ").replace(/\u2060/g, "");

it("the phone, not the language, decides between 24 and 12 hours", () => {
  const all = (is24: boolean) => (["en", "uk"] as const).map((lang) => [0, 9, 12, 15].map((hour) => plain(clockText(at(hour, 5), lang, is24))));
  expect(all(true)).toEqual([["0:05", "9:05", "12:05", "15:05"], ["0:05", "9:05", "12:05", "15:05"]]);
  expect(all(false)).toEqual([["12:05 AM", "9:05 AM", "12:05 PM", "3:05 PM"], ["12:05 дп", "9:05 дп", "12:05 пп", "3:05 пп"]]);
});

it("a span names the half of the day once when it is the same", () => {
  expect(plain(clockSpan(at(10), at(11), "en", false))).toBe("10:00–11:00 AM");
  expect(plain(clockSpan(at(11), at(13), "en", false))).toBe("11:00 AM–1:00 PM");
  expect(plain(clockSpan(at(10), at(11), "en", true))).toBe("10:00–11:00");
});

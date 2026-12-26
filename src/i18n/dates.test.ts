import { getCalendars, getLocales } from "expo-localization";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ language: "en", code: "en" }));
vi.mock("expo-localization", () => ({ getCalendars: () => [{ uses24hourClock: true, firstWeekday: 2 }], getLocales: () => [{ languageCode: phone.code, regionCode: "GB" }] }));
vi.mock("@/db/settings", () => ({ getSettings: () => phone, useSettings: () => phone }));
const { i18n, phoneOf, setPhone } = await import("./index");

const plain = (text: string): string => text.replace(/[\u00A0\u202F]/g, " ").replace(/\u2060/g, "");
const [monday, end, old] = [new Date(2026, 11, 28, 10).getTime(), new Date(2026, 11, 28, 11).getTime(), new Date(2025, 11, 28, 10).getTime()];
const dates = (language: string, region: string, is24: boolean): string[] => {
  phone.language = language;
  setPhone({ is24, region, firstDay: 1 });
  const { today, planTime, dayTime, dayMonth, longDate, when } = i18n();
  return [today(), planTime(monday, false, end), dayTime(monday, false), dayMonth(monday), longDate(monday), when(monday), when(old)].map(plain);
};

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 23, 9, 41) }); });
afterEach(() => { vi.useRealTimers(); });

it("the United States: the month goes first", () => {
  expect(dates("en", "US", false)).toEqual(["Wednesday, Dec 23", "Monday, December 28, 10:00–11:00 AM", "Mon, Dec 28, 10:00 AM", "December 28", "December 28, 2026", "Dec 28", "Dec 28, 2025"]);
});
it("Britain, and English in any other country: the day goes first", () => {
  const british = ["Wednesday 23 Dec", "Monday 28 December, 10:00–11:00", "Mon 28 Dec, 10:00", "28 December", "28 December 2026", "28 Dec", "28 Dec 25"];
  expect(dates("en", "GB", true)).toEqual(british);
  expect(dates("en", "UA", true)).toEqual(british);
});
it("Ukraine, and Ukrainian in any other country", () => {
  const ukrainian = ["Середа, 23 грудня", "Понеділок, 28 грудня, 10:00–11:00", "Пн, 28 груд., 10:00", "28 грудня", "28 грудня 2026 року", "28 груд.", "28 груд. 25 р."];
  expect(dates("uk", "UA", true)).toEqual(ukrainian);
  expect(dates("uk", "US", true)).toEqual(ukrainian);
});
it("the five other languages", () => {
  const other = (language: string) => dates(language, "UA", true);
  expect(["ru", "it", "es", "fr", "de"].map(other)).toMatchInlineSnapshot(`
    [
      [
        "Среда, 23 декабря",
        "Понедельник, 28 декабря, 10:00–11:00",
        "Пн, 28 дек., 10:00",
        "28 декабря",
        "28 декабря 2026 года",
        "28 дек.",
        "28 дек. 25 г.",
      ],
      [
        "Mercoledì 23 dic",
        "Lunedì 28 dicembre, 10:00–11:00",
        "Lun 28 dic, 10:00",
        "28 dicembre",
        "28 dicembre 2026",
        "28 dic",
        "28 dic 25",
      ],
      [
        "Miércoles, 23 dic",
        "Lunes, 28 de diciembre, 10:00–11:00",
        "Lun, 28 dic, 10:00",
        "28 de diciembre",
        "28 de diciembre de 2026",
        "28 dic",
        "28 dic 25",
      ],
      [
        "Mercredi 23 déc.",
        "Lundi 28 décembre, 10:00–11:00",
        "Lun. 28 déc., 10:00",
        "28 décembre",
        "28 décembre 2026",
        "28 déc.",
        "28 déc. 25",
      ],
      [
        "Mittwoch, 23. Dez.",
        "Montag, 28. Dezember, 10:00–11:00",
        "Mo., 28. Dez., 10:00",
        "28. Dezember",
        "28. Dezember 2026",
        "28. Dez.",
        "28. Dez. 25",
      ],
    ]
  `);
});
it("a phone in a language that Kapka does not have gets English, and the setting beats the phone", () => {
  const lang = (language: string, languageCode: string) => { phone.language = language; phone.code = languageCode; return i18n().lang; };
  expect([lang("system", "pt"), lang("system", "fr"), lang("de", "fr")]).toEqual(["en", "fr", "de"]);
});
it("a week begins the way the phone says: Sunday in the US, Monday in Ukraine and Britain", () => {
  const week = (language: string, regionCode: string, firstWeekday: number) => {
    phone.language = language;
    setPhone(phoneOf({ ...getCalendars()[0], firstWeekday }, { ...getLocales()[0], regionCode }));
    const { firstDay, dayTag } = i18n();
    return [firstDay, dayTag];
  };
  expect(week("en", "US", 1)).toEqual([0, "en-US-u-fw-sun"]);
  expect(week("uk", "UA", 2)).toEqual([1, "uk-UA-u-fw-mon"]);
  expect(week("en", "GB", 2)).toEqual([1, "en-GB-u-fw-mon"]);
  expect(week("uk", "US", 1)).toEqual([0, "uk-UA-u-fw-sun"]);
  expect(week("en", "US", 2)).toEqual([1, "en-US-u-fw-mon"]);
});

it("\"1 of 6\" is never torn between two lines, in all seven languages", () => {
  const texts = ["en", "uk", "ru", "it", "es", "fr", "de"].map((language) => { phone.language = language; return i18n().t("tidyRunning", { done: 1, n: 6 }); });
  expect(texts.filter((text) => !/1\u00a0\p{L}+\u00a06$/u.test(text))).toEqual([]);
});

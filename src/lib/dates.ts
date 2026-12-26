import type { Repeat } from "./types";

export const DAY = 86_400_000;
export const HOUR = 3_600_000;

export const startOfDay = (value: Date | number): Date => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

/** Calendar arithmetic, not milliseconds: a day around a clock change is 23 or 25 hours long. */
export const addDays = (value: Date | number, days: number): Date => {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
};

/** 31 January + 1 month is 28 or 29 February, never March. */
export const addMonths = (value: Date | number, months: number, anchorDay?: number): Date => {
  const date = new Date(value);
  const day = anchorDay ?? date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last));
  return date;
};

export const isSameDay = (a: Date | number, b: Date | number): boolean =>
  startOfDay(a).getTime() === startOfDay(b).getTime();

/** Local calendar day as "2026-12-24". */
export const dayKey = (value: Date | number): string => {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const dayFromKey = (key: string): Date => {
  const [year = 1970, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/** ISO string with the device's own UTC offset, as the API contract asks. */
export const toOffsetIso = (value: Date | number): string => {
  const date = new Date(value);
  const offset = -date.getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${dayKey(date)}T${time}${offset < 0 ? "-" : "+"}${pad(offset / 60)}:${pad(offset % 60)}`;
};

const step = (date: Date, repeat: Repeat, count: number, anchorDay: number): Date => {
  switch (repeat) {
    case "daily":
      return addDays(date, count);
    case "weekly":
      return addDays(date, 7 * count);
    case "monthly":
      return addMonths(date, count, anchorDay);
    case "yearly":
      return addMonths(date, 12 * count, anchorDay);
    case "weekdays": {
      let next = date;
      for (let left = count; left > 0;) {
        next = addDays(next, 1);
        if (next.getDay() !== 0 && next.getDay() !== 6) left -= 1;
      }
      return next;
    }
  }
};

/** The day of the month a repeat is meant for. `kept` is the day it began on: 28 February may stand for the 31st. */
export const anchorOf = (due: number, kept: number | null): number => {
  const day = new Date(due).getDate();
  return kept !== null && kept > day && addDays(due, 1).getDate() === 1 ? kept : day;
};

/** First occurrence strictly after `after`, counted from the due date. */
export const nextOccurrence = (due: number, repeat: Repeat, after: number, kept: number | null = null): number => {
  const start = new Date(due);
  const anchorDay = anchorOf(due, kept);
  // WHY: always step from the start. Stepping month by month would turn 31 Jan into 28 Mar.
  if (repeat === "monthly" || repeat === "yearly") {
    for (let count = 1; ; count += 1) {
      const next = step(start, repeat, count, anchorDay).getTime();
      if (next > after) return next;
    }
  }
  let next = step(start, repeat, 1, anchorDay);
  while (next.getTime() <= after) next = step(next, repeat, 1, anchorDay);
  return next.getTime();
};

/** Every occurrence of a reminder inside [from, to), the first one included. */
export const occurrencesBetween = (due: number, repeat: Repeat | null, from: number, to: number, kept: number | null = null): number[] => {
  const found: number[] = [];
  if (due >= from && due < to) found.push(due);
  if (repeat === null) return found;
  let next = nextOccurrence(due, repeat, Math.max(due, from - 1), kept);
  while (next < to) {
    found.push(next);
    next = nextOccurrence(due, repeat, next, kept);
  }
  return found;
};

/** Six weeks that cover the month. `firstDay` is the day a week begins with, 0 is Sunday. */
export const monthGrid = (month: Date, firstDay: number): Date[] => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() - firstDay + 7) % 7;
  return Array.from({ length: 42 }, (_, index) => addDays(first, index - lead));
};

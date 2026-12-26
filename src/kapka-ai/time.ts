/**
 * Wall-clock arithmetic without a date library. A "wall" value is what the user's clock
 * shows, stored as if it were UTC milliseconds, so day arithmetic never crosses DST.
 */
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

const offsetMs = (instant: number, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return wall - Math.floor(instant / 1000) * 1000;
};

export const instantToWall = (instant: number, timeZone: string): number =>
  instant + offsetMs(instant, timeZone);

/** Local wall time to ISO with the zone's offset, e.g. 2026-12-24T09:00:00+02:00. */
export const wallToIso = (wall: number, timeZone: string): string => {
  const guess = wall - offsetMs(wall, timeZone);
  // WHY: the first guess may sit on the other side of a DST switch; one correction settles it.
  const instant = wall - offsetMs(guess, timeZone);
  const offset = offsetMs(instant, timeZone);
  const minutes = Math.round(Math.abs(offset) / MINUTE);
  const pad = (value: number): string => String(value).padStart(2, "0");
  const sign = offset < 0 ? "-" : "+";
  const local = new Date(instant + offset).toISOString().slice(0, 19);
  return `${local}${sign}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
};

/** Parses "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" as a wall value; null when it is not a real date. */
export const parseWall = (value: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2})?)?$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map((part) => Number(part ?? 0));
  const wall = makeWall(year!, month!, day!);
  if (wall === null || hour! > 23 || minute! > 59) return null;
  return wall + (hour! * 60 + minute!) * MINUTE;
};

export const makeWall = (year: number, month: number, day: number): number | null => {
  const wall = Date.UTC(year, month - 1, day);
  const date = new Date(wall);
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? wall : null;
};

export const startOfDay = (wall: number): number => Math.floor(wall / DAY) * DAY;

/** Monday = 1 ... Sunday = 7. */
export const isoWeekday = (wall: number): number => new Date(wall).getUTCDay() || 7;

export const addMonths = (wall: number, count: number): number => {
  const date = new Date(wall);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count + 1, 0));
  return Date.UTC(
    lastDay.getUTCFullYear(),
    lastDay.getUTCMonth(),
    Math.min(date.getUTCDate(), lastDay.getUTCDate()),
    date.getUTCHours(),
    date.getUTCMinutes(),
  );
};

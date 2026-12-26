import {
  createCalendar, DayOfTheWeek, EntityTypes, ExpoCalendar, ExpoCalendarEvent, type ExpoCalendarReminder, Frequency, getCalendarPermissions, getCalendars, getDefaultCalendarSync, listEvents,
  requestCalendarPermissions, SourceType, getSourcesSync, type RecurrenceRule,
} from "expo-calendar";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { kvGet, kvSet } from "@/db/kv";
import { effectiveTime, endOf, listAllReminders, type Reminder } from "@/db/reminders";
import { getSettings, useSettings } from "@/db/settings";
import { getNote } from "@/db/notes";
import { addDays, anchorOf } from "@/lib/dates";

/** Moss green, the colour of Kapka in Calendar and Reminders. */
export const BRAND = "#1D6440";
type Link = { eventId: string; hash: string };
type Links = Record<string, Link>;

const readLinks = (): Links => JSON.parse(kvGet("calendarLinks") ?? "{}") as Links;
// Written without announcing a change: nothing on screen depends on it, and a sync must not start another sync.
const saveLinks = (links: Links): void => kvSet("calendarLinks", JSON.stringify(links));

export const calendarAllowed = async (): Promise<boolean> => (await getCalendarPermissions()).granted;
export const askCalendar = async (): Promise<{ granted: boolean; canAskAgain: boolean }> => {
  const { granted, canAskAgain } = await requestCalendarPermissions();
  return { granted, canAskAgain };
};

const findCalendar = async (): Promise<ExpoCalendar | null> => {
  const id = kvGet("calendarId");
  return id === null ? null : ((await getCalendars(EntityTypes.EVENT)).find((calendar) => calendar.id === id) ?? null);
};
/** Written into everything Kapka puts into Calendar and Reminders. Without it an entry belongs to the person and is never touched. */
export const markOf = (noteId: string | undefined): string => (noteId === undefined ? "kapka://planner" : `kapka://note/${noteId}`);
const isOurs = ({ url, notes }: { url?: string | null; notes?: string | null }): boolean => url?.startsWith("kapka://") === true || notes?.includes("kapka://note/") === true;

type Entry = ExpoCalendarEvent | ExpoCalendarReminder;
/** All entries, in parts: iOS looks through four years of a calendar at most. */
const partsOf = (box: ExpoCalendar, entity: EntityTypes): (() => Promise<Entry[]>)[] =>
  entity === EntityTypes.REMINDER ? [() => box.listReminders()]
    : Array.from({ length: 33 }, (_, index) => 1970 + index * 4).map((year) => () => box.listEvents(new Date(year, 0, 1), new Date(year + 4, 0, 1)));
/** Null when the person has removed it. Any other failure is not an answer: taken for one, it would leave a double. */
export const existing = <T,>(entry: Promise<T>): Promise<T | null> =>
  entry.catch((error: unknown) => {
    if (error instanceof Error && "code" in error && String(error.code).endsWith("NOT_FOUND")) return null;
    throw error;
  });
/** A repeating event as a whole: by itself it stands for its first day only. */
const whole = (event: ExpoCalendarEvent): ExpoCalendarEvent => event.getOccurrenceSync({ futureEvents: true });

/** True when the calendar or list had nothing of the person in it and is gone. */
export const removeIfEmpty = async (box: ExpoCalendar | null, entity: EntityTypes): Promise<boolean> => {
  if (box === null) return true;
  for (const load of partsOf(box, entity)) if ((await load()).length > 0) return false;
  await box.delete();
  return true;
};
/**
 * After a reinstall the ids are gone, but the calendar or list made before is still in iOS with old copies.
 * They are removed, or every plan would stand there twice, and Kapka goes on in the same place.
 */
export const adoptLeftover = async (entity: EntityTypes): Promise<ExpoCalendar | null> => {
  const [first, ...rest] = (await getCalendars(entity)).filter((item) => item.title === "Kapka" && item.color?.toLowerCase() === BRAND.toLowerCase());
  for (const box of first === undefined ? [] : [first, ...rest]) {
    for (const load of partsOf(box, entity)) {
      const seen = new Set<string>();
      for (const entry of (await load()).filter(isOurs)) {
        if (entry.id === undefined || seen.has(entry.id)) continue;
        seen.add(entry.id);
        await ("getOccurrenceSync" in entry ? whole(entry) : entry).delete();
      }
    }
  }
  for (const box of rest) await removeIfEmpty(box, entity);
  return first ?? null;
};
const ensureCalendar = async (): Promise<ExpoCalendar> => {
  const found = await findCalendar();
  if (found !== null) return found;
  const sourceId = Platform.OS === "ios"
    ? (getDefaultCalendarSync().sourceId ?? getSourcesSync().find((source) => source.type === SourceType.LOCAL)?.id)
    : undefined;
  const calendar = (await adoptLeftover(EntityTypes.EVENT)) ?? await createCalendar({
    title: "Kapka", name: "Kapka", color: BRAND, entityType: EntityTypes.EVENT, sourceId,
    ...(Platform.OS === "android" ? { ownerAccount: "Kapka", source: { name: "Kapka", isLocalAccount: true, type: "LOCAL" } } : {}),
  });
  kvSet("calendarId", calendar.id);
  saveLinks({});
  return calendar;
};

const WORKDAYS = [DayOfTheWeek.Monday, DayOfTheWeek.Tuesday, DayOfTheWeek.Wednesday, DayOfTheWeek.Thursday, DayOfTheWeek.Friday];
export const recurrence = (item: Reminder): RecurrenceRule | null => {
  switch (item.repeat) {
    case null: return null;
    case "weekdays": return { frequency: Frequency.WEEKLY, daysOfTheWeek: WORKDAYS.map((dayOfTheWeek) => ({ dayOfTheWeek })) };
    case "daily": return { frequency: Frequency.DAILY };
    case "weekly": return { frequency: Frequency.WEEKLY };
    case "monthly": {
      // "Every 31st" that stands on 28 February now: the last day the month has, up to the one it began on.
      const anchor = item.dueAt === null ? 0 : anchorOf(item.dueAt, item.anchorDay);
      return anchor <= 28 ? { frequency: Frequency.MONTHLY }
        : { frequency: Frequency.MONTHLY, daysOfTheMonth: Array.from({ length: anchor - 27 }, (_, index) => 28 + index), setPositions: [-1] };
    }
    // ponytail: a yearly 29 February is kept by iOS in leap years only; EventKit has no rule for "the 28th in the other years".
    case "yearly": return { frequency: Frequency.YEARLY };
  }
};
const toEvent = (item: Reminder, dueAt: number) => {
  const note = item.noteId === null ? null : getNote(item.noteId);
  const start = item.repeat === null ? (item.snoozedUntil ?? dueAt) : dueAt;
  const length = (endOf(item) ?? dueAt) - (effectiveTime(item) ?? dueAt);
  return {
    title: item.title,
    startDate: new Date(start),
    // WHY: an all-day event of iOS ends on its own day, not at the next midnight.
    endDate: new Date(item.allDay ? start : start + length),
    allDay: item.allDay,
    location: item.place,
    notes: note === null ? "" : note.title,
    url: markOf(note?.id),
    recurrenceRule: recurrence(item),
  };
};

const findEvent = async (calendar: ExpoCalendar, { eventId, hash }: Link): Promise<ExpoCalendarEvent | null> => {
  const found = await existing(ExpoCalendarEvent.get(eventId));
  if (found !== null) return whole(found);
  // WHY: iOS has two ids for an event, and `get` looks for the other one than `id` gives. Where they differ, the event is found by its day.
  const { startDate } = JSON.parse(hash) as { startDate: string };
  const near = await calendar.listEvents(addDays(new Date(startDate).getTime(), -1), addDays(new Date(startDate).getTime(), 1));
  const same = near.find(({ id }) => id === eventId);
  return same === undefined ? null : whole(same);
};
const removeEvent = async (calendar: ExpoCalendar, links: Links, id: string): Promise<void> => {
  const link = links[id];
  if (link === undefined) return;
  await (await findEvent(calendar, link))?.delete();
  delete links[id];
  saveLinks(links);
};

/** Mirrors the events into the "Kapka" calendar; everything else belongs to Reminders. Deleted ones disappear. */
export const syncCalendar = async (): Promise<void> => {
  if (!getSettings().calendarSync || !(await calendarAllowed())) return;
  const calendar = await ensureCalendar();
  const links = readLinks();
  const wanted = listAllReminders().filter((item) => !item.isExample && item.kind === "event" && item.dueAt !== null && (item.noteId === null || getNote(item.noteId)?.deletedAt == null));
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>) => work().catch((error: unknown) => { failures.push(error); });
  for (const item of wanted) {
    if (item.dueAt === null) continue;
    const event = toEvent(item, item.dueAt);
    const hash = JSON.stringify(event);
    const known = links[item.id];
    if (known?.hash === hash) continue;
    await attempt(async () => {
      const found = known === undefined ? null : await findEvent(calendar, known);
      // The person may have removed it in Calendar; it is created again.
      if (found === null) links[item.id] = { eventId: (await calendar.createEvent(event)).id, hash };
      else {
        await found.update(event);
        links[item.id] = { eventId: found.id, hash };
      }
      // Saved at once: a link lost to a failure or a closed app would leave a double in the calendar.
      saveLinks(links);
    });
  }
  for (const id of Object.keys(links)) if (!wanted.some((item) => item.id === id)) await attempt(() => removeEvent(calendar, links, id));
  if (failures.length > 0) throw failures[0];
};

/** Turning the sync off takes away what Kapka put there. False when the calendar stays, because the person has something in it. */
export const removeCalendar = async (): Promise<boolean> => {
  if (!(await calendarAllowed())) return true;
  const calendar = await findCalendar();
  const links = readLinks();
  if (calendar === null) saveLinks({});
  else for (const id of Object.keys(links)) await removeEvent(calendar, links, id);
  return removeIfEmpty(calendar, EntityTypes.EVENT);
};

export type OutsideEvent = { id: string; title: string; start: number; end: number; allDay: boolean };
/** Events of the other calendars for one day of the planner. */
export const useOutsideEvents = (day: number): OutsideEvent[] => {
  const { calendarSync } = useSettings();
  const [events, setEvents] = useState<OutsideEvent[]>([]);
  useEffect(() => {
    let isCurrent = true;
    const load = async (): Promise<OutsideEvent[]> => {
      if (!calendarSync || !(await calendarAllowed())) return [];
      const own = kvGet("calendarId");
      const calendars = (await getCalendars(EntityTypes.EVENT)).filter((calendar) => calendar.id !== own);
      if (calendars.length === 0) return [];
      return (await listEvents(calendars, new Date(day), addDays(day, 1))).map((event) => ({
        id: event.id, title: event.title, start: new Date(event.startDate).getTime(), end: new Date(event.endDate).getTime(), allDay: event.allDay,
      })).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
    };
    load().then((loaded) => { if (isCurrent) setEvents(loaded); }, (error: unknown) => console.warn("calendar", error));
    return () => { isCurrent = false; };
  }, [day, calendarSync]);
  return events;
};

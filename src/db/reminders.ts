import { randomUUID } from "expo-crypto";
import { addDays, anchorOf, nextOccurrence, startOfDay } from "@/lib/dates";
import type { ItemKind, Repeat } from "@/lib/types";
import { all, first, run, write } from "./client";
import { makeOwn } from "./notes";
import { getSettings } from "./settings";

export type Reminder = {
  id: string; noteId: string | null; kind: ItemKind; title: string; dueAt: number | null; allDay: boolean; repeat: Repeat | null;
  snoozedUntil: number | null; doneAt: number | null; createdAt: number; updatedAt: number;
  /** Of an event: length, place and how many minutes ahead it rings. */
  minutes: number | null; place: string; lead: number;
  /** The day of the month a repeat began on; null while it is the day of `dueAt`. */
  anchorDay: number | null;
  /** Made by the first-run tour: never notifies, never counts. */
  isExample: boolean;
};
type ReminderRow = {
  id: string; note_id: string | null; kind: ItemKind; title: string; due_at: number | null; all_day: number; repeat: Repeat | null;
  snoozed_until: number | null; done_at: number | null; created_at: number; updated_at: number; is_example: number;
  minutes: number | null; place: string; lead: number; anchor_day: number | null;
};
const toReminder = (row: ReminderRow): Reminder => ({
  id: row.id, noteId: row.note_id, kind: row.kind, title: row.title, dueAt: row.due_at, allDay: row.all_day === 1, repeat: row.repeat,
  snoozedUntil: row.snoozed_until, doneAt: row.done_at, createdAt: row.created_at, updatedAt: row.updated_at, isExample: row.is_example === 1,
  minutes: row.minutes, place: row.place, lead: row.lead, anchorDay: row.anchor_day,
});

// A trashed note hides its open plans; restoring the note brings them back.
const VISIBLE = "(r.note_id IS NULL OR EXISTS (SELECT 1 FROM notes n WHERE n.id = r.note_id AND n.deleted_at IS NULL))";
const query = (where: string, order: string, ...params: (string | number)[]): Reminder[] =>
  all<ReminderRow>(`SELECT r.* FROM reminders r WHERE ${where} AND ${VISIBLE} ORDER BY ${order}`, ...params).map(toReminder);

export const effectiveTime = (item: Reminder): number | null => item.snoozedUntil ?? item.dueAt;
/** An event nobody gave a length takes an hour. */
export const EVENT_MINUTES = 60;
export const endOf = (item: Reminder): number | null => {
  const start = effectiveTime(item);
  return start === null ? null : item.allDay && item.snoozedUntil === null ? addDays(startOfDay(start), 1).getTime() : start + (item.kind === "event" ? (item.minutes ?? EVENT_MINUTES) * 60_000 : 0);
};
/** An event that is over is only history: nobody ticks it and nobody is late. */
export const isPast = (item: Reminder, now: number): boolean => item.kind === "event" && (endOf(item) ?? Infinity) <= now;
/** An all-day item is late only when its day is over. */
export const isOverdue = (item: Reminder, now: number): boolean => {
  const time = effectiveTime(item);
  if (item.kind === "event" || item.doneAt !== null || time === null) return false;
  return item.allDay && item.snoozedUntil === null ? addDays(startOfDay(time), 1).getTime() <= now : time < now;
};

export const listOpen = (): Reminder[] => query("r.done_at IS NULL", "coalesce(r.snoozed_until, r.due_at) IS NULL, coalesce(r.snoozed_until, r.due_at), r.created_at");
export const listDone = (limit = 200): Reminder[] => query("r.done_at IS NOT NULL", `r.done_at DESC LIMIT ${limit}`);
export const listForNote = (noteId: string): Reminder[] =>
  all<ReminderRow>("SELECT * FROM reminders WHERE note_id = ? ORDER BY done_at IS NOT NULL, due_at IS NULL, due_at", noteId).map(toReminder);
export const getReminder = (id: string): Reminder | null => {
  const row = first<ReminderRow>("SELECT * FROM reminders WHERE id = ?", id);
  return row === null ? null : toReminder(row);
};
export const listAllReminders = (): Reminder[] => all<ReminderRow>("SELECT * FROM reminders").map(toReminder);

export type ReminderInput = { title: string; kind: ItemKind; dueAt: number | null; allDay: boolean; repeat: Repeat | null; noteId?: string | null; minutes?: number | null; place?: string; /** Minutes ahead. Left out: it rings when it starts. */ lead?: number; snoozedUntil?: number | null };
/** WHY no lead of our own: "at noon" means noon. Only the person asks for a call ahead, in words or in the form. */
const leadOf = ({ kind, allDay, dueAt, lead }: ReminderInput): number => (kind !== "event" || allDay || dueAt === null ? 0 : (lead ?? 0));
export const createReminder = (input: ReminderInput & { id?: string; createdAt?: number; doneAt?: number | null; anchorDay?: number | null }): string =>
  write(() => {
    const id = input.id ?? randomUUID();
    const at = input.createdAt ?? Date.now();
    run("INSERT INTO reminders (id, note_id, kind, title, due_at, all_day, repeat, done_at, created_at, updated_at, minutes, place, lead, snoozed_until, anchor_day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, input.noteId ?? null, input.kind, input.title.trim(), input.dueAt, input.allDay ? 1 : 0, input.dueAt === null ? null : input.repeat, input.doneAt ?? null, at, at, input.minutes ?? null, input.place ?? "", leadOf(input), input.snoozedUntil ?? null, input.anchorDay ?? null);
    if (input.noteId != null) makeOwn(input.noteId);
    return id;
  });
export const updateReminder = (id: string, input: ReminderInput): void =>
  write(() => {
    // Deleted somewhere else while its form was open: what the person has just saved is kept.
    if (getReminder(id) === null) return void createReminder({ ...input, id });
    // Another date chosen by hand begins the repeat anew.
    run("UPDATE reminders SET anchor_day = CASE WHEN due_at IS ? THEN anchor_day END, title = ?, kind = ?, due_at = ?, all_day = ?, repeat = ?, minutes = ?, place = ?, lead = ?, snoozed_until = NULL, is_example = 0, updated_at = ? WHERE id = ?",
      input.dueAt, input.title.trim(), input.kind, input.dueAt, input.allDay ? 1 : 0, input.dueAt === null ? null : input.repeat, input.minutes ?? null, input.place ?? "", leadOf(input), Date.now(), id);
  });
export const deleteReminder = (id: string): void => write(() => { run("DELETE FROM reminders WHERE id = ?", id); });
export const snoozeReminder = (id: string, until: number): void =>
  write(() => { run("UPDATE reminders SET snoozed_until = ?, is_example = 0, updated_at = ? WHERE id = ?", until, Date.now(), id); });
/** "Tomorrow" keeps the clock time; an all-day item moves by a day. */
export const moveToTomorrow = (item: Reminder, now: number): void =>
  write(() => {
    const target = addDays(startOfDay(now), 1);
    if (item.dueAt !== null && !item.allDay) {
      const time = new Date(item.dueAt);
      target.setHours(time.getHours(), time.getMinutes(), 0, 0);
    }
    // One date of a repeating plan is put off by the clock, so a plan for a whole day speaks up at the hour from the settings, not at midnight.
    if (item.repeat !== null) snoozeReminder(item.id, item.allDay ? target.setHours(getSettings().allDayHour, 0, 0, 0) : target.getTime());
    else run("UPDATE reminders SET due_at = ?, snoozed_until = NULL, all_day = ?, is_example = 0, updated_at = ? WHERE id = ?", target.getTime(), item.allDay || item.dueAt === null ? 1 : 0, now, item.id);
  });

/** Just before today began: a plan for a whole day stands on midnight and still has all of its day. */
const beforeToday = (now: number): number => startOfDay(now).getTime() - 1;
/** The next date of a repeating plan. */
const moveOn = ({ id, dueAt, repeat, anchorDay }: Reminder, from: number): void => {
  if (dueAt === null || repeat === null) return;
  const after = Math.max(dueAt, from);
  run("UPDATE reminders SET due_at = ?, anchor_day = ?, snoozed_until = NULL WHERE id = ?", nextOccurrence(dueAt, repeat, after, anchorDay), anchorOf(dueAt, anchorDay), id);
};
/** A repeating item leaves a finished copy in the history and moves on to its next date. */
export const markDone = (item: Reminder, now: number): void =>
  write(() => {
    if (item.repeat === null || item.dueAt === null) {
      run("UPDATE reminders SET done_at = ?, updated_at = ? WHERE id = ?", now, now, item.id);
      return;
    }
    createReminder({ title: item.title, kind: item.kind, dueAt: item.dueAt, allDay: item.allDay, repeat: null, noteId: item.noteId, doneAt: now });
    moveOn(item, item.allDay ? beforeToday(now) : now);
    run("UPDATE reminders SET updated_at = ? WHERE id = ?", now, item.id);
  });
export const markOpen = (id: string): void => write(() => { run("UPDATE reminders SET done_at = NULL, updated_at = ? WHERE id = ?", Date.now(), id); });
export const countDoneOn = (from: number, to: number): number =>
  first<{ n: number }>("SELECT count(*) AS n FROM reminders WHERE done_at >= ? AND done_at < ?", from, to)?.n ?? 0;
/** Nobody ticks an event, so a repeating one moves to its next date by itself. */
export const rollEvents = (now: number): void => {
  const past = listAllReminders().filter((item) => item.repeat !== null && item.dueAt !== null && isPast(item, now));
  if (past.length === 0) return;
  write(() => past.forEach((item) => moveOn(item, beforeToday(now))));
};

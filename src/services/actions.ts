import { randomUUID } from "expo-crypto";
import { write } from "@/db/client";
import { createFolder, deleteFolder, getFolder, listFolders, updateFolder } from "@/db/folders";
import { madePlans, recordBatch, type FolderEdit } from "@/db/mirror";
import { cleanTag, getNote, listNotes, listTags, setTags, trashNote, updateNote, type Note } from "@/db/notes";
import { isSameTag } from "@/lib/tags";
import { createReminder, deleteReminder, getReminder, listForNote, snoozeReminder, updateReminder, type Reminder } from "@/db/reminders";
import { getSettings } from "@/db/settings";
import type { Action } from "@/lib/actions";
import { DAY, isSameDay } from "@/lib/dates";
import { newPlans, type Known } from "@/lib/new-plans";
import type { MirrorEdit } from "./contract";

const MAX_TITLE = 200;
const MAX_TEXT = 100_000;
const MAX_TAGS = 10;
const YEARS = 20 * 366 * DAY;

/**
 * The one place where actions of a model touch the notes. Each is checked against what is in the database now; a bad one is left out, the others are written.
 * All of them are one batch, see `undoBatch`. Returns its id, or null when nothing changed. `batchId`: they join a batch that is already there.
 */
export const runActions = (actions: readonly Action[], batchId: string = randomUUID()): string | null =>
  write(() => {
    const before = new Map<string, Note>();
    const plans = new Map<string, PlanEdit[]>();
    const quotes: Record<string, string> = {};
    const dropped: string[] = [];
    const remember = (noteId: string, edit: PlanEdit): void => { plans.set(noteId, [...(plans.get(noteId) ?? []), edit]); };
    const folders: FolderEdit[] = [];
    /** The note as it is now, remembered as it was before the first action. */
    const open = (id: string): Note | null => {
      const note = getNote(id);
      if (note === null || note.deletedAt !== null) return null;
      if (!before.has(id)) before.set(id, note);
      return note;
    };
    const isNameFree = (name: string, own?: string): boolean => name !== "" && name.length <= 60 && listFolders().every((folder) => folder.id === own || folder.name.toLowerCase() !== name.toLowerCase());
    const mergeTags = (from: string, to: string): void => {
      if (from === "" || to === "" || isSameTag(from, to)) return;
      for (const { id } of listNotes({ tag: listTags().find(({ tag }) => isSameTag(tag, from))?.tag ?? from, limit: 100_000 })) {
        const note = open(id);
        if (note !== null) setTags(id, note.tags.map((tag) => (isSameTag(tag, from) ? to : tag)));
      }
    };
    const act = (action: Action): void => {
      if (action.type === "merge_tags") return mergeTags(cleanTag(action.from), cleanTag(action.to));
      if (action.type === "add_folder") {
        const name = action.name.trim();
        if (!isNameFree(name) || getFolder(action.folderId) !== null) return;
        createFolder({ id: action.folderId, name, icon: action.icon, color: action.color });
        folders.push({ id: action.folderId, before: null, after: name });
        return;
      }
      if (action.type === "remove_folder") {
        const folder = getFolder(action.folderId);
        if (folder === null || folder.count > 0) return;
        deleteFolder(folder.id);
        folders.push({ id: folder.id, removed: folder });
        return;
      }
      if (action.type === "rename_folder") {
        const folder = getFolder(action.folderId);
        const name = action.name.trim();
        if (folder === null || name === folder.name || !isNameFree(name, folder.id)) return;
        updateFolder(folder.id, { name, icon: folder.icon, color: folder.color });
        folders.push({ id: folder.id, before: folder.name, after: name });
        return;
      }
      const note = open(action.noteId);
      if (note === null) return;
      if (action.type === "set_title" || action.type === "set_clean_text") {
        const text = action.text.trim();
        const isTitle = action.type === "set_title";
        if (text === "" || text.length > (isTitle ? MAX_TITLE : MAX_TEXT)) return;
        return updateNote(note.id, isTitle ? { title: text } : { body: text });
      }
      if (action.type === "set_folder") return getFolder(action.folderId) === null ? undefined : updateNote(note.id, { folderId: action.folderId, placedBy: action.isAsked === true ? "person" : action.isWeak === true ? "rules" : "model" });
      if (action.type === "add_tags") return setTags(note.id, [...note.tags, ...action.tags].slice(0, Math.max(note.tags.length, MAX_TAGS)));
      if (action.type === "trash_note") return trashNote(note.id);
      if (action.type === "fill_plan") {
        const plan = getReminder(action.planId);
        if (plan?.noteId === note.id && fillPlan(plan, action)) remember(note.id, { id: plan.id, before: plan });
        return;
      }
      if (action.type === "drop_plan") {
        if (getReminder(action.planId)?.noteId !== note.id) return;
        deleteReminder(action.planId);
        dropped.push(action.planId);
        return;
      }
      if (action.type === "move_plan") {
        const plan = getReminder(action.planId);
        const { dueAt, allDay, repeat } = action;
        if (plan?.noteId !== note.id || plan.doneAt !== null || !(Math.abs(dueAt - Date.now()) < YEARS)) return;
        if (action.isOnce === true) snoozeReminder(plan.id, allDay ? new Date(dueAt).setHours(getSettings().allDayHour, 0, 0, 0) : dueAt);
        else updateReminder(plan.id, { ...plan, dueAt, allDay, repeat, kind: plan.kind === "event" ? "event" : allDay ? "task" : "reminder", snoozedUntil: null });
        if (action.quote !== undefined) quotes[plan.id] = action.quote;
        return remember(note.id, { id: plan.id, before: plan });
      }
      const title = action.title.trim();
      if (title === "" || title.length > MAX_TITLE || (action.dueAt !== null && !(Math.abs(action.dueAt - Date.now()) < YEARS))) return;
      const { dueAt, allDay, repeat } = action;
      if (newPlans([{ title, dueAt, repeat, quote: action.quote }], knownPlans(note.id)).length === 0) return;
      const shared = { noteId: note.id, title, dueAt, allDay, repeat };
      const id = action.type === "add_event" ? createReminder({ ...shared, kind: "event", minutes: action.minutes, place: action.place.trim(), lead: action.lead }) : createReminder({ ...shared, kind: dueAt === null || allDay ? "task" : "reminder" });
      if (action.quote !== undefined) quotes[id] = action.quote;
      remember(note.id, { id, before: null });
    };
    actions.forEach(act);
    return recordBatch(batchId, [...before.values()].map((old) => ({ title: getNote(old.id)?.title ?? "", edits: editsOf(old, plans.get(old.id) ?? []), quotes, dropped })), folders);
  });

/** The plans of a note, each with what it was when Kapka made it. */
export const knownPlans = (noteId: string): (Reminder & Known)[] => {
  const made = madePlans(noteId);
  return listForNote(noteId).map((plan) => ({ ...plan, was: made.get(plan.id) }));
};

/** Plans that the person has thrown away: the same words in the note are only offered again. */
export const gonePlans = (noteId: string): Known[] => {
  const left = new Set(listForNote(noteId).map(({ id }) => id));
  return [...madePlans(noteId, true)].filter(([id]) => !left.has(id)).flatMap(([, was]) => was);
};

/** A model never moves or renames a plan: it gives a date to one without, an hour to a day, and what else is empty. False when there was nothing to fill. */
const fillPlan = (plan: Reminder, { kind, dueAt, allDay, repeat, minutes, place }: Extract<Action, { type: "fill_plan" }>): boolean => {
  const takesDate = dueAt !== null && Math.abs(dueAt - Date.now()) < YEARS && (plan.dueAt === null || (plan.allDay && !allDay && isSameDay(plan.dueAt, dueAt)));
  const date = takesDate ? { dueAt, allDay, repeat: plan.repeat ?? repeat } : { dueAt: plan.dueAt, allDay: plan.allDay, repeat: plan.repeat };
  const isEvent = plan.kind === "event" || (kind === "event" && date.dueAt !== null);
  const filled = {
    ...date, noteId: plan.noteId, title: plan.title, kind: isEvent ? "event" as const : takesDate ? (allDay ? "task" as const : "reminder" as const) : plan.kind,
    minutes: plan.minutes ?? minutes, place: plan.place === "" ? place.trim() : plan.place,
    lead: plan.lead,
  };
  const isSame = filled.dueAt === plan.dueAt && filled.allDay === plan.allDay && filled.repeat === plan.repeat && filled.kind === plan.kind && filled.minutes === plan.minutes && filled.place === plan.place;
  if (!isSame) updateReminder(plan.id, filled);
  return !isSame;
};

type PlanEdit = { id: string; before: Reminder | null };
/** Everything the person can change in a plan: a plan that differs in any of it is theirs, and Undo leaves it. */
const planFields = ({ title, dueAt, allDay, repeat, doneAt, noteId, kind, minutes, place, lead, snoozedUntil }: Reminder) => ({ title, dueAt, allDay, repeat, doneAt, noteId, kind, minutes, place, lead, snoozedUntil });
const FIELDS = ["title", "body", "folderId", "tags", "placedBy", "deletedAt"] as const;
/** What became of a note: the fields that differ and the plans made or filled for it. */
const editsOf = (old: Note, plans: PlanEdit[]): MirrorEdit[] => {
  const now = getNote(old.id);
  if (now === null) return [];
  // Who placed the note goes with its folder even when it is the same one: without it an undo takes the old folder for the choice of the person.
  const changed = FIELDS.filter((field) => JSON.stringify(old[field]) !== JSON.stringify(now[field]) || (field === "placedBy" && old.folderId !== now.folderId));
  const pick = (note: Note) => Object.fromEntries(changed.map((field) => [field, note[field]]));
  return [
    ...(changed.length === 0 ? [] : [{ type: "note" as const, id: old.id, before: pick(old), after: pick(now) }]),
    ...plans.flatMap(({ id, before }) => {
      const plan = getReminder(id);
      return plan === null ? [] : [{ type: "plan" as const, id, before: before === null ? null : planFields(before), after: planFields(plan) }];
    }),
  ];
};

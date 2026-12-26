import {
  createCalendar, EntityTypes, ExpoCalendarReminder, getCalendars, getRemindersPermissions, requestRemindersPermissions, type ExpoCalendar,
} from "expo-calendar";
import { kvGet, kvSet } from "@/db/kv";
import { getNote } from "@/db/notes";
import { listAllReminders, type Reminder } from "@/db/reminders";
import { getSettings } from "@/db/settings";
import { adoptLeftover, BRAND, existing, markOf, recurrence, removeIfEmpty } from "./calendar";

type AppleReminder = Parameters<ExpoCalendar["createReminder"]>[0];
/** `old`: entries that a newer one has replaced and that still have to go. */
type Links = Record<string, { appleId: string; hash: string; old?: string[] }>;
const readLinks = (): Links => JSON.parse(kvGet("appleReminderLinks") ?? "{}") as Links;
const saveLinks = (links: Links): void => kvSet("appleReminderLinks", JSON.stringify(links));

export const remindersAllowed = async (): Promise<boolean> => (await getRemindersPermissions()).granted;
export const askReminders = async (): Promise<boolean> => (await requestRemindersPermissions()).granted;

/** True when Apple Reminders rings instead of Kapka. Without access to it Kapka must ring, or nobody would. */
export const appleRings = async (): Promise<boolean> => {
  const { remindersSync, whoRings } = getSettings();
  // The last mirroring failed: Kapka rings itself until the list is in order again.
  return remindersSync && whoRings === "apple" && kvGet("problem:appleReminders") === null && (await remindersAllowed());
};

const findList = async (): Promise<ExpoCalendar | null> => {
  const id = kvGet("appleListId");
  return id === null ? null : ((await getCalendars(EntityTypes.REMINDER)).find((list) => list.id === id) ?? null);
};
const ensureList = async (): Promise<ExpoCalendar> => {
  const found = await findList();
  if (found !== null) return found;
  const list = (await adoptLeftover(EntityTypes.REMINDER)) ?? await createCalendar({ title: "Kapka", name: "Kapka", color: BRAND, entityType: EntityTypes.REMINDER });
  kvSet("appleListId", list.id);
  saveLinks({});
  return list;
};

const toApple = (item: Reminder, isRinging: boolean): AppleReminder => {
  const note = item.noteId === null ? null : getNote(item.noteId);
  const at = item.repeat === null ? (item.snoozedUntil ?? item.dueAt) : item.dueAt;
  const isTimed = at !== null && (!item.allDay || at === item.snoozedUntil);
  return {
    // WHY both: Reminders never shows the url field of an item, so the link back stands in the notes. The url says that the entry is Kapka's.
    url: markOf(note?.id),
    title: item.title,
    completed: item.doneAt !== null,
    ...(note === null ? {} : { notes: `${note.title}\nkapka://note/${note.id.slice(0, 8)}`.trim() }),
    ...(at === null ? {} : {
      startDate: new Date(at), dueDate: new Date(at), allDay: !isTimed,
      recurrenceRule: item.doneAt === null ? recurrence(item) : null,
      alarms: isRinging && isTimed && item.doneAt === null ? [{ absoluteDate: new Date(at).toISOString() }] : [],
    }),
  };
};
/** Removes what a newer entry has replaced, and with `isAll` the plan itself. What fails is left in the links for the next time. */
const clear = async (links: Links, id: string, isAll: boolean): Promise<void> => {
  const link = links[id];
  if (link === undefined) return;
  for (const appleId of link.old ?? []) {
    await (await existing(ExpoCalendarReminder.get(appleId)))?.delete();
    link.old = link.old?.filter((other) => other !== appleId);
    saveLinks(links);
  }
  if (!isAll) return;
  await (await existing(ExpoCalendarReminder.get(link.appleId)))?.delete();
  delete links[id];
  saveLinks(links);
};

/** Mirrors every plan that is not an event into the "Kapka" list of Apple Reminders, one way. */
export const syncAppleReminders = async (): Promise<void> => {
  if (!getSettings().remindersSync || !(await remindersAllowed())) return;
  const list = await ensureList();
  const links = readLinks();
  const isRinging = getSettings().whoRings === "apple";
  const wanted = listAllReminders().filter((item) => !item.isExample && item.kind !== "event" && (item.noteId === null || getNote(item.noteId)?.deletedAt == null));
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>) => work().catch((error: unknown) => { failures.push(error); });
  for (const item of wanted) {
    const apple = toApple(item, isRinging);
    const hash = JSON.stringify(apple);
    const known = links[item.id];
    // A finished plan that never reached the list does not need to appear there.
    if (known === undefined && item.doneAt !== null) continue;
    await attempt(async () => {
      if (known?.hash === hash) return clear(links, item.id, false);
      // A changed plan is written anew: clearing single fields (no date, no repeat) is where an update in place goes wrong.
      const { id: appleId } = await list.createReminder(apple);
      if (appleId === undefined) throw new Error("Reminders gave no id");
      // Saved at once: a link lost to a failure or a closed app would leave a double in the list.
      links[item.id] = { appleId, hash, ...(known === undefined ? {} : { old: [...(known.old ?? []), known.appleId] }) };
      saveLinks(links);
      await clear(links, item.id, false);
    });
  }
  for (const id of Object.keys(links)) if (!wanted.some((item) => item.id === id)) await attempt(() => clear(links, id, true));
  if (failures.length > 0) throw failures[0];
};

/** Turning the mirror off takes away what Kapka put there. False when the list stays, because the person has something in it. */
export const removeAppleList = async (): Promise<boolean> => {
  if (!(await remindersAllowed())) return true;
  const list = await findList();
  const links = readLinks();
  if (list === null) saveLinks({});
  else for (const id of Object.keys(links)) await clear(links, id, true);
  return removeIfEmpty(list, EntityTypes.REMINDER);
};

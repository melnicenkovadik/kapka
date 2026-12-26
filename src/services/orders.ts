import { write } from "@/db/client";
import { createFolder, deleteFolder, getFolder, listFolders } from "@/db/folders";
import { kvGet, kvSet } from "@/db/kv";
import { cleanTag, getNote, setTags, updateNote, type Note } from "@/db/notes";
import { isSameTag } from "@/lib/tags";
import { queue } from "@/db/queue";
import { listForNote, updateReminder } from "@/db/reminders";
import { FOLDER_CHOICES, OWN_COLOR } from "@/features/default-folders";
import { i18n } from "@/i18n";
import { readOrders } from "@/lib/orders";

/**
 * What the person told Kapka to do with a note while saying it, done at once and without a model.
 * Kept on disk until it was seen: a note said to the widget has no screen after it, and a model that comes days later must know what was asked for.
 */
export type Order = {
  id: string; folderId: string | null; /** Made for this note. */ newName: string | null; /** Asked for, but there is no such folder. */ missing: string | null;
  tags: string[]; words: string; isLast: boolean; /** The text without the orders: what the hand of the person is judged by. */ rest: string; isList: boolean; isOn: boolean; isSeen?: boolean;
};
const orders = queue<Order>("orders");
export const orderOf = (id: string): Order | null => (orders.list().find((entry) => entry.id === id) as Order | undefined) ?? null;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const make = (name: string): string => {
  const ready = FOLDER_CHOICES.find(({ key }) => i18n().t(key).toLowerCase() === name.toLowerCase());
  return createFolder({ name: capital(name), icon: ready?.icon ?? "folder", color: ready?.color ?? OWN_COLOR });
};
const put = (note: Note, { folderId, tags }: Order, body: string): void => {
  updateNote(note.id, { ...(body === note.body ? {} : { body }), ...(folderId === null ? {} : { folderId, placedBy: "person" }) });
  if (tags.length > 0) setTags(note.id, [...note.tags, ...tags]);
};

/** Once for a note, before it is sorted. Only the words of a recording: a text that the person wrote or corrected is never changed. */
export const takeOrders = (id: string): void =>
  write(() => {
    const note = getNote(id);
    const said = note?.rawText.trim() ?? "";
    if (note === null || note.source !== "voice" || said === "" || !note.body.includes(said) || orderOf(id) !== null) return;
    const found = readOrders(said, listFolders());
    if (found === null) return;
    const { folder, rest, isLast, isList } = found;
    const words = found.words.split(". ").map(capital).join(". ");
    const order: Order = {
      id, words, isLast, isList, isOn: true, tags: found.tags.map(cleanTag).filter((tag) => !note.tags.some((own) => isSameTag(own, tag))), missing: folder?.is === "missing" ? folder.name : null,
      newName: folder?.is === "new" ? folder.name : null, folderId: folder?.is === "own" ? folder.id : folder?.is === "new" ? make(folder.name) : null, rest: note.body.replace(said, () => rest),
    };
    orders.put(order);
    put(note, order, order.rest);
    kvSet(USED, "1");
  });

const isEnded = (text: string): boolean => /[.!?…:]$/.test(text.trimEnd());
const withWords = (body: string, { words, isLast }: Order): string => {
  if (words === "") return body;
  const [first, last] = isLast ? [body.trim(), capital(words)] : [capital(words), body.trim()];
  return body.includes("\n") ? `${first}\n\n${last}` : `${first}${isEnded(first) ? "" : "."} ${last}`;
};
/** Takes the folder and the tags off and puts the words back: what looked like an order may have been a thing to do. Reminders stay, they have their own ticks. */
export const undoOrders = (id: string): void =>
  write(() => {
    const [note, order] = [getNote(id), orderOf(id)];
    if (note === null || order === null) return;
    const isThere = order.folderId !== null && note.folderId === order.folderId;
    updateNote(id, { body: withWords(note.body, order), ...(isThere ? { folderId: null, placedBy: "person" } : {}) });
    setTags(id, note.tags.filter((tag) => !order.tags.some((own) => isSameTag(own, tag))));
    if (order.newName !== null && order.folderId !== null && getFolder(order.folderId)?.count === 0) deleteFolder(order.folderId);
    orders.put({ ...order, isOn: false });
  });
export const redoOrders = (id: string): void =>
  write(() => {
    const [note, order] = [getNote(id), orderOf(id)];
    if (note === null || order === null) return;
    const again = { ...order, isOn: true, folderId: order.folderId !== null && getFolder(order.folderId) === null ? (order.newName === null ? null : make(order.newName)) : order.folderId };
    orders.put(again);
    // The words leave the text only from the place they were put back to; a text that was changed meanwhile keeps them.
    const words = capital(order.words);
    const body = note.body.trim();
    const bare = order.words === "" ? body : order.isLast ? (body.endsWith(words) ? body.slice(0, -words.length) : body) : body.startsWith(words) ? body.slice(words.length).replace(/^[.\s]+/, "") : body;
    put(note, again, bare.trim());
  });
/** "There is no folder X": the person says to make it. */
export const makeMissing = (id: string): void =>
  write(() => {
    const [note, order] = [getNote(id), orderOf(id)];
    if (note === null || order === null || order.missing === null) return;
    const folderId = make(order.missing);
    const found = readOrders(note.body, listFolders());
    const isRead = found?.folder?.is === "own" && found.folder.id === folderId;
    const made: Order = { ...order, folderId, newName: order.missing, missing: null, words: [order.words, isRead ? found.words : ""].filter((part) => part !== "").join(". "), isLast: isRead ? found.isLast : order.isLast };
    orders.put(made);
    put(note, made, isRead ? found.rest : note.body);
    if (!isRead) return;
    // The names that sorting gave to the note and its plans hold the same words.
    const without = (name: string): string => { const read = readOrders(name, listFolders()); return read?.folder?.is === "own" && read.folder.id === folderId ? read.rest : name; };
    updateNote(id, { title: without(note.title) });
    for (const plan of listForNote(id)) if (without(plan.title) !== plan.title) updateReminder(plan.id, { ...plan, title: without(plan.title) });
  });
/** The person has seen it and left. `isOver`: no model is still to come, so nobody asks what was said. */
export const closeOrder = (id: string, isOver: boolean): void => {
  const order = orderOf(id);
  if (order === null || (order.isSeen === true && !isOver)) return;
  if (isOver) orders.drop(id);
  else orders.put({ ...order, isSeen: true });
};

const USED = "ordersUsed";
const SHOWN = "orderHints";
const MAX_HINTS = 6;
/** Which pair of examples to show on the recording screen, or null when the person knows. */
export const nextHint = (): number | null => {
  const shown = Number(kvGet(SHOWN) ?? 0);
  return kvGet(USED) !== null || shown >= MAX_HINTS ? null : shown;
};
export const countHint = (): void => write(() => kvSet(SHOWN, String(Number(kvGet(SHOWN) ?? 0) + 1)));

import { randomUUID } from "expo-crypto";
import type { SQLiteBindValue } from "expo-sqlite";
import type { NoteSource } from "@/lib/types";
import { all, first, run, write } from "./client";
import { ftsQuery } from "./fts";
import { kvDelete, kvGet, kvSet } from "./kv";
import { queue } from "./queue";

export type SortState = "raw" | "sorting" | "sorted" | "failed";
/** Who put a note into its folder. `model`: one that is good at folders; what a weak one or the simple rules did may be done better. */
export type PlacedBy = "person" | "model" | "rules";
export type Note = {
  id: string; title: string; body: string; rawText: string; summary: string | null; folderId: string | null;
  pinned: boolean; color: string | null; source: NoteSource; audioFile: string | null; audioMs: number; sortState: SortState; engine: string | null;
  createdAt: number; updatedAt: number; deletedAt: number | null; tags: string[]; cover: string | null; openReminders: number;
  /** The nearest plan that is not done. */ nextPlan: { title: string; dueAt: number | null; allDay: boolean } | null;
  /** Made by the first-run tour. Editing one makes it an ordinary note. */
  isExample: boolean;
  placedBy: PlacedBy | null;
};
type NoteRow = {
  id: string; title: string; body: string; raw_text: string; summary: string | null; folder_id: string | null;
  pinned: number; color: string | null; source: NoteSource; audio_file: string | null; audio_ms: number; sort_state: SortState; engine: string | null;
  created_at: number; updated_at: number; deleted_at: number | null; tags: string | null; cover: string | null; open_reminders: number; next_plan: string | null; is_example: number; placed_by: PlacedBy | null;
};
export type NoteFilter = {
  query?: string; folderId?: string | "none"; tag?: string; source?: NoteSource; pinned?: boolean; hasReminder?: boolean; trash?: boolean; /** Pinned notes stay among the others. */ byDate?: boolean; limit?: number;
};

const SELECT = `SELECT n.*,
  (SELECT group_concat(tag, char(10)) FROM (SELECT tag FROM note_tags WHERE note_id = n.id ORDER BY tag)) AS tags,
  (SELECT file FROM images WHERE note_id = n.id ORDER BY created_at LIMIT 1) AS cover,
  (SELECT count(*) FROM reminders WHERE note_id = n.id AND done_at IS NULL) AS open_reminders,
  (SELECT json_object('title', title, 'dueAt', due_at, 'allDay', all_day) FROM reminders WHERE note_id = n.id AND done_at IS NULL ORDER BY due_at IS NULL, due_at, created_at LIMIT 1) AS next_plan
  FROM notes n`;

const toPlan = (json: string): Note["nextPlan"] => {
  // WHY: written by the query above, where SQLite has no booleans.
  const plan = JSON.parse(json) as { title: string; dueAt: number | null; allDay: number };
  return { ...plan, allDay: plan.allDay === 1 };
};
const toNote = (row: NoteRow): Note => ({
  id: row.id, title: row.title, body: row.body, rawText: row.raw_text, summary: row.summary, folderId: row.folder_id,
  pinned: row.pinned === 1, color: row.color, source: row.source, audioFile: row.audio_file, audioMs: row.audio_ms, sortState: row.sort_state, engine: row.engine,
  createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
  tags: row.tags === null ? [] : row.tags.split("\n"), cover: row.cover, openReminders: row.open_reminders, nextPlan: row.next_plan === null ? null : toPlan(row.next_plan), isExample: row.is_example === 1, placedBy: row.placed_by,
});

export const listNotes = (filter: NoteFilter = {}): Note[] => {
  const where = [filter.trash === true ? "n.deleted_at IS NOT NULL" : "n.deleted_at IS NULL"];
  const params: SQLiteBindValue[] = [];
  const add = (sql: string, ...values: SQLiteBindValue[]) => {
    where.push(sql);
    params.push(...values);
  };
  if (filter.query !== undefined && filter.query.trim() !== "") {
    const match = ftsQuery(filter.query);
    if (match === null) return [];
    add("n.id IN (SELECT note_id FROM notes_fts WHERE notes_fts MATCH ?)", match);
  }
  if (filter.folderId === "none") add("n.folder_id IS NULL");
  else if (filter.folderId !== undefined) add("n.folder_id = ?", filter.folderId);
  if (filter.tag !== undefined) add("n.id IN (SELECT note_id FROM note_tags WHERE tag = ?)", filter.tag);
  if (filter.source !== undefined) add("n.source = ?", filter.source);
  if (filter.pinned === true) add("n.pinned = 1");
  if (filter.hasReminder === true) add("EXISTS (SELECT 1 FROM reminders r WHERE r.note_id = n.id AND r.done_at IS NULL)");
  const order = filter.trash === true ? "n.deleted_at DESC" : filter.byDate === true ? "n.created_at DESC" : "n.pinned DESC, n.created_at DESC";
  return all<NoteRow>(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${filter.limit ?? 1000}`, ...params).map(toNote);
};
export const getNote = (id: string): Note | null => {
  const row = first<NoteRow>(`${SELECT} WHERE n.id = ?`, id);
  return row === null ? null : toNote(row);
};
export const findNoteId = (start: string): string | null => first<{ id: string }>("SELECT id FROM notes WHERE substr(id, 1, 8) = ?", start)?.id ?? null;
export const countNotes = (): number => first<{ n: number }>("SELECT count(*) AS n FROM notes WHERE deleted_at IS NULL")?.n ?? 0;
export const countLoose = (): number => first<{ n: number }>("SELECT count(*) AS n FROM notes WHERE deleted_at IS NULL AND folder_id IS NULL")?.n ?? 0;
/** The two latest notes of a folder, or of no folder: what a tile shows. A note without a title shows its first words. */
export const latestTitles = (folderId: string | null): string[] =>
  all<{ title: string; body: string }>("SELECT title, substr(body, 1, 80) AS body FROM notes WHERE deleted_at IS NULL AND folder_id IS ? ORDER BY created_at DESC LIMIT 2", folderId)
    .map(({ title, body }) => title.trim() || body.replace(/^\s*(?:- \[[ x]\]|#+|-)\s*/i, "").split("\n")[0]?.trim() || "").filter((title) => title !== "");
/** What "Sort notes" would go through: outside folders, or where the simple rules have put it (see `isOpen` in services/tidy.ts). */
export const countOpen = (since = 0): number =>
  first<{ n: number }>("SELECT count(*) AS n FROM notes WHERE deleted_at IS NULL AND sort_state <> 'sorting' AND placed_by IS NOT 'person' AND (folder_id IS NULL OR placed_by IS NOT 'model') AND (trim(title) <> '' OR trim(body) <> '') AND created_at >= ?", since)?.n ?? 0;
export const countTrash = (): number => first<{ n: number }>("SELECT count(*) AS n FROM notes WHERE deleted_at IS NOT NULL")?.n ?? 0;
export const listTags = (): { tag: string; count: number }[] =>
  all("SELECT t.tag, count(*) AS count FROM note_tags t JOIN notes n ON n.id = t.note_id WHERE n.deleted_at IS NULL GROUP BY t.tag ORDER BY count DESC, t.tag");

/** The search copy of a note. */
export const reindex = (id: string): void => {
  run("DELETE FROM notes_fts WHERE note_id = ?", id);
  run(`INSERT INTO notes_fts (note_id, title, body, tags, ocr)
    SELECT n.id, n.title, n.body || ' ' || n.raw_text,
      coalesce((SELECT group_concat(tag, ' ') FROM note_tags WHERE note_id = n.id), ''),
      coalesce((SELECT group_concat(ocr_text, ' ') FROM images WHERE note_id = n.id), '')
    FROM notes n WHERE n.id = ?`, id);
};

/** WHY: a folder can be deleted while a note is being written or sorted. The note must be saved all the same, only without the folder. */
const existing = (folderId: string | null): string | null => (folderId === null ? null : (first<{ id: string }>("SELECT id FROM folders WHERE id = ?", folderId)?.id ?? null));

export type NewNote = {
  id?: string; title?: string; body: string; rawText?: string; source: NoteSource; folderId?: string | null; audioFile?: string | null; audioMs?: number; createdAt?: number; pinned?: boolean; sortState?: SortState;
};
export const createNote = (input: NewNote): string =>
  write(() => {
    const id = input.id ?? randomUUID();
    const at = input.createdAt ?? Date.now();
    run(`INSERT INTO notes (id, title, body, raw_text, folder_id, source, audio_file, audio_ms, pinned, sort_state, created_at, updated_at, placed_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, input.title ?? "", input.body, input.rawText ?? input.body, existing(input.folderId ?? null), input.source,
      input.audioFile ?? null, input.audioMs ?? 0, input.pinned === true ? 1 : 0, input.sortState ?? "raw", at, at, existing(input.folderId ?? null) === null ? null : "person");
    reindex(id);
    return id;
  });

export type NotePatch = Partial<Pick<Note, "title" | "body" | "rawText" | "summary" | "folderId" | "pinned" | "color" | "sortState" | "engine" | "audioFile" | "audioMs" | "placedBy">>;
const COLUMNS: Record<keyof NotePatch, string> = {
  title: "title", body: "body", rawText: "raw_text", summary: "summary", folderId: "folder_id", pinned: "pinned", color: "color", sortState: "sort_state", engine: "engine", audioFile: "audio_file", audioMs: "audio_ms", placedBy: "placed_by",
};
/** A new folder without `placedBy` is the choice of the person: every other way says who it was. */
export const updateNote = (id: string, changes: NotePatch): void =>
  write(() => {
    const patch: NotePatch = changes.folderId === undefined || changes.placedBy !== undefined ? changes : { ...changes, placedBy: "person" };
    const keys = (Object.keys(patch) as (keyof NotePatch)[]).filter((key) => patch[key] !== undefined);
    if (keys.length === 0) return;
    const values = keys.map((key): SQLiteBindValue => {
      const value = key === "folderId" ? existing(patch.folderId ?? null) : patch[key];
      return typeof value === "boolean" ? Number(value) : (value ?? null);
    });
    // Pinning or sorting is not an edit: only new content moves the "edited" date.
    const touched = keys.some((key) => key === "title" || key === "body");
    run(`UPDATE notes SET ${keys.map((key) => `${COLUMNS[key]} = ?`).join(", ")}${touched ? ", updated_at = ?" : ""} WHERE id = ?`,
      ...values, ...(touched ? [Date.now()] : []), id);
    if (touched || keys.includes("folderId")) makeOwn(id);
    reindex(id);
  });

/** For every change of the text that is not made by the hand of the person: it is written only over the text it was made from. False when that text is gone. */
export const swapBody = (id: string, was: string, now: string): boolean =>
  write(() => {
    if (getNote(id)?.body !== was) return false;
    updateNote(id, { body: now });
    kvSet(replacedKey(id), was);
    return true;
  });
const replacedKey = (id: string): string => `replaced:${id}`;
/** What the last such change has taken the place of. WHY on the disk: "Undo" lives as long as the app is open, and a summary leaves nothing of a long note. */
export const replacedBody = (id: string): string | null => kvGet(replacedKey(id));

/** An example that the person has worked on is theirs from then on. */
export const makeOwn = (id: string): void => { run("UPDATE notes SET is_example = 0 WHERE id = ?", id); };

export const cleanTag = (tag: string): string => tag.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 30);
/** "Arbeit" and "arbeit" are one tag, written the way it was written first. WHY not in SQL: SQLite knows small letters of the Latin alphabet only. */
export const writeTags = (id: string, tags: readonly string[]): void => {
  const used = new Map<string, string>();
  all<{ tag: string }>("SELECT tag FROM note_tags GROUP BY tag ORDER BY min(rowid)").forEach(({ tag }) => { if (!used.has(tag.toLowerCase())) used.set(tag.toLowerCase(), tag); });
  run("DELETE FROM note_tags WHERE note_id = ?", id);
  for (const tag of tags.map(cleanTag).filter((name) => name !== "")) {
    const low = tag.toLowerCase();
    if (!used.has(low)) used.set(low, tag);
    run("INSERT OR IGNORE INTO note_tags (note_id, tag) VALUES (?, ?)", id, used.get(low) ?? tag);
  }
};
export const setTags = (id: string, tags: string[]): void =>
  write(() => {
    writeTags(id, tags);
    makeOwn(id);
    reindex(id);
  });

export const trashNote = (id: string): void => write(() => { run("UPDATE notes SET deleted_at = ? WHERE id = ?", Date.now(), id); });
export const restoreNote = (id: string): void => write(() => { run("UPDATE notes SET deleted_at = NULL WHERE id = ?", id); });

/** Removes the rows and returns the media files that no note needs any more. */
export const purgeNotes = (ids: string[]): string[] =>
  write(() => ids.flatMap((id) => {
    const files = all<{ file: string }>("SELECT file FROM images WHERE note_id = ? UNION ALL SELECT audio_file FROM notes WHERE id = ? AND audio_file IS NOT NULL", id, id);
    run("DELETE FROM notes_fts WHERE note_id = ?", id);
    run("DELETE FROM reminders WHERE note_id = ? AND done_at IS NULL", id);
    run("DELETE FROM notes WHERE id = ?", id);
    // Words of the note are kept in these places too.
    kvDelete(replacedKey(id));
    queue("offers").drop(id);
    return files.map((row) => row.file);
  }));
export const expiredTrash = (before: number): string[] => all<{ id: string }>("SELECT id FROM notes WHERE deleted_at < ?", before).map((row) => row.id);
/** A sort interrupted by closing the app must not spin forever. */
/** Every kept file, also of notes in the bin: they take space until the bin is emptied. */
export const countMedia = (): { recordings: number; images: number } =>
  first("SELECT (SELECT count(*) FROM notes WHERE audio_file IS NOT NULL) AS recordings, (SELECT count(*) FROM images) AS images") ?? { recordings: 0, images: 0 };
export const countOwnNotes = (): number => first<{ n: number }>("SELECT count(*) AS n FROM notes WHERE is_example = 0 AND deleted_at IS NULL")?.n ?? 0;
export const resetStuckSorting = (): void => write(() => { run("UPDATE notes SET sort_state = CASE WHEN engine IS NULL THEN 'raw' ELSE 'sorted' END WHERE sort_state = 'sorting'"); });

export type NoteImage = { id: string; noteId: string; file: string; width: number; height: number; ocrText: string; createdAt: number };
type ImageRow = { id: string; note_id: string; file: string; width: number; height: number; ocr_text: string; created_at: number };
const toImage = (row: ImageRow): NoteImage => ({ id: row.id, noteId: row.note_id, file: row.file, width: row.width, height: row.height, ocrText: row.ocr_text, createdAt: row.created_at });

export const listImages = (noteId?: string): NoteImage[] =>
  (noteId === undefined
    ? all<ImageRow>("SELECT i.* FROM images i JOIN notes n ON n.id = i.note_id WHERE n.deleted_at IS NULL ORDER BY i.created_at DESC")
    : all<ImageRow>("SELECT * FROM images WHERE note_id = ? ORDER BY created_at", noteId)).map(toImage);
export const addImage = (input: { noteId: string; file: string; width: number; height: number }): string =>
  write(() => {
    const id = randomUUID();
    run("INSERT INTO images (id, note_id, file, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?)", id, input.noteId, input.file, input.width, input.height, Date.now());
    makeOwn(input.noteId);
    return id;
  });
export const setImageText = (id: string, noteId: string, text: string): void =>
  write(() => {
    run("UPDATE images SET ocr_text = ? WHERE id = ?", text, id);
    reindex(noteId);
  });
export const deleteImage = (image: NoteImage): void =>
  write(() => {
    run("DELETE FROM images WHERE id = ?", image.id);
    reindex(image.noteId);
  });

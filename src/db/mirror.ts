import type { SQLiteBindValue } from "expo-sqlite";
import { mirrorFolderSchema, mirrorNoteSchema, mirrorPlanSchema, type MirrorChange, type MirrorEdit, type MirrorFolder, type MirrorNote, type MirrorPlan, type MirrorSyncRequest } from "@/services/contract";
import { recordKey, splitChanges, undoSteps } from "@/services/mirror-rules";
import { randomUUID } from "expo-crypto";
import { DAY } from "@/lib/dates";
import { withoutMarks } from "@/lib/unsure-hours";
import type { Repeat } from "@/lib/types";
import { all, first, run, write } from "./client";
import { kvGet, kvSet } from "./kv";
import { deleteFolder, getFolder, restoreFolder, type Folder } from "./folders";
import { getNote, purgeNotes, reindex, writeTags, type Note } from "./notes";
import { getReminder, type Reminder } from "./reminders";

/**
 * The database side of the copy that assistants work with. Triggers fill `mirror_dirty` (see migrations.ts), so no screen has to think about it.
 * Rules of the exchange: Server/API.md, "Mirror for assistants".
 */
type Kind = "folder" | "note" | "plan";
type Dirty = { seq: number; type: Kind; id: string };
const MAX_RECORDS = 2000;
/** In letters. The server takes 4 MB, and a letter is at most three bytes. */
const MAX_LETTERS = 1_000_000;
export type Part = Required<Pick<MirrorSyncRequest, "folders" | "notes" | "plans" | "deleted" | "acks" | "more">>;

export const markEverything = (): void =>
  write(() => {
    run("DELETE FROM mirror_dirty");
    run("INSERT INTO mirror_dirty (type, id) SELECT 'folder', id FROM folders UNION ALL SELECT 'note', id FROM notes WHERE is_example = 0 UNION ALL SELECT 'plan', id FROM reminders WHERE is_example = 0");
  });
export const forgetUnsent = (): void => write(() => { run("DELETE FROM mirror_dirty"); run("UPDATE mirror_changes SET acked = 1"); });
export const hasUnsent = (): boolean => first("SELECT 1 FROM mirror_dirty UNION ALL SELECT 1 FROM mirror_changes WHERE acked = 0 LIMIT 1") !== null;

const noteRecord = (id: string): MirrorNote | null => {
  const note = getNote(id);
  if (note === null || note.isExample) return null;
  const images = first<{ n: number }>("SELECT count(*) AS n FROM images WHERE note_id = ?", id)?.n ?? 0;
  const { title, body, folderId, tags, pinned, deletedAt, createdAt, updatedAt } = note;
  return mirrorNoteSchema.safeParse({ id, title, body, folderId, tags, pinned, deletedAt, createdAt, updatedAt, hasAudio: note.audioFile !== null, images }).data ?? null;
};
const planRecord = (id: string): MirrorPlan | null => {
  const plan = getReminder(id);
  return plan === null || plan.isExample ? null : (mirrorPlanSchema.safeParse(plan).data ?? null);
};
const folderRecord = (id: string): MirrorFolder | null => mirrorFolderSchema.safeParse(getFolder(id)).data ?? null;

/** The next records to send, and what to forget once the server has them. */
export const nextPart = (): { part: Part; sent: number[]; acked: string[] } => {
  const part: Part = { folders: [], notes: [], plans: [], deleted: [], acks: [], more: false };
  const sent: number[] = [];
  let letters = 0;
  for (const { seq, type, id } of all<Dirty>("SELECT seq, type, id FROM mirror_dirty ORDER BY seq LIMIT ?", MAX_RECORDS + 1)) {
    const record = type === "folder" ? folderRecord(id) : type === "note" ? noteRecord(id) : planRecord(id);
    letters += JSON.stringify(record).length;
    if (sent.length === MAX_RECORDS || (sent.length > 0 && letters > MAX_LETTERS)) {
      part.more = true;
      break;
    }
    // Gone, an example of the tour, or too long for the server: assistants must not see an old copy of it either.
    if (record === null) part.deleted.push({ type, id });
    else if (type === "folder") part.folders.push(record as MirrorFolder);
    else if (type === "note") part.notes.push(record as MirrorNote);
    else part.plans.push(record as MirrorPlan);
    sent.push(seq);
  }
  part.acks = all<{ id: string; status: string }>("SELECT id, status FROM mirror_changes WHERE acked = 0 ORDER BY seq LIMIT ?", MAX_RECORDS)
    .map(({ id, status }) => ({ changeId: id, status: status === "skipped" ? "skipped" : "applied" }));
  return { part, sent, acked: part.acks.map(({ changeId }) => changeId) };
};

const orNull = (table: "folders" | "notes" | "reminders", id: string | null | undefined): string | null =>
  id == null || first(`SELECT 1 FROM ${table} WHERE id = ?`, id) === null ? null : id;
const set = (table: "notes" | "reminders", id: string, fields: Record<string, SQLiteBindValue | undefined>): void => {
  const columns = Object.entries(fields).flatMap(([column, value]) => (value === undefined ? [] : [{ column, value }]));
  run(`UPDATE ${table} SET ${columns.map(({ column }) => `${column} = ?`).join(", ")} WHERE id = ?`, ...columns.map(({ value }) => value), id);
};
const flag = (value: boolean | undefined): number | undefined => (value === undefined ? undefined : Number(value));

/** Writes one side of an edit. `isNew` makes the record first. */
const writeEdit = (edit: MirrorEdit, side: "before" | "after", at: number, isNew = false): void => {
  if (edit.type === "note") {
    // WHY: batches of Kapka itself also remember who had placed the note. A folder that an assistant gave was asked for by the person.
    const fields: (NonNullable<typeof edit.before> & Partial<Pick<Note, "placedBy">>) | null = edit[side];
    if (fields === null) return;
    const { folderId, placedBy = folderId === null ? null : "person" } = fields;
    if (isNew) run("INSERT OR IGNORE INTO notes (id, source, sort_state, raw_text, created_at, updated_at) VALUES (?, 'text', 'sorted', ?, ?, ?)", edit.id, fields.body ?? "", at, at);
    set("notes", edit.id, {
      title: fields.title, body: fields.body, folder_id: folderId === undefined ? undefined : orNull("folders", folderId), placed_by: folderId === undefined && fields.placedBy === undefined ? undefined : placedBy,
      pinned: flag(fields.pinned), deleted_at: fields.deletedAt, updated_at: at,
    });
    if (fields.tags !== undefined) writeTags(edit.id, fields.tags);
    reindex(edit.id);
    return;
  }
  const fields = edit[side];
  if (fields === null) return;
  // WHY: batches of Kapka itself also hold what assistants do not know about, see `planFields` in services/actions.ts.
  const own: typeof fields & Partial<Pick<Reminder, "minutes" | "place" | "lead">> = fields;
  if (isNew) run("INSERT OR IGNORE INTO reminders (id, kind, title, created_at, updated_at) VALUES (?, 'task', '', ?, ?)", edit.id, at, at);
  set("reminders", edit.id, {
    title: fields.title, kind: fields.kind, note_id: fields.noteId === undefined ? undefined : orNull("notes", fields.noteId), due_at: fields.dueAt,
    all_day: flag(fields.allDay), repeat: fields.repeat, snoozed_until: fields.snoozedUntil, done_at: fields.doneAt, updated_at: at,
    minutes: own.minutes, place: own.place, lead: own.lead,
  });
};

type Status = "applied" | "skipped" | "undone";
const statusOf = (id: string): Status | null => first<{ status: Status }>("SELECT status FROM mirror_changes WHERE id = ?", id)?.status ?? null;

/** The server has this part. `changes` came back with the answer; an edit made on the phone meanwhile wins over them. */
export const settle = ({ sent, acked }: { sent: number[]; acked: string[] }, changes: readonly MirrorChange[]): void =>
  write(() => {
    for (const seq of sent) run("DELETE FROM mirror_dirty WHERE seq = ?", seq);
    for (const id of acked) run("UPDATE mirror_changes SET acked = 1 WHERE id = ?", id);
    const known = new Map(changes.map(({ id }) => [id, statusOf(id)]));
    const dirty = all<Dirty>("SELECT type, id FROM mirror_dirty").map(recordKey);
    const refused = new Set(changes.map(({ id }) => id).filter((id) => known.get(id) === "skipped"));
    const waiting = changes.filter(({ id, status }) => status === "pending" && (known.get(id) === null || refused.has(id)));
    const apply = new Set(splitChanges(waiting, dirty, refused).apply.map(({ id }) => id));
    for (const change of changes) {
      // An answer to it was lost on the way: say it again.
      if (known.get(change.id) !== null) {
        run("UPDATE mirror_changes SET acked = 0 WHERE id = ?", change.id);
        continue;
      }
      const isApplied = apply.has(change.id);
      if (isApplied) {
        for (const edit of change.edits) {
          writeEdit(edit, "after", change.at, edit.before === null);
          // The server knows this already. Nothing unsent is lost: such records are never applied.
          run("DELETE FROM mirror_dirty WHERE type = ? AND id = ?", edit.type, edit.id);
        }
      }
      run("INSERT INTO mirror_changes (id, batch_id, assistant, summary, at, status, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
        change.id, change.batchId, change.assistant, change.summary, change.at, isApplied ? "applied" : "skipped", JSON.stringify(change));
    }
  });

/** A folder that Kapka made (`before` is null), renamed or removed. Assistants cannot do this, so the contract has no such edit. */
export type FolderEdit = { id: string; before: string | null; after: string } | { id: string; removed: Folder };
/** `quotes`: the words of the note that each new plan was read from. */
type LocalChange = Omit<MirrorChange, "status"> & { folders?: FolderEdit[]; quotes?: Record<string, string>; /** Plans that Kapka itself took away again: a better text took the place of the one they were read from. */ dropped?: string[] };
/** Batches of Kapka itself have no assistant. They wait beside the others only to be taken back. */
const OWN = "";
const KEEP = 30 * DAY;
export const recordBatch = (batchId: string, notes: { title: string; edits: MirrorEdit[]; quotes?: Record<string, string>; dropped?: string[] }[], folders: FolderEdit[]): string | null => {
  const at = Date.now();
  const changes = [...notes.filter(({ edits, dropped = [] }) => edits.length > 0 || dropped.length > 0), ...(folders.length > 0 ? [{ title: "", edits: [], folders }] : [])];
  if (changes.length === 0) return null;
  run("DELETE FROM mirror_changes WHERE assistant = ? AND at < ?", OWN, at - KEEP);
  for (const { title, ...change } of changes) {
    const id = randomUUID();
    run("INSERT INTO mirror_changes (id, batch_id, assistant, summary, at, status, acked, json) VALUES (?, ?, ?, ?, ?, 'applied', 1, ?)",
      id, batchId, OWN, title, at, JSON.stringify({ id, batchId, assistant: OWN, tool: "kapka", summary: title, at, ...change } satisfies LocalChange));
  }
  return batchId;
};
const undoFolder = (edit: FolderEdit): void => {
  if ("removed" in edit) return restoreFolder(edit.removed);
  const { id, before, after } = edit;
  const folder = getFolder(id);
  // Renamed again, or already has notes of the person: it is theirs now.
  if (folder === null || folder.name !== after || (before === null && folder.count > 0)) return;
  if (before === null) deleteFolder(id);
  else run("UPDATE folders SET name = ? WHERE id = ?", before, id);
};

/** Kapka made this folder, not the person. */
export const isMadeByKapka = (folderId: string): boolean => first("SELECT 1 FROM mirror_changes WHERE assistant = ? AND status = 'applied' AND json LIKE ?", OWN, `%{"id":"${folderId}","before":null,%`) !== null;

/** One action of an assistant, as the screen shows it. */
export type AssistantChange = { id: string; summary: string; at: number; status: Status; /** What to open: the note, or the plan when there is no note. */ record: { type: "note" | "plan"; id: string } | null };
export type Batch = { id: string; assistant: string; at: number; seq: number; changes: AssistantChange[] };
type ChangeRow = { seq: number; id: string; batch_id: string; assistant: string; summary: string; at: number; status: Status; json: string };
const COLUMNS = "seq, id, batch_id, assistant, summary, at, status, json";
const toBatches = (rows: ChangeRow[]): Batch[] => {
  const batches = new Map<string, Batch>();
  for (const row of rows) {
    const batch = batches.get(row.batch_id) ?? { id: row.batch_id, assistant: row.assistant, at: 0, seq: 0, changes: [] };
    const { edits } = JSON.parse(row.json) as MirrorChange;
    const edit = edits.find(({ type }) => type === "note") ?? edits[0];
    const isHere = edit !== undefined && orNull(edit.type === "note" ? "notes" : "reminders", edit.id) !== null;
    batch.changes.push({ id: row.id, summary: row.summary, at: row.at, status: row.status, record: isHere ? { type: edit.type, id: edit.id } : null });
    batches.set(row.batch_id, { ...batch, at: Math.max(batch.at, row.at), seq: Math.max(batch.seq, row.seq) });
  }
  return [...batches.values()].sort((a, b) => b.seq - a.seq);
};
export const listBatches = (): Batch[] => toBatches(all<ChangeRow>(`SELECT ${COLUMNS} FROM mirror_changes WHERE assistant <> ? ORDER BY seq`, OWN));
export const getBatch = (id: string): Batch | null => toBatches(all<ChangeRow>(`SELECT ${COLUMNS} FROM mirror_changes WHERE batch_id = ? ORDER BY seq`, id))[0] ?? null;
export const isUndone = (batch: Batch): boolean => batch.changes.every(({ status }) => status === "undone");
const SEEN = "changesSeen";
/** What Home tells about: the newest batch that the person has not looked at. */
export const unseenBatch = (): Batch | null => {
  // What Kapka did itself is told where it happened.
  const batch = listBatches().find(({ assistant }) => assistant !== "");
  return batch !== undefined && batch.seq > Number(kvGet(SEEN) ?? 0) && batch.changes.some(({ status }) => status === "applied") ? batch : null;
};
export const markSeen = (batch: Batch): void => write(() => { if (batch.seq > Number(kvGet(SEEN) ?? 0)) kvSet(SEEN, String(batch.seq)); });
export const pruneChanges = (before: number): void => { run("DELETE FROM mirror_changes WHERE acked = 1 AND at < ?", before); };

/** Is the record still as the assistant left it? */
const isUntouched = (type: "note" | "plan", id: string, left: Record<string, unknown>, isNew: boolean, ownPlans: ReadonlySet<string>, mayBeGone: boolean): boolean => {
  const now = type === "note" ? getNote(id) : getReminder(id);
  if (now === null) return isNew && mayBeGone;
  const same = Object.entries(left).every(([field, value]) => {
    const current = (now as Record<string, unknown>)[field];
    if (field === "tags") return JSON.stringify([...(value as string[])].sort()) === JSON.stringify([...(current as string[])].sort());
    // A folder or a note that is not here became null when the change was written, and does so when it is deleted later.
    return current === value || (current === null && (field === "folderId" || field === "noteId") && orNull(field === "folderId" ? "folders" : "notes", value as string) === null);
  });
  if (!same || !isNew || type === "plan") return same;
  // A new note is removed on undo, so nothing the person has added to it may go with it.
  const note = getNote(id);
  return note?.audioFile === null && note.cover === null && all<{ id: string }>("SELECT id FROM reminders WHERE note_id = ?", id).every((plan) => ownPlans.has(plan.id));
};

type Left = { type: "note" | "plan"; id: string; left: Record<string, unknown>; isNew: boolean };
const readBatch = (batchId: string, only = "%") => {
  const changes = all<ChangeRow>(`SELECT ${COLUMNS} FROM mirror_changes WHERE batch_id = ? AND id LIKE ? AND status = 'applied' ORDER BY seq`, batchId, only).map((row) => JSON.parse(row.json) as LocalChange & Pick<MirrorChange, "status">);
  const records = new Map<string, Left>();
  for (const edit of changes.flatMap(({ edits }) => edits)) {
    const known = records.get(recordKey(edit));
    records.set(recordKey(edit), { type: edit.type, id: edit.id, left: { ...known?.left, ...edit.after }, isNew: known?.isNew === true || edit.before === null });
  }
  // Neither the person's doing nor something to bring back.
  for (const id of changes.flatMap(({ dropped = [] }) => dropped)) records.delete(recordKey({ type: "plan", id }));
  const ownPlans = new Set([...records.values()].filter(({ type }) => type === "plan").map(({ id }) => id));
  return { changes, records, isAsLeft: ({ type, id, left, isNew }: Left, mayBeGone: boolean) => isUntouched(type, id, left, isNew, ownPlans, mayBeGone) };
};
/** What Kapka did to a note in a batch, for whoever adds to it. A plan that the person has deleted since is an answer too. */
export const batchNow = (batchId: string, noteId: string) => {
  const { changes, records, isAsLeft } = readBatch(batchId);
  const edits = changes.flatMap((change) => change.edits);
  const note = edits.find(({ type, id }) => type === "note" && id === noteId);
  return {
    isUndone: first("SELECT 1 FROM mirror_changes WHERE batch_id = ? AND status = 'undone'", batchId) !== null,
    /** The person has changed nothing of it. */
    isAsLeft: [...records.values()].every((record) => isAsLeft(record, false)),
    /** The fields of the note as they were before it. */
    before: note?.type === "note" ? (note.before ?? {}) : {},
    /** The name it gave to the note. */
    title: records.get(recordKey({ type: "note", id: noteId }))?.left.title,
    plans: [...records.values()].filter(({ type }) => type === "plan").map((record) => ({ id: record.id, title: String(record.left.title), dueAt: record.left.dueAt as number | null, isAsLeft: isAsLeft(record, false) })),
  };
};

/** What the plans of a note were when Kapka made them. */
export type Made = { title: string; dueAt: number | null; repeat: Repeat | null; quote?: string };
/** `isKept`: without what "Undo" has taken back. */
export const madePlans = (noteId: string, isKept = false): Map<string, Made[]> => {
  const rows = all<{ json: string }>(`SELECT json FROM mirror_changes WHERE assistant = ? AND json LIKE ?${isKept ? " AND status = 'applied'" : ""} ORDER BY seq`, OWN, `%${noteId}%`);
  const made = new Map<string, Made[]>();
  for (const { edit, quotes } of rows.flatMap(({ json }) => { const change = JSON.parse(json) as LocalChange; return change.edits.map((one) => ({ edit: one, quotes: change.quotes })); })) {
    if (edit.type !== "plan" || edit.after?.noteId !== noteId) continue;
    // Every step counts: a day that got its hour later is still the day that the rules find again.
    const { title = "", dueAt = null, repeat = null } = edit.after;
    made.set(edit.id, [...(made.get(edit.id) ?? []), { title, dueAt, repeat, quote: quotes?.[edit.id] }]);
  }
  for (const id of rows.flatMap(({ json }) => (JSON.parse(json) as LocalChange).dropped ?? [])) made.delete(id);
  return made;
};
/** The words of a note that Kapka itself wrote or found when it sorted it. */
export const knownWords = (noteId: string): string =>
  all<{ json: string }>("SELECT json FROM mirror_changes WHERE assistant = ? AND json LIKE ?", OWN, `%${noteId}%`)
    .flatMap(({ json }) => (JSON.parse(json) as LocalChange).edits)
    .flatMap((edit) => (edit.type === "note" && edit.id === noteId ? [edit.before?.body ?? "", edit.after?.body ?? ""] : [])).join("\n");

/**
 * What Kapka did itself is taken back piece by piece: every field of a note and every plan on its own. What the person has changed since stays,
 * and it is counted. The batch is over in any case, so a model that is still thinking adds nothing to it.
 */
const undoOwn = (batchId: string, only = "%"): { left: number } => {
  const { changes, records, isAsLeft } = readBatch(batchId, only);
  const edits = changes.flatMap((change) => change.edits);
  const now = Date.now();
  let left = 0;
  const folders = changes.flatMap(({ folders: made = [] }) => made);
  // Before the notes, which go back into them.
  folders.filter((edit) => "removed" in edit).forEach(undoFolder);
  for (const record of records.values()) {
    const first = edits.find(({ type, id }) => type === record.type && id === record.id);
    if (first === undefined) continue;
    // Thrown away by the person: nothing of it is left to take back.
    if ((first.type === "plan" ? getReminder(first.id) : getNote(first.id)) === null) continue;
    if (first.type === "plan") {
      if (!isAsLeft(record, true)) left += 1;
      else if (first.before === null) run("DELETE FROM reminders WHERE id = ?", first.id);
      else writeEdit(first, "before", now);
      continue;
    }
    // The first value each field had, whichever edit of the batch it stands in.
    const before: Record<string, unknown> = Object.assign({}, ...edits.filter(({ type, id }) => type === "note" && id === first.id).reverse().map((edit) => edit.before ?? {}));
    // Who placed the note goes together with its folder: one that the person has confirmed is theirs.
    const { placedBy, ...fields } = record.left;
    const withPlace = (field: string): Record<string, unknown> => (field === "folderId" && placedBy !== undefined ? { placedBy } : {});
    const mine = Object.entries(fields).filter(([field, value]) => isAsLeft({ ...record, left: { [field]: value, ...withPlace(field) } }, true)).map(([field]) => field);
    left += Object.keys(fields).length - mine.length;
    if (mine.length > 0) writeEdit({ ...first, before: { ...Object.fromEntries(mine.map((field) => [field, before[field]])), ...(mine.includes("folderId") && placedBy !== undefined ? { placedBy: before.placedBy } : {}) } } as MirrorEdit, "before", now);
  }
  // After the notes have left them. Newest first, as everything here.
  for (const edit of [...folders].reverse()) if (!("removed" in edit)) undoFolder(edit);
  run("UPDATE mirror_changes SET status = 'undone' WHERE batch_id = ? AND id LIKE ?", batchId, only);
  return { left };
};
/** What a batch of Kapka did to each note that is still here, and one of them taken back. */
export type NoteChange = { id: string; noteId: string; title: string; folderId?: string | null; tags: string[]; hasText: boolean };
export const noteChanges = (batchId: string): NoteChange[] =>
  readBatch(batchId).changes.flatMap(({ id, edits }) => edits.flatMap((edit) => {
    const note = edit.type === "note" ? getNote(edit.id) : null;
    if (note === null || edit.type !== "note" || note.deletedAt !== null) return [];
    const { folderId, tags = [], body } = edit.after;
    return [{ id, noteId: note.id, title: note.title || withoutMarks(note.body).slice(0, 60), folderId, tags: tags.filter((tag) => edit.before?.tags?.includes(tag) !== true), hasText: body !== undefined }];
  }));
/** The person has said no to this place, so it is not proposed again. */
export const undoNoteChange = (batchId: string, { id, noteId, folderId }: NoteChange): { left: number } =>
  write(() => {
    const folders = readBatch(batchId).changes.flatMap(({ folders: made = [] }) => made);
    // The folder it came from may be gone together with its last note.
    const from = readBatch(batchId, id).changes.flatMap(({ edits }) => edits).flatMap((edit) => (edit.type === "note" ? [edit.before?.folderId] : []));
    folders.filter((edit) => "removed" in edit && from.includes(edit.id)).forEach(undoFolder);
    const result = undoOwn(batchId, id);
    if (folderId !== undefined) run("UPDATE notes SET placed_by = 'person' WHERE id = ?", noteId);
    folders.filter((edit) => "before" in edit && edit.before === null).forEach(undoFolder);
    return result;
  });

/**
 * Takes a batch back, as an ordinary edit on this phone. A change stays when the person has worked on one of its records since:
 * it is all or nothing, so that undoing a merge never loses text. Returns how many stayed.
 */
export const undoBatch = (batchId: string): { left: number } =>
  write(() => {
    if (first("SELECT 1 FROM mirror_changes WHERE batch_id = ? AND assistant = ?", batchId, OWN) !== null) return undoOwn(batchId);
    const { changes, records, isAsLeft } = readBatch(batchId);
    const touched = [...records].filter(([, record]) => !isAsLeft(record, true)).map(([key]) => key);
    // Newest first: what stays also holds the older changes under it.
    const { apply, skip } = splitChanges([...changes].reverse(), touched);
    const now = Date.now();
    for (const edit of undoSteps([...apply].reverse())) {
      if (edit.before !== null) writeEdit(edit, "before", now);
      else if (edit.type === "note") purgeNotes([edit.id]);
      else run("DELETE FROM reminders WHERE id = ?", edit.id);
    }
    for (const { id } of apply) run("UPDATE mirror_changes SET status = 'undone' WHERE id = ?", id);
    return { left: skip.length };
  });

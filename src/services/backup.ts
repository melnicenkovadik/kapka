import { strToU8, zipSync } from "fflate";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { z } from "zod";
import { all, run, write, type Row } from "@/db/client";
import { kvDelete, kvGet } from "@/db/kv";
import { listFolders } from "@/db/folders";
import { listImages, listNotes, purgeNotes, setTags } from "@/db/notes";
import { listForNote, listOpen } from "@/db/reminders";
import { i18n } from "@/i18n";
import { dayKey } from "@/lib/dates";
import { clearTemporary, deleteDraft, deleteMedia, exportFile, listDrafts, listMedia, mediaFile, writeMedia } from "./files";
import { deleteAllKeys } from "./keys";
import { turnOffAssistants } from "./mirror";
import { awardFirstUse } from "./progress";
import { dropSuggest } from "./suggest";
import { dropTidy } from "./tidy";

// Order matters: parents before children.
const TABLES = {
  folders: ["id", "name", "icon", "color", "position", "is_default", "created_at"],
  notes: ["id", "title", "body", "raw_text", "summary", "folder_id", "pinned", "color", "source", "audio_file", "audio_ms", "sort_state", "engine", "created_at", "updated_at", "deleted_at", "is_example", "placed_by"],
  note_tags: ["note_id", "tag"],
  images: ["id", "note_id", "file", "width", "height", "ocr_text", "created_at"],
  reminders: ["id", "note_id", "kind", "title", "due_at", "all_day", "repeat", "snoozed_until", "done_at", "created_at", "updated_at", "is_example", "minutes", "place", "lead", "anchor_day"],
  xp_events: ["kind", "ref", "amount", "day", "created_at"],
  achievements: ["id", "unlocked_at"],
} as const;
type Table = keyof typeof TABLES;
/** Columns a copy made by an older version does not have. `placed_by`: as after its migration, "Tidy up" may look at such notes. */
const DEFAULTS: Record<string, string | number> = { is_example: 0, place: "", lead: 0, placed_by: "rules" };
const NAMES = Object.keys(TABLES) as Table[];

const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
const backupSchema = z.object({
  app: z.literal("kapka"),
  version: z.literal(1),
  exportedAt: z.string(),
  tables: z.object({
    folders: z.array(rowSchema), notes: z.array(rowSchema), note_tags: z.array(rowSchema), images: z.array(rowSchema),
    reminders: z.array(rowSchema), xp_events: z.array(rowSchema), achievements: z.array(rowSchema),
  }),
  /** Sound and pictures, base64 by file name. */
  media: z.record(z.string().regex(/^[\w-]+\.\w{2,5}$/), z.string()),
});

const stamp = (): string => dayKey(Date.now());

export const exportJson = async (): Promise<string> => {
  const tables = Object.fromEntries(NAMES.map((table) => [table, all<Row>(`SELECT ${TABLES[table].join(", ")} FROM ${table}`)]));
  const media: Record<string, string> = {};
  for (const name of listMedia()) media[name] = await mediaFile(name).base64();
  const uri = exportFile(`kapka-${stamp()}.json`, JSON.stringify({ app: "kapka", version: 1, exportedAt: new Date().toISOString(), tables, media }));
  awardFirstUse("backup");
  return uri;
};

const safeName = (text: string): string => text.replace(/[\\/:*?"<>|\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

export const exportMarkdown = async (): Promise<string> => {
  const { t, time, longDate } = i18n();
  const folders = new Map(listFolders().map((folder) => [folder.id, folder.name]));
  const files: Record<string, Uint8Array> = {};
  const plans = (items: ReturnType<typeof listOpen>) =>
    items.map((item) => `- [${item.doneAt === null ? " " : "x"}] ${item.title}${item.dueAt === null ? "" : ` (${longDate(item.dueAt)}${item.allDay ? "" : `, ${time(item.dueAt)}`})`}`);
  for (const note of listNotes({ limit: 100_000 }).filter((item) => !item.isExample)) {
    const folder = safeName(note.folderId === null ? t("noFolder") : (folders.get(note.folderId) ?? t("noFolder")));
    const images = listImages(note.id);
    const media = [...images.map((image) => image.file), ...(note.audioFile === null ? [] : [note.audioFile])].filter((name) => mediaFile(name).exists);
    for (const name of media) files[`media/${name}`] = await mediaFile(name).bytes();
    const reminders = listForNote(note.id);
    const text = [
      `# ${note.title || t("untitled")}`, "",
      `${longDate(note.createdAt)}${note.tags.length > 0 ? `  ${note.tags.map((tag) => `#${tag.replace(/\s+/g, "-")}`).join(" ")}` : ""}`, "", note.body, "",
      ...images.map((image) => `![](../media/${image.file})`), ...(note.audioFile === null ? [] : [`[${t("audio")}](../media/${note.audioFile})`]),
      ...(reminders.length > 0 ? ["", `## ${t("reminders")}`, "", ...plans(reminders)] : []),
    ].join("\n");
    const base = `${folder}/${dayKey(note.createdAt)} ${safeName(note.title) || t("untitled")}`;
    let path = `${base}.md`;
    for (let copy = 2; path in files; copy += 1) path = `${base} ${copy}.md`;
    files[path] = strToU8(text);
  }
  files[`${safeName(t("planner"))}.md`] = strToU8([`# ${t("planner")}`, "", ...plans(listOpen().filter((item) => !item.isExample))].join("\n"));
  const uri = exportFile(`kapka-${stamp()}-markdown.zip`, zipSync(files, { level: 1 }));
  awardFirstUse("backup");
  return uri;
};

/** Adds what is missing and keeps what is already here, so importing twice changes nothing. Returns the number of new notes. */
export const importJson = async (uri: string): Promise<number> => {
  const parsed: unknown = JSON.parse(await new File(uri).text());
  const { tables, media } = backupSchema.parse(parsed);
  for (const [name, base64] of Object.entries(media)) {
    if (mediaFile(name).exists) continue;
    const dot = name.lastIndexOf(".");
    const binary = atob(base64);
    writeMedia(Uint8Array.from(binary, (letter) => letter.charCodeAt(0)), name.slice(dot + 1), name.slice(0, dot));
  }
  return write(() => {
    const before = new Set(all<{ id: string }>("SELECT id FROM notes").map((row) => row.id));
    const hasXp = all("SELECT 1 FROM xp_events LIMIT 1").length > 0;
    // The five default folders exist on every phone under different ids: match them by name.
    const folderIds = new Map<string, string>();
    const known = new Map(listFolders().map((folder) => [folder.name.toLowerCase(), folder.id]));
    tables.folders.forEach((row) => {
      const same = known.get(String(row.name).toLowerCase());
      if (same !== undefined) folderIds.set(String(row.id), same);
    });
    const insert = (table: Table, row: Row) =>
      run(`INSERT OR IGNORE INTO ${table} (${TABLES[table].join(", ")}) VALUES (${TABLES[table].map(() => "?").join(", ")})`, ...TABLES[table].map((column) => row[column] ?? DEFAULTS[column] ?? null));
    tables.folders.filter((row) => !folderIds.has(String(row.id))).forEach((row) => insert("folders", row));
    tables.notes.forEach((row) => insert("notes", { ...row, folder_id: folderIds.get(String(row.folder_id)) ?? row.folder_id ?? null, sort_state: row.sort_state === "sorting" ? "raw" : (row.sort_state ?? "raw") }));
    const isNew = (id: unknown) => !before.has(String(id));
    tables.note_tags.filter((row) => isNew(row.note_id)).forEach((row) => insert("note_tags", row));
    tables.images.filter((row) => isNew(row.note_id)).forEach((row) => insert("images", row));
    tables.reminders.forEach((row) => insert("reminders", row));
    // Progress comes along only to an empty phone; adding it twice would be cheating.
    if (!hasXp) tables.xp_events.forEach((row) => insert("xp_events", row));
    tables.achievements.forEach((row) => insert("achievements", row));
    const added = tables.notes.map((row) => String(row.id)).filter(isNew);
    // Setting the tags again also builds the search index.
    added.forEach((id) => setTags(id, all<{ tag: string }>("SELECT tag FROM note_tags WHERE note_id = ?", id).map((row) => row.tag)));
    tables.notes.filter((row) => row.is_example === 1 && isNew(row.id)).forEach((row) => run("UPDATE notes SET is_example = 1 WHERE id = ?", String(row.id)));
    // The person sees how many appear in the lists; the ones in the bin come along quietly.
    return tables.notes.filter((row) => row.deleted_at === null && isNew(row.id)).length;
  });
};

/** Everything the person made. Settings, the name of the slime and the plan stay; keys to other companies do not. */
export const deleteEverything = async (): Promise<void> => {
  // Does not wait: without internet the copy on the server is erased later, see mirror.ts.
  if (kvGet("mirror") !== null) void turnOffAssistants();
  dropTidy();
  dropSuggest();
  write(() => {
    purgeNotes(all<{ id: string }>("SELECT id FROM notes").map((row) => row.id));
    ["reminders", "xp_events", "achievements", "mirror_changes"].forEach((table) => run(`DELETE FROM ${table}`));
    run("DELETE FROM folders WHERE is_default = 0");
    ["bestStreak", "levelUp", "celebrate", "tour", "pokes", "recentSearches"].forEach(kvDelete);
  });
  deleteMedia(listMedia());
  listDrafts().forEach(deleteDraft);
  clearTemporary();
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache(), deleteAllKeys()]);
};

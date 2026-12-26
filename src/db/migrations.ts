/** Remembers a changed record for the copy that assistants work with, only while that copy exists. Every way to write goes through here. */
const mark = (name: string, on: string, type: "folder" | "note" | "plan", id: string, when = ""): string => `
  CREATE TRIGGER mirror_${name} AFTER ${on} WHEN EXISTS (SELECT 1 FROM kv WHERE key = 'mirror')${when} BEGIN
    DELETE FROM mirror_dirty WHERE type = '${type}' AND id = ${id};
    INSERT INTO mirror_dirty (type, id) VALUES ('${type}', ${id});
  END;`;
const changed = (...columns: string[]): string => ` AND (${columns.map((column) => `OLD.${column} IS NOT NEW.${column}`).join(" OR ")})`;

/** Applied in order; `PRAGMA user_version` holds how many already ran. Never edit a shipped entry, add a new one. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE folders (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    position INTEGER NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE notes (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    raw_text TEXT NOT NULL DEFAULT '',
    summary TEXT,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    color TEXT,
    source TEXT NOT NULL,
    audio_file TEXT,
    audio_ms INTEGER NOT NULL DEFAULT 0,
    sort_state TEXT NOT NULL DEFAULT 'raw',
    engine TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  CREATE INDEX notes_created ON notes(deleted_at, created_at DESC);
  CREATE INDEX notes_folder ON notes(folder_id);
  CREATE TABLE note_tags (
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (note_id, tag)
  );
  CREATE INDEX note_tags_tag ON note_tags(tag);
  CREATE TABLE images (
    id TEXT PRIMARY KEY NOT NULL,
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    file TEXT NOT NULL,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    ocr_text TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX images_note ON images(note_id);
  CREATE TABLE reminders (
    id TEXT PRIMARY KEY NOT NULL,
    note_id TEXT REFERENCES notes(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    due_at INTEGER,
    all_day INTEGER NOT NULL DEFAULT 0,
    repeat TEXT,
    snoozed_until INTEGER,
    done_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX reminders_due ON reminders(done_at, due_at);
  CREATE INDEX reminders_note ON reminders(note_id);
  CREATE TABLE xp_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref TEXT,
    amount INTEGER NOT NULL,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX xp_day ON xp_events(day, kind);
  CREATE TABLE achievements (
    id TEXT PRIMARY KEY NOT NULL,
    unlocked_at INTEGER NOT NULL
  );
  CREATE TABLE kv (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE VIRTUAL TABLE notes_fts USING fts5(note_id UNINDEXED, title, body, tags, ocr, tokenize = 'unicode61');
  `,
  // Notes and reminders that the first-run tour shows as examples.
  `
  ALTER TABLE notes ADD COLUMN is_example INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE reminders ADD COLUMN is_example INTEGER NOT NULL DEFAULT 0;
  `,
  // Assistants: what the phone has to send, and what assistants changed, with the way back.
  `
  CREATE TABLE mirror_dirty (seq INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, id TEXT NOT NULL, UNIQUE (type, id));
  CREATE TABLE mirror_changes (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    batch_id TEXT NOT NULL,
    assistant TEXT NOT NULL,
    summary TEXT NOT NULL,
    at INTEGER NOT NULL,
    status TEXT NOT NULL,
    acked INTEGER NOT NULL DEFAULT 0,
    json TEXT NOT NULL
  );
  ${mark("folder_new", "INSERT ON folders", "folder", "NEW.id")}
  ${mark("folder_edit", "UPDATE ON folders", "folder", "NEW.id", changed("name"))}
  ${mark("folder_gone", "DELETE ON folders", "folder", "OLD.id")}
  ${mark("note_new", "INSERT ON notes", "note", "NEW.id")}
  ${mark("note_edit", "UPDATE ON notes", "note", "NEW.id", changed("title", "body", "folder_id", "pinned", "audio_file", "deleted_at", "is_example"))}
  ${mark("note_gone", "DELETE ON notes", "note", "OLD.id")}
  ${mark("tag_new", "INSERT ON note_tags", "note", "NEW.note_id")}
  ${mark("tag_gone", "DELETE ON note_tags", "note", "OLD.note_id")}
  ${mark("image_new", "INSERT ON images", "note", "NEW.note_id")}
  ${mark("image_gone", "DELETE ON images", "note", "OLD.note_id")}
  ${mark("plan_new", "INSERT ON reminders", "plan", "NEW.id")}
  ${mark("plan_edit", "UPDATE ON reminders", "plan", "NEW.id", changed("note_id", "kind", "title", "due_at", "all_day", "repeat", "snoozed_until", "done_at", "is_example"))}
  ${mark("plan_gone", "DELETE ON reminders", "plan", "OLD.id")}
  `,
  // Events: how long, where, and how many minutes ahead to say so.
  `
  ALTER TABLE reminders ADD COLUMN minutes INTEGER;
  ALTER TABLE reminders ADD COLUMN place TEXT NOT NULL DEFAULT '';
  ALTER TABLE reminders ADD COLUMN lead INTEGER NOT NULL DEFAULT 0;
  `,
  // Not used any more: "Tidy up" leaves every note that has a folder where it is.
  `ALTER TABLE notes ADD COLUMN moved_at INTEGER;`,
  // The day of the month a repeat began on: after 28 February a plan for the 31st goes back to the 31st.
  `ALTER TABLE reminders ADD COLUMN anchor_day INTEGER;`,
  // Tags that a model named after a day before `isTopic` refused them: "#tomorrow" is wrong the day after.
  // Who added a tag is not stored, so one typed by hand into a note that a model sorted goes too.
  `DELETE FROM note_tags WHERE tag IN ('сьогодні', 'завтра', 'післязавтра', 'сегодня', 'послезавтра', 'today', 'tomorrow', 'day after tomorrow')
    AND note_id IN (SELECT id FROM notes WHERE engine LIKE '%/%');`,
  // Who put a note into its folder: "Tidy up" moves only what simple rules placed. 'person', 'model' (one that is good at folders) or 'rules'.
  // Before this nobody wrote it down. A folder that differs from the last one Kapka gave, or that Kapka never gave, was chosen by the person.
  // WHY the rest counts as the rules: a model of the phone and the rules left no difference behind, and everything "Tidy up" does can be taken back.
  `
  ALTER TABLE notes ADD COLUMN placed_by TEXT;
  WITH edits AS (
    SELECT c.seq, json_extract(e.value, '$.id') AS note_id, json_type(e.value, '$.after.folderId') AS kind, json_extract(e.value, '$.after.folderId') AS folder_id
    FROM mirror_changes c, json_each(c.json, '$.edits') e
    WHERE c.assistant = '' AND c.status = 'applied' AND json_extract(e.value, '$.type') = 'note'
  )
  UPDATE notes SET placed_by = CASE
    WHEN EXISTS (SELECT 1 FROM edits WHERE note_id = notes.id)
      AND folder_id IS NOT (SELECT folder_id FROM edits WHERE note_id = notes.id AND kind IS NOT NULL ORDER BY seq DESC LIMIT 1) THEN 'person'
    ELSE 'rules' END
  WHERE folder_id IS NOT NULL;
  `,
];

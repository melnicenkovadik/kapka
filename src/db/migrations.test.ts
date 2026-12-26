import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { ftsQuery } from "./fts";
import { MIGRATIONS } from "./migrations";

const run = (sql: string): string =>
  execFileSync("sqlite3", [":memory:"], { input: `PRAGMA foreign_keys = ON;\n${MIGRATIONS.join("\n")}\n${sql}`, encoding: "utf8" }).trim();

const NOTE = "INSERT INTO notes (id, source, created_at, updated_at, folder_id) VALUES ('n', 'text', 1, 1, 'f');";
const FOLDER = "INSERT INTO folders (id, name, icon, color, position, created_at) VALUES ('f', 'Work', 'i', 'c', 0, 1);";

describe("migrations", () => {
  it("create every table", () => {
    const tables = run("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'notes_fts_%' AND name NOT LIKE 'sqlite_%' ORDER BY name;").split("\n");
    expect(tables).toEqual(["achievements", "folders", "images", "kv", "mirror_changes", "mirror_dirty", "note_tags", "notes", "notes_fts", "reminders", "xp_events"]);
  });
  it("keep a note when its folder goes away", () => expect(run(`${FOLDER}${NOTE}DELETE FROM folders; SELECT count(*), folder_id IS NULL FROM notes;`)).toBe("1|1"));
  it("drop tags with the note and keep its reminders", () => {
    const setup = `${FOLDER}${NOTE}INSERT INTO note_tags VALUES ('n', 'x'); INSERT INTO reminders (id, note_id, kind, title, created_at, updated_at) VALUES ('r', 'n', 'task', 't', 1, 1);`;
    expect(run(`${setup}DELETE FROM notes; SELECT (SELECT count(*) FROM note_tags), (SELECT count(*) FROM reminders);`)).toBe("0|1");
  });
  it("search finds Ukrainian prefixes in any case", () => {
    const query = ftsQuery("МОЛ куп");
    expect(query).toBe('"мол"* "куп"*');
    expect(run(`INSERT INTO notes_fts VALUES ('n', 'Купити Молоко', '', '', ''); SELECT note_id FROM notes_fts WHERE notes_fts MATCH '${query}';`)).toBe("n");
    // The mark of an hour that was not heard for sure is no word: with it or without it the note is found.
    expect(run(`INSERT INTO notes_fts VALUES ('m', '', 'Завтра о 1:30 (?) зустріч', '', ''); SELECT note_id FROM notes_fts WHERE notes_fts MATCH '${ftsQuery("1:30 зустріч")}';`)).toBe("m");
    expect(ftsQuery("1:30 (?) зустріч")).toBe(ftsQuery("1:30 зустріч"));
  });
  it("search ignores operators and punctuation", () => {
    expect(ftsQuery('a" OR *')).toBe('"a"* "or"*');
    expect(ftsQuery("  !? ")).toBeNull();
  });
});

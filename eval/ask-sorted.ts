/** Notes as they are in the app after sorting: with a title, tags and a folder from the same questions as src/services/pipeline.ts asks. Every fourth is left as it was written. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { sortNote } from "../src/lib/note-tasks";
import type { AskedFolder, AskedNote } from "../src/lib/ask-all";
import { askServer, OUT } from "./server";

export const sorted = async (name: string, model: string, notes: readonly AskedNote[], folders: readonly AskedFolder[], { now, locale, hasFolders }: { now: Date; locale: string; hasFolders: boolean }): Promise<AskedNote[]> => {
  const file = `${OUT}/sorted-${name}-${model}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as AskedNote[];
  const result: AskedNote[] = [];
  for (const [at, note] of notes.entries()) {
    if (at % 4 === 3) { result.push(note); continue; }
    const { title, cleanText, folderId, tags } = await sortNote(askServer, { text: note.text, locale, now, timezone: "Europe/Kyiv", source: "text", folders: [...folders] }, model.startsWith("Qwen"));
    result.push({ ...note, text: `${title}\n${cleanText}`, tags: note.tags.length > 0 ? note.tags : tags, folderId: note.folderId ?? (hasFolders ? folderId : null) });
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(file, JSON.stringify(result));
  return result;
};

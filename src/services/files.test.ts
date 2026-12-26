import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

const root = mkdtempSync(path.join(tmpdir(), "kapka-files-"));
vi.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
vi.mock("expo-file-system", () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = path.join(...parts.map((part) => (typeof part === "string" ? part : part.uri))); }
    get name() { return path.basename(this.uri); }
    get exists() { return existsSync(this.uri); }
    delete() { rmSync(this.uri, { recursive: true }); }
  }
  class File extends Entry {
    creationTime = 1;
    create() { writeFileSync(this.uri, ""); }
    write(content: string | Uint8Array) { writeFileSync(this.uri, content); }
    textSync() { return readFileSync(this.uri, "utf8"); }
    bytesSync() { return new Uint8Array(readFileSync(this.uri)); }
    moveSync(to: Entry) { renameSync(this.uri, to.uri); }
  }
  class Directory extends Entry {
    create() { mkdirSync(this.uri, { recursive: true }); }
    list() { return readdirSync(this.uri).map((name) => new File(this.uri, name)); }
  }
  return { File, Directory, Paths: { document: { uri: root }, cache: { uri: root } } };
});
vi.mock("@/lib/wav", () => ({ wavDurationMs: () => 1000 }));
const { deleteDraft, draftFolder, readDraft, saveDraftState } = await import("./files");
const file = (id: string, name: string) => path.join(draftFolder(id).uri, name);

it.each(["", '{"startedAt":17', "null", '{"startedAt":"x","text":5}'])("11: a broken state file leaves the sound and can be thrown away: %s", (broken) => {
  writeFileSync(file("a", "take.wav"), "sound");
  writeFileSync(file("a", "state.json"), broken);
  expect(readDraft("a")).toMatchObject({ text: "", takes: [], durationMs: 1000 });
  deleteDraft("a");
  expect(existsSync(path.join(root, "recording", "a"))).toBe(false);
});
it("11: writing cut off in the middle leaves the state before it", () => {
  saveDraftState("b", { startedAt: 1, text: "one", takes: [] });
  saveDraftState("b", { startedAt: 1, text: "two", takes: [] });
  writeFileSync(file("b", "state.json.new"), '{"star');
  expect(readDraft("b")).toMatchObject({ startedAt: 1, text: "two" });
  // The move takes the old file away first.
  writeFileSync(file("b", "state.json.new"), JSON.stringify({ startedAt: 1, text: "three", takes: [] }));
  rmSync(file("b", "state.json"));
  expect(readDraft("b")).toMatchObject({ text: "three" });
});

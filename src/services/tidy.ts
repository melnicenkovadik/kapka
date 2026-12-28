import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { useLive, write } from "@/db/client";
import { listFolders } from "@/db/folders";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { noteChanges, undoBatch, undoNoteChange, type NoteChange } from "@/db/mirror";
import { countLoose, getNote, listImages, listNotes, listTags, updateNote, type Note } from "@/db/notes";
import { aboutLine, getSettings } from "@/db/settings";
import { MORE_FOLDERS, STARTING_FOLDERS } from "@/features/default-folders";
import { i18n, speechLocale } from "@/i18n";
import type { Action } from "@/lib/actions";
import { toOffsetIso } from "@/lib/dates";
import { isCatchAll, saidFolder } from "@/lib/heuristic";
import { findPlace, planTidy, titlesFor, type Guess, type TidyFolder, type TidyPlan } from "@/lib/tidy";
import { wishedFolder } from "@/lib/wishes";
import { kapkaNative } from "@modules/kapka-native";
import { runActions } from "./actions";
import { activeModel, canTidy, problemOf, readySource, type AiProblem } from "./ai";
import { notifyNow } from "./notifications";
import { countLeaves, isOnScreen, onScreen } from "./screen";

/**
 * One "Tidy up", on disk after every note: a closed app goes on from the same place at the next start (`resumeTidy`).
 * Nothing in the notes changes before the end. WHY: a new folder is made for several notes, and that is known only then.
 */
type Run = { left: string[]; total: number; /** Every note there is, also those that nobody has to look at. */ seen: number; fresh: TidyFolder[]; guesses: Guess[]; missed: number; /** Starts since the last answer. */ tries: number };
const RUN = "tidyRun";
const readRun = (): Run | null => { const raw = kvGet(RUN); return raw === null ? null : (JSON.parse(raw) as Run); };
const saveRun = (run: Run): void => write(() => kvSet(RUN, JSON.stringify(run)));

/** What the status row shows; null when nothing runs. */
export type Tidy = { done: number; total: number };
let state: Tidy | null = null;
let stop: AbortController | null = null;
const watchers = new Set<() => void>();
const set = (next: Tidy | null): void => { state = next; watchers.forEach((watcher) => watcher()); };
export const useTidy = (): Tidy | null => useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => state);

/** Work that closes the app every time must not do it for ever. */
const MAX_TRIES = 3;
/** The beginning of a note is enough to tell where it belongs. */
const LETTERS = 700;
/** A vendor answers several notes at once; the model on the phone has one head. */
const AT_ONCE = 4;
const FATAL: readonly AiProblem[] = ["invalid_key", "no_access", "quota", "network", "model_not_found"];
/** About one text, not about the engine: the next note may be fine, whatever number of them came before. */
const ABOUT_NOTE: readonly AiProblem[] = ["bad_output", "too_long", "refused"];
const GIVE_UP_AFTER = 4;

const textOf = (note: Note): string => {
  const photo = note.source === "image" ? listImages(note.id).map(({ ocrText }) => ocrText).join("\n") : "";
  return [note.title, note.body, photo].filter((part) => part.trim() !== "").join("\n").slice(0, LETTERS);
};
/** Outside folders, or where the simple rules have put it. What the person or a good model placed stays, also outside folders when the person took it out. */
const isOpen = (note: Note): boolean => note.placedBy !== "person" && (note.folderId === null || note.placedBy !== "model");

const newRun = (): Run => {
  const { t } = i18n();
  const all = listNotes({ limit: 100_000 }).filter((note) => note.sortState !== "sorting" && textOf(note) !== "");
  const notes = all.filter(isOpen).sort((a, b) => Number(a.folderId !== null) - Number(b.folderId !== null));
  const taken = new Set(listFolders().map(({ name }) => name.toLowerCase()));
  // With a key new folders are a question of their own, see "Suggest folders". The model on the phone cannot do that, so it has these ten.
  const fresh = readySource() === "key" ? [] : [...STARTING_FOLDERS, ...MORE_FOLDERS].map(({ key, icon, color }): TidyFolder => ({ id: randomUUID(), name: t(key), icon, color, isNew: true })).filter(({ name }) => !taken.has(name.toLowerCase()));
  return { left: notes.map(({ id }) => id), total: notes.length, seen: all.length, fresh, guesses: [], missed: 0, tries: 0 };
};

/** Starts, or goes on with what was not finished. Whatever page is on the screen, the app stays usable. */
export const startTidy = async (): Promise<void> => {
  if (stop !== null || !canTidy()) return;
  const mine = new AbortController();
  stop = mine;
  const stopped = new Promise<void>((resolve) => { mine.signal.addEventListener("abort", () => resolve()); });
  const run = readRun() ?? newRun();
  run.tries += 1;
  saveRun(run);
  const show = (): void => set({ done: run.total - run.left.length, total: run.total });
  show();
  // A request to a server may still end after the person has left. The graphics of the phone may not, so its model waits for the screen.
  let isHeld = false;
  let problem: AiProblem | null = null;
  try {
    const model = await activeModel({ isForMany: true });
    if (model === null) {
      // The key is gone from the keychain (a new phone, a restored copy). Without this it would say that everything is in place.
      problem = "invalid_key";
      return;
    }
    // The model on the phone has its own count, see `engine-fuse.ts`.
    if (run.tries > MAX_TRIES && model.place === undefined) {
      problem = "busy";
      return;
    }
    if (model.place === undefined) { kapkaNative?.holdOn(); isHeld = true; }
    const here = listFolders();
    // What the rules threw into "To do" or "Personal" says nothing about these folders.
    const titled = listNotes({ limit: 100_000 }).filter(({ title, placedBy, folderId }) => title !== "" && folderId !== null && (placedBy !== "rules" || !isCatchAll(here.find(({ id }) => id === folderId)?.name ?? "")));
    const ownFor = (note: Note) => here.map(({ id, name }) => ({ id, name, notes: titlesFor(here.length, titled.filter((other) => other.folderId === id && other.id !== note.id).map(({ title }) => title)) }));
    const tags = listTags();
    const again = new Set<string>();
    const queue = [...run.left];
    let failures = 0;
    const done = (id: string): void => { run.left = run.left.filter((other) => other !== id); run.tries = 1; saveRun(run); show(); };
    const work = async (): Promise<void> => {
      for (let id = queue.shift(); id !== undefined && !mine.signal.aborted; id = queue.shift()) {
        const note = getNote(id);
        if (note === null || note.deletedAt !== null || !isOpen(note)) { done(id); continue; }
        const text = textOf(note);
        const request = {
          text, locale: speechLocale(), now: toOffsetIso(new Date()), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, source: note.source,
          tags: tags.slice(0, 30).map(({ tag }) => tag), about: aboutLine(), wishes: getSettings().sortWishes,
        };
        const own = ownFor(note);
        const leaves = countLeaves();
        try {
          const { place, structure } = model;
          const options = { signal: mine.signal, isLater: true };
          // WHY one question for a model of someone else's server: it tells folders apart by their names (qa/ACTIONS-EVAL.md), and titles of other notes do not leave the phone.
          const wished = wishedFolder(getSettings().sortWishes, text, own);
          const { folderId, tags: found, said = saidFolder(text, own) }: Omit<Guess, "noteId"> = place === undefined
            ? await structure({ ...request, folders: [...here, ...run.fresh].map(({ id: key, name }) => ({ id: key, name })) }, options)
            : await findPlace((among: readonly { id: string; name: string; notes?: string[] }[]) => place({ ...request, folders: [...among] }, options), own, run.fresh.map(({ id: key, name }) => ({ id: key, name })));
          // An answer that was on its way when the person stopped it.
          if (mine.signal.aborted) return;
          run.guesses.push({ noteId: id, folderId: wished ?? folderId, tags: found, said });
          failures = 0;
        } catch (error) {
          if (mine.signal.aborted) return;
          console.warn("tidy", error);
          // iOS stopped it together with the app: this says nothing about the note or the engine.
          if (countLeaves() !== leaves) {
            queue.push(id);
            await onScreen();
            continue;
          }
          const reason = problemOf(error);
          if (!ABOUT_NOTE.includes(reason)) failures += 1;
          if (FATAL.includes(reason) || failures >= GIVE_UP_AFTER) {
            problem = reason;
            mine.abort();
            return;
          }
          // One more try, after the others.
          if (reason !== "too_long" && !again.has(id)) {
            again.add(id);
            queue.push(id);
            continue;
          }
          run.missed += 1;
        }
        done(id);
      }
    };
    // WHY several at once for a phone model too, which answers one by one: the same question then comes a few times in a row, and its long beginning is read once.
    // "Stop" waits for nobody: the model may read for many seconds before it notices.
    await Promise.race([Promise.all(Array.from({ length: AT_ONCE }, work)), stopped]);
  } finally {
    // Not when it was thrown away meanwhile, see `dropTidy`.
    if (stop === mine) {
      stop = null;
      set(null);
      finish(run, problem);
    }
    if (isHeld) kapkaNative?.letGo();
  }
};
/** What is ready by now is written. */
export const stopTidy = (): void => stop?.abort();
/** At every start of the app. */
export const resumeTidy = async (): Promise<void> => { if (readRun() !== null) await startTidy(); };
/** Together with all the notes. */
export const dropTidy = (): void => { stop?.abort(); stop = null; set(null); write(() => { kvDelete(RUN); kvDelete(LAST); }); };

/** Everything as one batch. The person may have written, moved and deleted anything meanwhile, so it is planned on the notes as they are now. */
const finish = (run: Run, problem: AiProblem | null): void =>
  write(() => {
    const here = listFolders().map((folder): TidyFolder => ({ id: folder.id, name: folder.name, icon: folder.icon, color: folder.color, isNew: false }));
    const taken = new Set(here.map(({ name }) => name.toLowerCase()));
    const notes = run.guesses.flatMap(({ noteId }) => { const note = getNote(noteId); return note === null || note.deletedAt !== null || !isOpen(note) ? [] : [note]; });
    const plan = planTidy(
      notes.map((note) => ({ id: note.id, title: note.title, folderId: note.folderId, tags: note.tags, body: note.body, isVoice: note.source === "voice" })),
      [...here, ...run.fresh.filter(({ name }) => !taken.has(name.toLowerCase()))], run.guesses, Object.fromEntries(listTags().map(({ tag, count }) => [tag, count])),
    );
    const batchId = runActions(actionsOf(plan));
    // The model says the same as the rules did, so the note has its place now.
    for (const { noteId, folderId } of run.guesses) if (folderId !== null && getNote(noteId)?.folderId === folderId) updateNote(noteId, { placedBy: "model" });
    const isStopped = problem === null && run.left.length > 0;
    const last: LastTidy = {
      batchId, count: batchId === null ? 0 : noteChanges(batchId).length, tags: [...new Set(plan.changes.flatMap(({ tags }) => tags))], seen: run.seen, done: run.total - run.left.length, total: run.total,
      missed: run.missed + (problem === null ? 0 : run.left.length), problem, isStopped, at: Date.now(),
    };
    kvDelete(RUN);
    kvSet(LAST, JSON.stringify(last));
    if (isOnScreen()) return;
    const { t } = i18n();
    void notifyNow(t("tidyDone"), last.count > 0 ? t("notesChanged", { n: last.count }) : isAllInPlace(last) ? t(countLoose() > 0 ? "nothingYet" : "allInPlace") : t("notSorted", { n: last.missed }));
  });
const actionsOf = ({ folders, changes, texts }: TidyPlan): Action[] => [
  ...folders.filter(({ isNew }) => isNew).map(({ id, name, icon, color }): Action => ({ type: "add_folder", folderId: id, name, icon, color })),
  ...changes.flatMap(({ noteId, to, tags }): Action[] => [...(to === null ? [] : [{ type: "set_folder" as const, noteId, folderId: to }]), ...(tags.length === 0 ? [] : [{ type: "add_tags" as const, noteId, tags }])]),
  ...texts.map(({ noteId, text }): Action => ({ type: "set_clean_text", noteId, text })),
];

const LAST = "lastTidy";
/** What the last one came to. `missed`: notes that got no answer. `isStopped`: by the person, `done` of `total`. */
export type LastTidy = { batchId: string | null; count: number; tags: string[]; seen: number; done: number; total: number; missed: number; problem: AiProblem | null; isStopped: boolean; /** Made by a request about all notes: it may be plans or Trash, so there may be no folders to show. */ isAsked?: boolean; /** When it ended. */ at?: number };
/** "Nothing to change" and "it did not work" are never the same words. */
export const isAllInPlace = ({ count, missed, problem, isStopped }: LastTidy): boolean => count === 0 && missed === 0 && problem === null && !isStopped;
const readLast = (): LastTidy | null => {
  const raw = kvGet(LAST);
  // Before this version only what had changed was kept.
  return raw === null ? null : { seen: 0, done: 0, total: 0, missed: 0, problem: null, isStopped: false, ...(JSON.parse(raw) as Pick<LastTidy, "batchId" | "count" | "tags">) };
};
export const useLastTidy = (): LastTidy | null => useLive(readLast);
/** Another way to sort many notes ends with the same row. */
export const rememberTidy = (last: LastTidy): void => write(() => kvSet(LAST, JSON.stringify({ ...last, at: Date.now() })));
export const forgetLastTidy = (): void => write(() => kvDelete(LAST));
export const undoTidy = ({ batchId }: LastTidy): { left: number } => { const result = batchId === null ? { left: 0 } : undoBatch(batchId); forgetLastTidy(); return result; };
/** One note goes back, the others stay. */
export const undoTidyOf = (last: LastTidy, change: NoteChange): void =>
  write(() => {
    if (last.batchId === null) return;
    undoNoteChange(last.batchId, change);
    const count = noteChanges(last.batchId).length;
    if (count === 0) forgetLastTidy();
    else kvSet(LAST, JSON.stringify({ ...last, count }));
  });

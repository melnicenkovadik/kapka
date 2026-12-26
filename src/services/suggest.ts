import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { useLive, write } from "@/db/client";
import { listFolders, type Folder } from "@/db/folders";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { isMadeByKapka, noteChanges } from "@/db/mirror";
import { listNotes, type Note } from "@/db/notes";
import { getSettings } from "@/db/settings";
import { i18n, speechLocale } from "@/i18n";
import { AT_ONCE, emptied, joinSuggested, movesOf, readSuggested, renameProposed, suggestTask, suggestText, toProposal, type Amount, type Proposal, type Suggested, type SuggestInput } from "@/lib/suggest";
import { AiError, type TextModel } from "@/kapka-ai";
import { kapkaNative } from "@modules/kapka-native";
import { runActions } from "./actions";
import { activeModel, problemOf, readySource, type AiProblem } from "./ai";
import { notifyNow } from "./notifications";
import { countLeaves, isOnScreen, onScreen } from "./screen";
import { rememberTidy } from "./tidy";
import { toast } from "@/ui/toast";

/** "Suggest folders". On disk, so a proposal waits for the person and a closed app begins again. `before`: the proposal that a new one is to replace. */
type Saved =
  | { at: "choosing"; amount: Amount; tries: number; before: Proposal | null }
  | { at: "ready"; proposal: Proposal }
  | { at: "failed"; problem: AiProblem; amount: Amount; before: Proposal | null };
const KEY = "suggest";
const read = (): Saved | null => { const raw = kvGet(KEY); return raw === null ? null : (JSON.parse(raw) as Saved); };
const save = (next: Saved | null): void => write(() => (next === null ? kvDelete(KEY) : kvSet(KEY, JSON.stringify(next))));
const back = (before: Proposal | null): void => save(before === null ? null : { at: "ready", proposal: before });

/** Only the person's own key, see `suggestTask`. */
export const canSuggest = (): boolean => readySource() === "key";

type Progress = { done: number; total: number };
let progress: Progress | null = null;
let stop: AbortController | null = null;
const watchers = new Set<() => void>();
const setProgress = (next: Progress | null): void => { progress = next; watchers.forEach((watcher) => watcher()); };
/** Null when all the notes fit in one question: then there are no steps to count. */
export const useSuggestProgress = (): Progress | null => useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => progress);

const MAX_TRIES = 3;
const textOf = ({ title, body }: Note): string => [title, body].filter((part) => part.trim() !== "").join(". ");
/** What the person has placed stays where it is. */
const freeNotes = (): Note[] => listNotes({ limit: 100_000 }).filter((note) => note.placedBy !== "person" && note.sortState !== "sorting" && textOf(note) !== "");

const askPart = async (model: TextModel, input: SuggestInput, signal: AbortSignal): Promise<Suggested[]> => {
  for (let isAgain = false; ; ) {
    const leaves = countLeaves();
    try {
      const found = readSuggested(await model.edit({ text: suggestText(input), action: "custom", instruction: suggestTask(input), locale: speechLocale() }, { signal }), input.notes);
      if (found !== null) return found;
      throw new AiError("bad_output");
    } catch (error) {
      if (signal.aborted) throw error;
      // iOS broke the request together with the app.
      if (countLeaves() !== leaves) { await onScreen(); continue; }
      if (isAgain || !(error instanceof AiError) || error.code !== "bad_output") throw error;
      isAgain = true;
    }
  }
};

/** Everything that is asked goes on without its page. Nothing in the notes changes before the person says so. */
export const startSuggest = async (amount: Amount = null): Promise<void> => {
  if (stop !== null || !canSuggest()) return;
  const old = read();
  const before = old === null ? null : old.at === "ready" ? old.proposal : old.before;
  const tries = old?.at === "choosing" ? old.tries + 1 : 1;
  const mine = new AbortController();
  stop = mine;
  save({ at: "choosing", amount, tries, before });
  kapkaNative?.holdOn();
  try {
    if (tries > MAX_TRIES) throw new AiError("busy");
    const model = await activeModel();
    if (model === null) throw new AiError("invalid_key");
    const notes = freeNotes().map((note) => ({ id: note.id, text: textOf(note) }));
    let found: Suggested[] = [];
    for (let from = 0; from < notes.length; from += AT_ONCE) {
      setProgress(notes.length <= AT_ONCE ? null : { done: from, total: notes.length });
      const own = [...new Set([...listFolders(), ...found].map(({ name }) => name))];
      found = joinSuggested(found, await askPart(model, { notes: notes.slice(from, from + AT_ONCE), own, wishes: getSettings().sortWishes, amount }, mine.signal));
    }
    if (stop !== mine) return;
    const proposal = toProposal(found, listFolders(), randomUUID);
    const { t } = i18n();
    const view = viewOf(proposal);
    const isAny = hasRows(view);
    save(isAny ? { at: "ready", proposal } : null);
    if (!isOnScreen()) void notifyNow(t("folders"), titleOf(view, t));
    else if (!isAny) toast(titleOf(view, t));
  } catch (error) {
    // Stopped or thrown away by the person: that has been written already.
    if (stop !== mine) return;
    console.warn("suggest", error);
    save({ at: "failed", problem: problemOf(error), amount, before });
  } finally {
    if (stop === mine) { stop = null; setProgress(null); }
    kapkaNative?.letGo();
  }
};
const hasRows = ({ fresh, added }: ProposalView): boolean => fresh.length + added.length > 0;
/** Counts what the page shows. */
export const titleOf = ({ fresh }: ProposalView, t: ReturnType<typeof i18n>["t"]): string => (fresh.length > 0 ? t("foldersReady", { n: fresh.length }) : t("foldersEnough"));

const halt = (): void => { stop?.abort(); stop = null; setProgress(null); };
/** The x of the card. While it works: what was there before stays. A proposal: it goes. */
export const closeSuggest = (): void => {
  const now = read();
  halt();
  back(now === null || now.at === "ready" ? null : now.before);
};
export const retrySuggest = (): Promise<void> => { const now = read(); return startSuggest(now?.at === "failed" ? now.amount : null); };
/** At every start of the app. */
export const resumeSuggest = async (): Promise<void> => { const now = read(); if (now?.at !== "choosing") return; if (canSuggest()) await startSuggest(now.amount); else closeSuggest(); };
export const dropSuggest = (): void => { halt(); save(null); };
/** What the card says. A proposal whose notes have been placed or deleted since has nothing to show, and neither has its card. */
export const suggestNow = (): Exclude<Saved, { at: "ready" }> | { at: "ready"; view: ProposalView } | null => {
  const now = read();
  if (now?.at !== "ready") return now;
  const view = viewOf(now.proposal);
  return hasRows(view) ? { at: "ready", view } : null;
};
export const useSuggest = (): ReturnType<typeof suggestNow> => useLive(suggestNow);

const change = (edit: (proposal: Proposal) => Proposal): void => { const now = read(); if (now?.at === "ready") save({ at: "ready", proposal: edit(now.proposal) }); };
export const tickProposed = (id: string): void => change((proposal) => ({ ...proposal, folders: proposal.folders.map((one) => (one.id === id ? { ...one, isOn: !one.isOn } : one)) }));
export const nameProposed = (id: string, to: { name: string; icon: string }): void => change((proposal) => renameProposed(proposal, id, to, listFolders()));
export const tickRemoved = (id: string, isOn: boolean): void => change((proposal) => ({ ...proposal, removed: { ...proposal.removed, [id]: isOn } }));

/** The proposal on the notes as they are at this moment. */
const viewOf = (proposal: Proposal) => {
  const notes = freeNotes();
  const own = listFolders();
  const rows = movesOf(proposal, notes).map((row) => ({ ...row, titles: row.moves.map((id) => { const note = notes.find((one) => one.id === id); return note?.title.trim() || note?.body.trim().split("\n")[0] || ""; }) }));
  // A folder that the person made goes only when they say so.
  const empty = emptied(rows, notes, own).map((folder: Folder) => ({ ...folder, isOn: proposal.removed[folder.id] ?? (folder.isDefault || isMadeByKapka(folder.id)) }));
  return { fresh: rows.filter(({ ownId, moves }) => ownId === null && moves.length > 0), added: rows.filter(({ ownId, moves }) => ownId !== null && moves.length > 0), empty };
};
export type ProposalView = ReturnType<typeof viewOf>;
export const useProposal = (): ProposalView | null => useLive(proposalNow);
export const proposalNow = (): ProposalView | null => { const now = read(); return now?.at === "ready" ? viewOf(now.proposal) : null; };

/** One batch, told and taken back by the same row as "Sort notes". */
export const applySuggest = (): void =>
  write(() => {
    const view = proposalNow();
    if (view === null) return;
    const going = [...view.fresh, ...view.added].filter(({ isOn }) => isOn);
    const batchId = runActions([
      ...going.filter(({ ownId }) => ownId === null).map(({ id, name, icon, color }) => ({ type: "add_folder" as const, folderId: id, name, icon, color })),
      ...going.flatMap(({ id, moves }) => moves.map((noteId) => ({ type: "set_folder" as const, noteId, folderId: id }))),
      ...view.empty.filter(({ isOn }) => isOn).map(({ id }) => ({ type: "remove_folder" as const, folderId: id })),
    ]);
    const count = batchId === null ? 0 : noteChanges(batchId).length;
    save(null);
    rememberTidy({ batchId, count, tags: [], seen: count, done: count, total: count, missed: 0, problem: null, isStopped: false });
  });

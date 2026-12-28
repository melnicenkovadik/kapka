import { useSyncExternalStore } from "react";
import { getNote, swapBody } from "@/db/notes";
import { aboutLine } from "@/db/settings";
import { speechLocale } from "@/i18n";
import type { EditAction, Tone } from "@/kapka-ai";
import { applyEdit, withoutEmpty, type Range } from "@/lib/ask";
import { checklistFrom } from "@/lib/heuristic";
import { activeModel, problemOf, type AiProblem } from "./ai";

export type EditAsk = { action: EditAction; instruction?: string; tone?: Tone };
/** One finished rewrite of a note, and the text to go back to. */
export type Done = { ask: EditAsk; before: string; after: string; /** Only the part that was rewritten. */ was: string; became: string; range: Range };
export type Edits = { work: { ask: EditAsk; at: "going" } | { ask: EditAsk; at: "failed"; problem: AiProblem; /** Of a chosen part: it is chosen again before another try. */ isPart: boolean } | null; past: Done[] };

const NONE: Edits = { work: null, past: [] };
const notes = new Map<string, Edits>();
const stops = new Map<string, AbortController>();
const watchers = new Set<() => void>();
const set = (id: string, patch: Partial<Edits>): void => {
  notes.set(id, { ...(notes.get(id) ?? NONE), ...patch });
  watchers.forEach((watcher) => watcher());
};
export const editsOf = (id: string): Edits => notes.get(id) ?? NONE;
/** Goes on when the page is closed: the result waits in the note. */
export const useEdits = (id: string): Edits =>
  useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => editsOf(id));

const answerTo = async (text: string, { action, instruction, tone }: EditAsk, signal: AbortSignal): Promise<string> => {
  // Splitting into lines needs no model, and the rules never lose a word.
  if (action === "checklist") return checklistFrom(text, new Date());
  const model = await activeModel();
  if (model === null) throw new Error("No model");
  return (await model.edit({ text, action, locale: speechLocale(), instruction, tone, about: aboutLine() }, { signal })).trim();
};

/** Rewrites the note, or a part of it, at once. Resolves with what was done, or null when it failed or was called off. */
export const editNote = async (id: string, ask: EditAsk, part?: Range): Promise<Done | null> => {
  const before = getNote(id)?.body ?? "";
  const range = part ?? { from: 0, to: before.length };
  const text = before.slice(range.from, range.to);
  if (text.trim() === "") return null;
  const stop = new AbortController();
  stops.get(id)?.abort();
  stops.set(id, stop);
  set(id, { work: { ask, at: "going" } });
  try {
    // "Add five empty items" may be the person's own request.
    const tidy = ask.action === "custom" ? (some: string) => some : withoutEmpty;
    const answer = tidy(await answerTo(tidy(text), ask, stop.signal));
    if (stop.signal.aborted) return null;
    // An answer to a text that is not there any more would throw away what the person wrote meanwhile.
    if (answer === "") throw new Error("Empty answer");
    const done: Done = { ask, before, after: applyEdit(before, range, ask.action, answer), was: text, became: answer, range };
    if (!swapBody(id, before, done.after)) throw new Error("The note has changed");
    set(id, { work: null, past: [...(notes.get(id)?.past ?? []), done] });
    return done;
  } catch (error) {
    if (stop.signal.aborted) return null;
    console.warn("edit", ask.action, error);
    set(id, { work: { ask, at: "failed", problem: problemOf(error), isPart: part !== undefined } });
    return null;
  }
};
export const cancelEdit = (id: string): void => {
  stops.get(id)?.abort();
  set(id, { work: null });
};
/** The steps that can still be taken back: the text is as the last one left it. */
export const stepsOf = ({ past }: Edits, body: string): Done[] => (past.at(-1)?.after === body ? past : []);
/** False when the text has changed since: it stays. */
export const undoEdit = (id: string): boolean => {
  const steps = stepsOf(editsOf(id), getNote(id)?.body ?? "");
  const last = steps.at(-1);
  if (last === undefined || !swapBody(id, last.after, last.before)) return false;
  set(id, { work: null, past: steps.slice(0, -1) });
  return true;
};
/** "Again": takes the last rewrite back and rewrites the same part once more. */
export const repeatEdit = async (id: string, ask: EditAsk): Promise<Done | null> => {
  const last = stepsOf(editsOf(id), getNote(id)?.body ?? "").at(-1);
  if (last === undefined) {
    set(id, { work: { ask, at: "failed", problem: problemOf(new Error("The note has changed")), isPart: true } });
    return null;
  }
  undoEdit(id);
  return editNote(id, ask, last.range);
};

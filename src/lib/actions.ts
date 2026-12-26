import type { StructureItem, StructureResult } from "./heuristic";
import { readPlace } from "./place";
import type { ItemKind, Repeat } from "./types";

/**
 * Everything a model may do to the notes. A model never calls code: its answer becomes a list of these,
 * and services/actions.ts checks each one and writes the good ones in one step that can be taken back.
 * A new folder is only proposed (`newFolderName`), and a checklist or a shorter text is a `set_clean_text`.
 */
export type Action =
  | { type: "set_title"; noteId: string; text: string }
  /** The words as they were said stay in `rawText`. */
  | { type: "set_clean_text"; noteId: string; text: string }
  | { type: "set_folder"; noteId: string; folderId: string; /** A weak model is no better at folders than the rules, so "Tidy up" may look at the note again. */ isWeak?: boolean; /** The person has named the folder, so nothing moves the note again. */ isAsked?: boolean }
  | { type: "add_tags"; noteId: string; tags: string[] }
  | { type: "add_reminder"; noteId: string; title: string; dueAt: number | null; allDay: boolean; repeat: Repeat | null; /** The words it was read from, see `StructureItem`. */ quote?: string }
  | { type: "add_event"; noteId: string; title: string; dueAt: number; allDay: boolean; repeat: Repeat | null; minutes: number | null; place: string; /** Minutes ahead that were asked for in words. */ lead?: number; quote?: string }
  /** The person has corrected the date in the note, and the plan follows its words. */
  | { type: "move_plan"; noteId: string; planId: string; dueAt: number; allDay: boolean; repeat: Repeat | null; quote?: string; /** Only the next time of a plan that repeats. */ isOnce?: boolean }
  /** The rules read it in a text that is not on the screen any more. Only a plan that nobody has touched. */
  | { type: "drop_plan"; noteId: string; planId: string }
  /** To the bin and no further: deleting for good is not something a model can do. Its plans hide with it. */
  | { type: "trash_note"; noteId: string }
  /** Only what is empty in a plan is filled, see `fillPlan`. */
  | { type: "fill_plan"; noteId: string; planId: string; kind: ItemKind; dueAt: number | null; allDay: boolean; repeat: Repeat | null; minutes: number | null; place: string }
  | { type: "merge_tags"; from: string; to: string }
  /** The id is made by the caller, so that the next actions can already use the folder. */
  | { type: "add_folder"; folderId: string; name: string; icon: string; color: string }
  /** Only an empty one. */
  | { type: "remove_folder"; folderId: string }
  | { type: "rename_folder"; folderId: string; name: string };

export type Offer = Omit<StructureItem, "dueAt"> & { dueAt: number | null };
type Sorted = { id: string; title: string; folderId: string | null };

export const toOffer = (item: StructureItem): Offer => {
  const place = item.kind !== "event" || (item.place ?? "") !== "" ? null : readPlace(item.title, item.quote);
  return { ...item, ...(place === null ? {} : { place }), dueAt: item.dueAt === null ? null : Date.parse(item.dueAt) };
};
export const planAction = (noteId: string, { kind, title, dueAt, allDay, repeat, minutes, place, lead, planId, movesId, quote }: Offer): Action =>
  planId !== undefined ? { type: "fill_plan", noteId, planId, kind, dueAt, allDay, repeat, minutes: minutes ?? null, place: place ?? "" }
    : movesId !== undefined && dueAt !== null ? { type: "move_plan", noteId, planId: movesId, dueAt, allDay, repeat, quote }
    : kind === "event" && dueAt !== null
      ? { type: "add_event", noteId, title, dueAt, allDay, repeat, minutes: minutes ?? null, place: place ?? "", lead, quote }
      : { type: "add_reminder", noteId, title, dueAt, allDay, repeat, quote };

/** What sorting one note comes to. What the person chose themselves stays; plans nobody is sure of are offered, not made. */
export const sortActions = (note: Sorted, result: StructureResult, { rewrite, ask, isWeak }: { rewrite: boolean; ask: boolean; isWeak?: boolean }): { actions: Action[]; offers: Offer[] } => {
  const plans = result.items.map(toOffer);
  const isOffer = (plan: Offer): boolean => plan.planId === undefined && (ask || plan.isDoubtful === true);
  return {
    actions: [
      ...(rewrite ? [{ type: "set_clean_text" as const, noteId: note.id, text: result.cleanText }] : []),
      ...(note.title.trim() === "" ? [{ type: "set_title" as const, noteId: note.id, text: result.title }] : []),
      ...(note.folderId === null && result.folderId !== null ? [{ type: "set_folder" as const, noteId: note.id, folderId: result.folderId, isWeak }] : []),
      ...(result.tags.length > 0 ? [{ type: "add_tags" as const, noteId: note.id, tags: result.tags }] : []),
      ...plans.filter((plan) => !isOffer(plan)).map((plan) => planAction(note.id, plan)),
    ],
    offers: plans.filter(isOffer),
  };
};

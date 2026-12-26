/**
 * Rules of the mirror that the server and the app must follow in the same way. Pure, so the app can copy this file as is.
 */
import type { MirrorChange, MirrorEdit } from "./contract";

export const recordKey = ({ type, id }: { type: string; id: string }): string => `${type}:${id}`;

/**
 * Splits pending changes, oldest first, into those to apply and those to skip. The phone wins: a change is skipped when it
 * touches a record that the phone has edited since the last sync, or was refused by the phone.
 * WHY: a skipped change also stops later ones on the same records, because they were built on top of it.
 */
export const splitChanges = (
  changes: readonly MirrorChange[],
  touched: Iterable<string>,
  refused: ReadonlySet<string> = new Set(),
): { apply: MirrorChange[]; skip: MirrorChange[] } => {
  const blocked = new Set(touched);
  const apply: MirrorChange[] = [];
  const skip: MirrorChange[] = [];
  for (const change of changes) {
    const keys = change.edits.map(recordKey);
    if (refused.has(change.id) || keys.some((key) => blocked.has(key))) {
      for (const key of keys) blocked.add(key);
      skip.push(change);
    } else {
      apply.push(change);
    }
  }
  return { apply, skip };
};

/** Steps that take changes back, in the order to run them. `before: null` means that the change made this record: remove it. */
export const undoSteps = (changes: readonly MirrorChange[]): MirrorEdit[] =>
  changes.flatMap((change) => change.edits).reverse();

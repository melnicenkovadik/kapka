import { write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";

/**
 * How often in a row a model on this phone did not work, whoever asked it: a new note, "Tidy up", an edit.
 * WHY one count for all: a phone that cannot run the model would otherwise close the app again with every new note.
 * On disk, because the worst failure is iOS closing the whole app in the middle of an answer. `isTrying` that is still there at the next start is such a failure.
 */
type Fuse = { id: string; fails: number; isTrying?: boolean };
const KEY = "engineFuse";
const LIMIT = 3;

const read = (id: string): Fuse => {
  const raw = kvGet(KEY);
  const fuse = raw === null ? null : (JSON.parse(raw) as Fuse);
  // Another model starts with a clean sheet.
  return fuse?.id === id ? fuse : { id, fails: 0 };
};
const save = ({ id, fails, isTrying = false }: Fuse): void =>
  write(() => (fails === 0 && !isTrying ? kvDelete(KEY) : kvSet(KEY, JSON.stringify({ id, fails, isTrying }))));

/** Nothing to clear, or it is about another model. */
const isCounted = (id: string): boolean => read(id).fails > 0 || read(id).isTrying === true;

/** The model is left alone until the person decides, see `EngineCard`. */
export const isBlown = (id: string): boolean => read(id).fails >= LIMIT;
export const engineStarts = (id: string): void => save({ ...read(id), isTrying: true });
/** Stopped by the person or by leaving the app: neither good nor bad. */
export const engineRests = (id: string): void => { if (read(id).isTrying === true) save({ ...read(id), isTrying: false }); };
export const engineWorked = (id: string): void => { if (isCounted(id)) save({ id, fails: 0 }); };
export const engineFailed = (id: string): void => save({ id, fails: read(id).fails + 1 });
/** One more try. If it fails too, the card is back at once and not after three more. */
export const mendEngine = (id: string): void => { if (isBlown(id)) save({ id, fails: LIMIT - 1 }); };
export const forgetEngine = (id: string): void => engineWorked(id);
/** Once at every start, before anything asks the model. */
export const countClosed = (): void => {
  const raw = kvGet(KEY);
  const fuse = raw === null ? null : (JSON.parse(raw) as Fuse);
  if (fuse?.isTrying === true) engineFailed(fuse.id);
};

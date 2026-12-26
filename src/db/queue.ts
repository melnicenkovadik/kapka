import { write } from "./client";
import { kvDelete, kvGet, kvSet } from "./kv";

/** Work that must outlive a closed app. An entry goes in before the work starts and comes out only when it is done. */
export const queue = <T extends { id: string }>(key: string) => {
  // Older versions kept plain ids.
  const list = (): (T | { id: string })[] => (JSON.parse(kvGet(key) ?? "[]") as (T | string)[]).map((entry) => (typeof entry === "string" ? { id: entry } : entry));
  const save = (entries: (T | { id: string })[]): void => write(() => (entries.length === 0 ? kvDelete(key) : kvSet(key, JSON.stringify(entries))));
  const drop = (id: string): void => save(list().filter((entry) => entry.id !== id));
  return { list, drop, put: (entry: T): void => save([...list().filter(({ id }) => id !== entry.id), entry]) };
};

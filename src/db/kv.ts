import { all, onRollback, run } from "./client";

// WHY: settings are read on every render of almost every screen, and one trip to the database costs milliseconds.
// The table is small and only this file writes to it, so it lives in memory.
let memory: Map<string, string> | null = null;
onRollback(() => { memory = null; });
const table = (): Map<string, string> => (memory ??= new Map(all<{ key: string; value: string }>("SELECT key, value FROM kv").map((row) => [row.key, row.value])));

export const kvGet = (key: string): string | null => table().get(key) ?? null;
export const kvSet = (key: string, value: string): void => {
  if (kvGet(key) === value) return;
  run("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
  table().set(key, value);
};
export const kvDelete = (key: string): void => {
  if (kvGet(key) === null) return;
  run("DELETE FROM kv WHERE key = ?", key);
  table().delete(key);
};

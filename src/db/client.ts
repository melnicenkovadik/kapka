import { openDatabaseSync, type SQLiteBindValue } from "expo-sqlite";
import { useMemo, useSyncExternalStore } from "react";
import { MIGRATIONS } from "./migrations";

const open = () => {
  const database = openDatabaseSync("kapka.db");
  database.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const applied = database.getFirstSync<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;
  MIGRATIONS.slice(applied).forEach((sql, index) => {
    database.withTransactionSync(() => {
      database.execSync(sql);
      database.execSync(`PRAGMA user_version = ${applied + index + 1}`);
    });
  });
  return database;
};

const database = open();

export type Row = Record<string, SQLiteBindValue>;
export const all = <T>(sql: string, ...params: SQLiteBindValue[]): T[] => database.getAllSync<T>(sql, params);
export const first = <T>(sql: string, ...params: SQLiteBindValue[]): T | null => database.getFirstSync<T>(sql, params);
export const run = (sql: string, ...params: SQLiteBindValue[]): number => database.runSync(sql, params).changes;

let version = 0;
let depth = 0;
const listeners = new Set<() => void>();
const rollbackListeners = new Set<() => void>();
/** A failed write is undone in the database; whoever keeps a copy in memory has to forget it. */
export const onRollback = (listener: () => void): void => { rollbackListeners.add(listener); };

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The only way to write: one transaction, then every open screen re-reads. Calls may be nested. */
export const write = <T>(action: () => T): T => {
  if (depth > 0) return action();
  let result: { value: T } | null = null;
  depth += 1;
  try {
    database.withTransactionSync(() => {
      result = { value: action() };
    });
  } catch (error) {
    rollbackListeners.forEach((listener) => listener());
    throw error;
  } finally {
    depth -= 1;
  }
  version += 1;
  listeners.forEach((listener) => listener());
  return (result as { value: T } | null)?.value as T;
};

const getVersion = () => version;

/** Runs a synchronous query and repeats it after every write. */
export const useLive = <T>(query: () => T): T => {
  "use no memo";
  const current = useSyncExternalStore(subscribe, getVersion);
  return useMemo(() => {
    // WHY: `current` is the invalidation signal; the query reads the database, not the number.
    void current;
    return query();
  }, [query, current]);
};

/** SQLite pages plus the write-ahead log, in bytes. */
export const databaseSize = (): number => {
  const pages = first<{ page_count: number }>("PRAGMA page_count")?.page_count ?? 0;
  const size = first<{ page_size: number }>("PRAGMA page_size")?.page_size ?? 0;
  return pages * size;
};

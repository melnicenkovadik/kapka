import { DatabaseSync } from "node:sqlite";

/** A real SQLite in memory for the tests. WHY not the sqlite3 program: a process for every query took minutes on a busy Mac. */
export const testDb = (): ((sql: string) => string) => {
  const db = new DatabaseSync(":memory:");
  return (sql) => {
    if (/^\s*(?:SELECT|WITH)\b/i.test(sql)) return JSON.stringify(db.prepare(sql).all());
    db.exec(sql);
    return "";
  };
};

import { randomUUID } from "expo-crypto";
import { all, first, run, write } from "./client";

export type Folder = { id: string; name: string; icon: string; color: string; position: number; isDefault: boolean; count: number };
type FolderRow = Omit<Folder, "isDefault"> & { is_default: number };

const SELECT = `SELECT f.id, f.name, f.icon, f.color, f.position, f.is_default,
  (SELECT count(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NULL) AS count FROM folders f`;
const toFolder = ({ is_default, ...row }: FolderRow): Folder => ({ ...row, isDefault: is_default === 1 });

export const listFolders = (): Folder[] => all<FolderRow>(`${SELECT} ORDER BY f.position, f.created_at`).map(toFolder);
export const getFolder = (id: string): Folder | null => {
  const row = first<FolderRow>(`${SELECT} WHERE f.id = ?`, id);
  return row === null ? null : toFolder(row);
};
export const customFolderCount = (): number => first<{ n: number }>("SELECT count(*) AS n FROM folders WHERE is_default = 0")?.n ?? 0;

export const createFolder = (input: { id?: string; name: string; icon: string; color: string; isDefault?: boolean }): string =>
  write(() => {
    const id = input.id ?? randomUUID();
    const position = first<{ n: number }>("SELECT coalesce(max(position), -1) + 1 AS n FROM folders")?.n ?? 0;
    run("INSERT INTO folders (id, name, icon, color, position, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id, input.name.trim(), input.icon, input.color, position, input.isDefault === true ? 1 : 0, Date.now());
    return id;
  });
export const updateFolder = (id: string, input: { name: string; icon: string; color: string }): void =>
  write(() => { run("UPDATE folders SET name = ?, icon = ?, color = ? WHERE id = ?", input.name.trim(), input.icon, input.color, id); });
export const deleteFolder = (id: string): void => write(() => {
  // Its notes are in no folder again, and that is nobody's choice for them.
  run("UPDATE notes SET placed_by = NULL WHERE folder_id = ?", id);
  run("DELETE FROM folders WHERE id = ?", id);
});
/** As it was, in its old place among the others. */
export const restoreFolder = ({ id, name, icon, color, position, isDefault }: Folder): void =>
  write(() => { run("INSERT OR IGNORE INTO folders (id, name, icon, color, position, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, name, icon, color, position, isDefault ? 1 : 0, Date.now()); });
export const moveFolder = (id: string, by: -1 | 1): void =>
  write(() => {
    const ids = listFolders().map((folder) => folder.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    ids.forEach((folderId, position) => run("UPDATE folders SET position = ? WHERE id = ?", position, folderId));
  });

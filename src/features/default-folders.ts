import { write } from "@/db/client";
import { createFolder, listFolders } from "@/db/folders";
import { i18n } from "@/i18n";

/** For the demo, and what "Tidy up" knows. */
export const STARTING_FOLDERS = [
  { key: "folderTodo", icon: "list", color: "warning" }, { key: "folderWork", icon: "work", color: "text" }, { key: "folderShopping", icon: "cart", color: "success" },
  { key: "folderHealth", icon: "heart", color: "danger" }, { key: "folderPersonal", icon: "person", color: "accent" },
] as const;
/** Offered next to them, and by "Tidy up" when there are notes for one. */
export const MORE_FOLDERS = [
  { key: "folderIdeas", icon: "bulb", color: "accent2" }, { key: "folderStudy", icon: "book", color: "accent" }, { key: "folderHome", icon: "home", color: "warning" },
  { key: "folderTravel", icon: "route", color: "accent2" }, { key: "folderMoney", icon: "wallet", color: "success" },
] as const;
const ALL = [...STARTING_FOLDERS, ...MORE_FOLDERS];
export type FolderKey = (typeof ALL)[number]["key"];
const ORDER: readonly FolderKey[] = ["folderTodo", "folderWork", "folderShopping", "folderIdeas", "folderHealth", "folderStudy", "folderHome", "folderTravel", "folderMoney", "folderPersonal"];
export const FOLDER_CHOICES = ORDER.flatMap((key) => ALL.filter((folder) => folder.key === key));

/** The first run shows these, and nothing is chosen for the person. */
const FIRST: readonly FolderKey[] = ["folderWork", "folderHome", "folderHealth", "folderShopping", "folderIdeas", "folderStudy", "folderMoney", "folderTravel"];
export const FIRST_FOLDERS = FIRST.flatMap((key) => ALL.filter((folder) => folder.key === key));
export const OWN_COLOR = "accent2";
/** Once: what the person touched, then what they named themselves. */
export const createFirstFolders = (keys: readonly FolderKey[], own: readonly string[]): void => {
  if (listFolders().length > 0) return;
  const { t } = i18n();
  write(() => {
    FIRST_FOLDERS.filter(({ key }) => keys.includes(key)).forEach(({ key, icon, color }) => createFolder({ name: t(key), icon, color, isDefault: true }));
    own.forEach((name) => createFolder({ name, icon: "folder", color: OWN_COLOR }));
  });
};

/** Once, in the language chosen on the first run. Later they are ordinary folders. */
export const createDefaultFolders = (keys: readonly FolderKey[] = STARTING_FOLDERS.map(({ key }) => key)): void => {
  if (listFolders().length > 0) return;
  const { t } = i18n();
  write(() => FOLDER_CHOICES.filter(({ key }) => keys.includes(key)).forEach(({ key, icon, color }) => createFolder({ name: t(key), icon, color, isDefault: true })));
};

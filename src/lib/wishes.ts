import { folderAt } from "./orders";

/**
 * Wishes from "About me" that need no model: "everything about Mark into School", "ремонт у папку Дім". Only a plain "this into that folder", and the folder has to be there.
 * "Recipes apart from shopping" or "fewer folders" is for the model.
 */
const RULE = /^\s*(?:(?:усе|все|нотатки|заметки|everything|all|notes)\s+)*(?:(?:про|о|об|about)\s+)?([\p{L}\p{N}'’ʼ -]{3,60}?)\s+(?:(?:клади|класти|складай|класть|put|goes|go)\s+)?(?:в|у|до|in|into|to)\s+(?:(?:папку|папці|папке|the\s+folder|folder)\s+)?(?=\S)/iu;
const stem = (word: string): string => word.toLowerCase().slice(0, Math.max(4, word.length - 2));
export const wishedFolder = <T extends { id: string; name: string }>(wishes: string, text: string, folders: readonly T[]): string | null => {
  const said = text.toLowerCase().split(/[^\p{L}\p{N}'’ʼ-]+/u);
  for (const wish of wishes.split(/[.;,\n]+/)) {
    const match = RULE.exec(wish);
    if (match === null) continue;
    const words = (match[1] ?? "").split(/\s+/).filter((word) => word.length > 2);
    const tail = wish.slice(match[0].length);
    const folder = folderAt(tail, folders);
    // Words after the name mean that more was said than a rule can follow.
    if (folder === null || !/^["»”]?\s*(?:folder|папку)?\s*$/iu.test(tail.slice(folder.to))) continue;
    if (words.length > 0 && words.every((word) => said.some((other) => other.startsWith(stem(word))))) return folder.id;
  }
  return null;
};

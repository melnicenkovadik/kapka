/** "Suggest folders" without React or the database: what a model is asked about many notes at once, what of its answer is believed, and what the person makes of it. */
export type Amount = "fewer" | "more" | null;
export type SuggestInput = { notes: readonly { id: string; text: string }[]; /** Names of the folders that are there. */ own: readonly string[]; wishes: string; amount: Amount };
export type Suggested = { name: string; icon: string; noteIds: string[] };

export const FOLDER_ICONS = ["folder", "person", "work", "bulb", "cart", "list", "home", "heart", "plane", "book", "star", "flame", "calendar", "mail", "camera", "palette", "globe", "lock"] as const;
/** Notes in one question. */
export const AT_ONCE = 60;
const LETTERS = 90;
/** One note is no topic. */
const LEAST = 2;
const MAX_NAME = 40;
const HOW_MANY = { fewer: "Use as few folders as you can, broad ones: three to five in all.", more: "Use narrow folders: seven to nine for thirty notes.", none: "Thirty notes usually need five to eight folders." } as const;

/** WHY only for a key: the model on the phone put 45 to 75 of 100 notes where a person would, four ways of asking in a row (qa/FOLDERS-EVAL.md). */
export const suggestTask = ({ own, wishes, amount }: SuggestInput): string =>
  `Put the person's notes into folders. The text is a numbered list of the notes. Return in "text" only JSON: {"folders":[{"name":"","icon":""}],"notes":[{"n":1,"folder":""}]}. ` +
  `"folders" are all the folders these notes need, "notes" has every note with the name of its folder. ` +
  `A folder is one lasting topic of this person: a project, a trip, a pet, a hobby, a person or a part of life. A name has one to three words in the language of the notes. ` +
  `Never two folders about the same thing. Never force a note into a folder about other things: give it "-" instead. ${HOW_MANY[amount ?? "none"]} ` +
  `"icon" is one of: ${FOLDER_ICONS.join(", ")}. ` +
  `The person already has these folders, use their exact names when they fit: ${JSON.stringify(own)}.` +
  (wishes.trim() === "" ? "" : ` The person asks to sort like this, and it matters more than the rules above: ${JSON.stringify(wishes.trim().slice(0, 300))}.`);
export const suggestText = ({ notes }: SuggestInput): string => notes.map(({ text }, at) => `${at + 1}. ${text.replace(/\s+/g, " ").trim().slice(0, LETTERS)}`).join("\n");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);
const nameOf = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().replace(/[.:]$/, "").slice(0, MAX_NAME) : "");
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Null when it is no answer at all. */
export const readSuggested = (answer: string, notes: SuggestInput["notes"]): Suggested[] | null => {
  let raw: unknown;
  // Some models put the JSON between fences.
  try { raw = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)); } catch { return null; }
  if (!isRecord(raw) || !Array.isArray(raw.notes)) return null;
  const icons = listOf(raw.folders).map(({ name, icon }) => ({ name: nameOf(name), icon: FOLDER_ICONS.find((one) => one === icon) ?? "folder" }));
  const found: Suggested[] = [];
  const seen = new Set<number>();
  for (const { n, folder } of listOf(raw.notes)) {
    const name = nameOf(folder);
    const note = typeof n === "number" ? notes[n - 1] : undefined;
    if (note === undefined || typeof n !== "number" || seen.has(n) || name.length < 2) continue;
    seen.add(n);
    const known = found.find((one) => sameName(one.name, name));
    if (known === undefined) found.push({ name, icon: icons.find((one) => sameName(one.name, name))?.icon ?? "folder", noteIds: [note.id] });
    else known.noteIds.push(note.id);
  }
  return found;
};
/** The next part joins what the parts before it have found. */
export const joinSuggested = (a: readonly Suggested[], b: readonly Suggested[]): Suggested[] => [
  ...a.map((one) => ({ ...one, noteIds: [...one.noteIds, ...(b.find(({ name }) => sameName(name, one.name))?.noteIds ?? [])] })),
  ...b.filter(({ name }) => !a.some((one) => sameName(one.name, name))),
];

type Own = { id: string; name: string; icon: string; color: string; count: number };
/** `ownId`: a folder that is there already. */
export type Proposed = Suggested & { id: string; color: string; isOn: boolean; ownId: string | null };
/** `removed`: what the person said about folders that stay empty; nothing is said about most. */
export type Proposal = { folders: Proposed[]; removed: Record<string, boolean> };
const COLORS = ["accent", "accent2", "success", "warning"] as const;
export const toProposal = (found: readonly Suggested[], own: readonly Own[], newId: () => string): Proposal => {
  const used = own.map(({ color }) => color);
  const folders = found.flatMap((one): Proposed[] => {
    const known = own.find(({ name }) => sameName(name, one.name));
    if (known !== undefined) return [{ ...one, name: known.name, icon: known.icon, id: known.id, color: known.color, isOn: true, ownId: known.id }];
    return one.noteIds.length < LEAST ? [] : [{ ...one, name: one.name.charAt(0).toUpperCase() + one.name.slice(1), id: newId(), color: "", isOn: true, ownId: null }];
  }).sort((a, b) => b.noteIds.length - a.noteIds.length);
  for (const folder of folders.filter(({ ownId }) => ownId === null)) {
    // The colour that is used least so far, the first of them when there are several.
    folder.color = COLORS.reduce((best, color) => (used.filter((one) => one === color).length < used.filter((one) => one === best).length ? color : best), COLORS[0] as string);
    used.push(folder.color);
  }
  return { folders, removed: {} };
};
/** A name that is taken joins the two: the notes go there. */
export const renameProposed = ({ folders, removed }: Proposal, id: string, change: { name: string; icon: string }, own: readonly Own[]): Proposal => {
  const folder = folders.find((one) => one.id === id);
  const name = nameOf(change.name);
  if (folder === undefined || name === "") return { folders, removed };
  const twin = folders.find((one) => one.id !== id && sameName(one.name, name));
  if (twin !== undefined) return { removed, folders: folders.filter((one) => one.id !== id).map((one) => (one === twin ? { ...one, isOn: true, noteIds: [...one.noteIds, ...folder.noteIds] } : one)) };
  const known = own.find((one) => sameName(one.name, name));
  return { removed, folders: folders.map((one) => (one.id !== id ? one : known === undefined ? { ...one, name, icon: change.icon } : { ...one, name: known.name, icon: known.icon, id: known.id, color: known.color, ownId: known.id, isOn: true })) };
};

/** What would really happen now: a note that is gone, or that the person has placed meanwhile, does not count. */
export const movesOf = ({ folders }: Proposal, notes: readonly { id: string; folderId: string | null }[]): (Proposed & { moves: string[] })[] =>
  folders.map((folder) => ({ ...folder, moves: folder.noteIds.filter((id) => notes.some((note) => note.id === id && note.folderId !== folder.id)) }));
/** Folders that have notes now and would have none. */
export const emptied = <T extends Own>(rows: readonly { id: string; isOn: boolean; moves: readonly string[] }[], notes: readonly { id: string; folderId: string | null }[], own: readonly T[]): T[] => {
  const going = rows.filter(({ isOn }) => isOn);
  const gets = new Set(going.filter(({ moves }) => moves.length > 0).map(({ id }) => id));
  const moving = new Set(going.flatMap(({ moves }) => moves));
  return own.filter(({ id, count }) => count > 0 && !gets.has(id) && notes.filter((note) => note.folderId === id && moving.has(note.id)).length === count);
};

import { isCatchAll } from "./heuristic";

/**
 * "Tidy up" without React or the database: what may be proposed for the notes a model has gone through.
 * The model only names a folder and tags for each note; whether that is worth a change is decided here.
 */
export type TidyNote = { id: string; title: string; folderId: string | null; tags: string[]; body: string; isVoice: boolean };
export type TidyFolder = { id: string; name: string; icon: string; color: string; isNew: boolean };
export type Guess = { noteId: string; folderId: string | null; tags: string[]; /** The person's own folder that words of the note point at, for when the model knows none. */ said?: string | null };
export type Change = { noteId: string; title: string; /** Where the note goes, or null when it only gets tags. */ to: string | null; /** Where it already is. */ from: string | null; tags: string[] };
export type TidyPlan = { folders: TidyFolder[]; changes: Change[]; texts: { noteId: string; /** The text it was made from. */ was: string; text: string }[] };

/** One note is not a reason for a new folder, and a tag used once finds nothing. */
const NEW_FOLDER_FROM = 3;
const TAG_FROM = 2;
/** Titles that tell a model what a folder is for. WHY fewer when there are many folders: they share a small window with the question. */
export const titlesFor = (folderCount: number, titles: readonly string[]): string[] => titles.slice(0, Math.min(4, Math.floor(30 / Math.max(1, folderCount)))).map((title) => title.slice(0, 40));
const MAX_NEW_TAGS = 2;

/** Capital letters and stutter of a dictation saved as it was said. Emphasis like "дуже дуже" stays. */
export const fixText = (text: string): string =>
  text
    .replace(/(?<![\p{L}\p{N}])((?:[\p{L}\p{N}'’]+ ){1,5}[\p{L}\p{N}'’]+)(?: \1)+(?![\p{L}\p{N}])/giu, "$1")
    .replace(/(?<![\p{L}\p{N}])(\p{L}{1,3})(?: \1)+(?![\p{L}\p{N}])/giu, "$1")
    .replace(/(^|\n|[.!?] +)(\p{Ll})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase());

type Place = Omit<Guess, "noteId">;
/**
 * First only the folders the person has, then, for a note that is about none of them, the new ones.
 * WHY not all in one list: "Home" won over the person's own "New flat", and a note sent to a "Money" that never appeared was left outside.
 * A model puts a blood test into "Personal" as gladly as anything else, so such a note stays there only when no new folder is really made for it.
 * Tags come from the second question alone: beside titles of other notes a model writes names of folders as tags, "tasks" on a note about a dentist.
 */
export const findPlace = async <T extends { id: string; name: string }>(ask: (folders: readonly T[]) => Promise<Place>, own: readonly T[], fresh: readonly T[]): Promise<Place> => {
  const first = own.length === 0 ? null : (await ask(own)).folderId;
  const mine = own.find(({ id }) => id === first);
  const { folderId, tags } = await ask(fresh);
  if (mine === undefined) return { folderId, tags };
  return isCatchAll(mine.name) ? { folderId: folderId ?? mine.id, tags, said: mine.id } : { folderId: mine.id, tags };
};

type Shelf = { id: string; name: string; notes: string[] };
/**
 * A new note that a model has put into "Personal" or "To do" gets a second look, now with titles of what lies in each folder.
 * WHY: by names alone a flat with no lift was "Personal" in all runs, although "New flat" stood in the list. Such folders take anything, so only they are doubted.
 */
export const surePlace = async (ask: (folders: readonly Shelf[]) => Promise<{ folderId: string | null }>, first: string | null, own: readonly Shelf[]): Promise<string | null> => {
  const isAny = (id: string | null): boolean => { const name = own.find((folder) => folder.id === id)?.name; return name !== undefined && isCatchAll(name); };
  if (!isAny(first) || !own.some(({ id, notes }) => notes.length > 0 && !isAny(id))) return first;
  const { folderId } = await ask(own);
  return folderId === null || isAny(folderId) ? first : folderId;
};

export const planTidy = (notes: readonly TidyNote[], folders: readonly TidyFolder[], guesses: readonly Guess[], tagsInUse: Readonly<Record<string, number>>): TidyPlan => {
  const folder = new Map(folders.map((item) => [item.id, item]));
  const guess = new Map(guesses.map((item) => [item.noteId, item]));
  const seen = notes.filter(({ id }) => guess.has(id));
  // Only what simple rules placed comes here with a folder. It never leaves a folder with a topic for one that takes anything.
  const target = ({ id, folderId }: TidyNote): string | null => {
    const to = folder.get(guess.get(id)?.folderId ?? "");
    return to === undefined || to.id === folderId || (folderId !== null && isCatchAll(to.name)) ? null : to.id;
  };
  const going = new Map<string, number>();
  for (const note of seen) { const to = target(note); if (to !== null) going.set(to, (going.get(to) ?? 0) + 1); }
  // Beside folders of one's own a new one has to be worth it. Without any, three notes on three topics would all stay where they are, and the button would do nothing.
  const newFrom = folders.some(({ isNew }) => !isNew) ? NEW_FOLDER_FROM : 1;
  const isWorth = (to: string | null): to is string => to !== null && (folder.get(to)?.isNew !== true || (going.get(to) ?? 0) >= newFrom);
  const uses = new Map(Object.entries(tagsInUse).map(([tag, count]) => [tag.toLowerCase(), count]));
  // A note with tags is found already. A model told to prefer tags in use only piles more on top: "#plans" on a note about pruning a tree.
  const added = (note: TidyNote): string[] => (note.tags.length > 0 ? [] : (guess.get(note.id)?.tags ?? []));
  for (const tag of seen.flatMap(added)) uses.set(tag.toLowerCase(), (uses.get(tag.toLowerCase()) ?? 0) + 1);
  const changes = seen.flatMap((note): Change[] => {
    const wanted = target(note);
    const to = isWorth(wanted) ? wanted : note.folderId === null ? (guess.get(note.id)?.said ?? null) : null;
    const tags = added(note).filter((tag) => (uses.get(tag.toLowerCase()) ?? 0) >= TAG_FROM).slice(0, MAX_NEW_TAGS);
    return to === null && tags.length === 0 ? [] : [{ noteId: note.id, title: note.title, to, from: note.folderId, tags }];
  });
  // The words of a dictation are put right in the notes that were looked at, and nowhere else.
  const texts = seen.filter(({ isVoice }) => isVoice).flatMap(({ id, body }) => { const text = fixText(body); return text === body ? [] : [{ noteId: id, was: body, text }]; });
  return { folders: folders.filter(({ id, isNew }) => !isNew || changes.some(({ to }) => to === id)), changes, texts };
};

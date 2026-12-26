import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { wavDurationMs } from "@/lib/wav";

/** The database keeps file names only: iOS moves the app container on every update. */
const folder = new Directory(Paths.document, "media");

const ensure = (): Directory => {
  if (!folder.exists) folder.create({ intermediates: true });
  return folder;
};

export const mediaFile = (name: string): File => new File(ensure(), name);
export const mediaUri = (name: string): string => mediaFile(name).uri;

const extensionOf = (uri: string, fallback: string): string => {
  const match = /\.([a-z0-9]{2,5})(?:[?#].*)?$/i.exec(uri);
  return (match?.[1] ?? fallback).toLowerCase();
};

export const importMedia = (uri: string, fallbackExtension: string): string => {
  const name = `${randomUUID()}.${extensionOf(uri, fallbackExtension)}`;
  new File(uri).copySync(mediaFile(name));
  return name;
};
export const writeMedia = (bytes: Uint8Array, extension: string, id: string = randomUUID()): string => {
  const name = `${id}.${extension}`;
  const file = mediaFile(name);
  if (!file.exists) file.create();
  file.write(bytes);
  return name;
};
export const deleteMedia = (names: string[]): void =>
  names.forEach((name) => {
    const file = mediaFile(name);
    if (file.exists) file.delete();
  });
export const listMedia = (): string[] => ensure().list().filter((entry): entry is File => entry instanceof File).map((file) => file.name);
export const mediaSize = (): number => ensure().size ?? 0;

/** A fresh file in the cache, for the system share sheet. */
export const exportFile = (name: string, content: string | Uint8Array): string => {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  return file.uri;
};

/** Copies nobody needs any more: pictures from the picker, dictation, exports. Not for the middle of a job that reads them. */
export const clearTemporary = (): void =>
  Paths.cache.list()
    .filter(({ name }) => ["ImagePicker", "DocumentPicker", "dictation"].includes(name) || /^kapka-.+\.(json|zip)$/.test(name))
    .forEach((entry) => entry.delete());

/**
 * A recording lives on disk from its first second: one folder per recording with its takes and the text so far.
 * The folder is removed only after the note is saved or the person throws it away, so a crash leaves it to be found.
 */
const drafts = new Directory(Paths.document, "recording");
const STATE = "state.json";
const NEXT = "state.json.new";
export type DraftState = { startedAt: number; /** What was heard. */ text: string; /** What was written by hand before the recording. */ typed?: string; takes: string[]; /** The page with the text, as it was left. Pictures by the names they have in the folder of the draft. */ page?: DraftPage };
export type DraftPage = { body: string; folderId: string | null; pictures: { uri: string; width: number; height: number }[] };
export type Draft = DraftState & { id: string; bytes: Uint8Array[]; durationMs: number };

export const draftFolder = (id: string): Directory => {
  const directory = new Directory(drafts, id);
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
};
export const saveDraftState = (id: string, state: DraftState): void => {
  const file = new File(draftFolder(id), NEXT);
  if (!file.exists) file.create();
  file.write(JSON.stringify(state));
  // WHY not in place: an app closed in the middle of writing would leave half a file. This way one of the two is always whole.
  file.moveSync(new File(draftFolder(id), STATE), { overwrite: true });
};
const isState = (value: unknown): value is DraftState =>
  typeof value === "object" && value !== null && "startedAt" in value && typeof value.startedAt === "number" && "text" in value && typeof value.text === "string" && "takes" in value && Array.isArray(value.takes);
/** Null for a file that is missing or broken: the sound beside it is still good. */
const readState = (file: File): DraftState | null => {
  if (!file.exists) return null;
  try {
    const state: unknown = JSON.parse(file.textSync());
    return isState(state) ? state : null;
  } catch (error) {
    console.warn("draft state", error);
    return null;
  }
};
const wavs = (directory: Directory): File[] =>
  directory.list().filter((entry): entry is File => entry instanceof File && entry.name.endsWith(".wav"));

export const readDraft = (id: string): Draft => {
  const directory = draftFolder(id);
  const state = readState(new File(directory, STATE)) ?? readState(new File(directory, NEXT)) ?? { startedAt: Date.now(), text: "", takes: [] };
  // The recorder without recognition writes elsewhere, so its takes are listed in the state file.
  const files = [...wavs(directory), ...state.takes.map((uri) => new File(uri)).filter((take) => take.exists)]
    .sort((a, b) => (a.creationTime ?? 0) - (b.creationTime ?? 0));
  const bytes = files.map((take) => take.bytesSync()).filter((take) => wavDurationMs(take) > 0);
  // iOS moves the app on every update, so only the names are kept.
  const page = state.page === undefined ? undefined : { ...state.page, pictures: state.page.pictures.map((picture) => ({ ...picture, uri: new File(directory, picture.uri).uri })) };
  return { ...state, page, id, bytes, durationMs: bytes.reduce((sum, take) => sum + wavDurationMs(take), 0) };
};
/** The text page writes this whenever the person leaves the app: iOS closes it when a switch in Settings changes. `heard`: the words of the recording, if there are any. */
export const saveDraftPage = (id: string, page: DraftPage, heard: string): void => {
  const directory = draftFolder(id);
  const state = readState(new File(directory, STATE)) ?? { startedAt: Date.now(), text: "", takes: [] };
  const pictures = page.pictures.map(({ uri, width, height }) => {
    const name = `photo-${new File(uri).name}`.replace("photo-photo-", "photo-");
    const copy = new File(directory, name);
    if (!copy.exists) new File(uri).copySync(copy);
    return { uri: name, width, height };
  });
  saveDraftState(id, { ...state, text: heard === "" ? state.text : heard, page: { ...page, pictures } });
};
export const deleteDraft = (id: string): void => {
  const { takes } = readDraft(id);
  takes.map((uri) => new File(uri)).filter((take) => take.exists).forEach((take) => take.delete());
  draftFolder(id).delete();
};
export const listDrafts = (): string[] =>
  drafts.exists ? drafts.list().filter((entry): entry is Directory => entry instanceof Directory).map((directory) => directory.name) : [];

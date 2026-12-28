import { write } from "@/db/client";
import { queue } from "@/db/queue";
import { addImage, createNote, getNote, updateNote } from "@/db/notes";
import { speechLocale } from "@/i18n";
import { joinWav, wavDurationMs } from "@/lib/wav";
import { joinSpeech } from "@/lib/speech-text";
import type { NoteSource } from "@/lib/types";
import { deleteDraft, deleteMedia, importMedia, mediaUri, readDraft, writeMedia } from "./files";
import { processNote, setPoints } from "./pipeline";
import { awardCapture } from "./progress";
import { canPhoneHear } from "./phone-speech";
import { demoSpeech, isScripted, phoneSpeech, speechOrder, type SpeechEngine } from "./speech";

export type Picture = { uri: string; width: number; height: number };
type Capture = { source: NoteSource; body: string; title?: string; folderId?: string | null; pictures?: Picture[] };

const importPictures = (pictures: Picture[]) => pictures.map(({ uri, width, height }) => ({ file: importMedia(uri, "jpg"), width, height }));

/** Saves first, sorts after. Returns as soon as the note is safe. */
export const capture = ({ source, body, title, folderId, pictures = [] }: Capture): string => {
  const files = importPictures(pictures);
  const id = write(() => {
    const noteId = createNote({ source, body: body.trim(), title, folderId });
    files.forEach((file) => addImage({ noteId, ...file }));
    return noteId;
  });
  setPoints(id, awardCapture(id, source));
  void processNote(id);
  return id;
};

type Unheard = { id: string; /** How many times the app was closed while it was being read. */ tries?: number };
const unheard = queue<Unheard>("unheard");
/** A recording that closes the app every time must not do it at every start. It can still be read by hand. */
const MAX_TRIES = 3;
const listening = new Set<string>();
const hear = async (id: string): Promise<void> => {
  if (listening.has(id)) return;
  listening.add(id);
  // On the list before the work: an app closed in the middle goes on at the next start.
  const entry: Unheard | undefined = unheard.list().find((other) => other.id === id);
  const tries = (entry?.tries ?? 0) + 1;
  if (tries > MAX_TRIES) {
    listening.delete(id);
    unheard.drop(id);
    // What was typed beside the recording still gets its reminders.
    return getNote(id)?.engine === null ? processNote(id) : undefined;
  }
  unheard.put({ id, tries });
  let isOver = true;
  try {
    await transcribeNote(id);
  } catch (error) {
    console.warn("transcribe", error);
    // The sound is safe. It becomes text when the speech pack arrives.
    isOver = error instanceof SilentRecording;
    if (isOver) dropSlip(id);
  }
  listening.delete(id);
  if (isOver) unheard.drop(id);
  // It answered, only not with words: it waits for the speech pack as long as it takes.
  else unheard.put({ id });
  // What was typed beside the recording is sorted once without its words, not at every start.
  if (isOver || getNote(id)?.engine === null) await processNote(id, null, true);
};
/** At every start, and when the speech pack arrives: recordings that have no text yet get it. */
export const hearWaiting = async (): Promise<void> => {
  for (const { id } of unheard.list()) {
    if (getNote(id)?.rawText === "") await hear(id);
    else unheard.drop(id);
  }
};
/** The microphone was on for a moment on the way to the text page, and nobody spoke. */
const dropSlip = (id: string): void => {
  const note = getNote(id);
  if (note === null || note.audioFile === null || note.audioMs >= SLIP || note.body.trim() === "") return;
  updateNote(id, { audioFile: null, audioMs: 0 });
  deleteMedia([note.audioFile]);
};

/** The words of a recording that is not a note yet, for the text page. Null: this phone cannot tell yet. */
export const hearDraft = async (draftId: string): Promise<string | null> => {
  const { text, bytes } = readDraft(draftId);
  if (text !== "") return text;
  if (!canPhoneHear(speechLocale())) return null;
  let said = "";
  for (const take of bytes) {
    const file = writeMedia(take, "wav");
    said = joinSpeech(said, await phoneSpeech.transcribeFile(mediaUri(file), speechLocale()).finally(() => deleteMedia([file])));
  }
  return said;
};

/** Longer sound is read after saving: the person is waiting to speak on. */
const REREAD_MAX = 60_000;
const REREAD_WAIT = 10_000;
/** All that was said into a draft so far, in another language. Null: not now, it is read when the note is saved. */
export const readAgain = async (draftId: string, locale: string): Promise<string | null> => {
  const { bytes, durationMs } = readDraft(draftId);
  const sound = joinWav(bytes) ?? bytes[0];
  if (sound === undefined || durationMs > REREAD_MAX) return null;
  const file = writeMedia(sound, "wav");
  try {
    const read = readSound(mediaUri(file), locale).then((text) => text.trim());
    // Nothing is recorded meanwhile, so a recogniser that hangs must not keep the person waiting.
    return await Promise.race([read, new Promise<null>((resolve) => { setTimeout(() => resolve(null), REREAD_WAIT); })]);
  } catch (error) {
    console.warn("read again", error);
    return null;
  } finally {
    deleteMedia([file]);
  }
};

/** Shorter than this and without a word in it a recording is only the way to the text page. */
const SLIP = 2000;

/**
 * Turns a recording on disk into a note; used by Save and by crash recovery. `text`: the whole text, when the person had it on the text page.
 * `heard`: the words of the recording; null while nobody has read it, and then they come below the text later.
 */
export const captureRecording = (draftId: string, text?: string, pictures?: Picture[], heard: string | null = null): string => {
  const draft = readDraft(draftId);
  const known = heard ?? (draft.text === "" ? null : draft.text);
  const written = (text ?? draft.page?.body)?.trim();
  const shots = pictures ?? draft.page?.pictures ?? [];
  const all = joinWav(draft.bytes) ?? draft.bytes[0] ?? null;
  const isSilent = known === "" || (known === null && !canPhoneHear(speechLocale()));
  const isSlip = all !== null && written !== undefined && isSilent && wavDurationMs(all) < SLIP && (written !== "" || shots.length > 0);
  const sound = isSlip ? null : all;
  const audioFile = sound === null ? null : writeMedia(sound, "wav");
  const files = importPictures(shots);
  const said = (known ?? "").trim();
  const body = written ?? [(draft.typed ?? "").trim(), said].filter((part) => part !== "").join("\n\n");
  const source: NoteSource = sound !== null || said !== "" ? "voice" : body === "" ? "image" : "text";
  const id = write(() => {
    const noteId = createNote({ source, body, rawText: source === "voice" ? said : body, folderId: draft.page?.folderId, audioFile, audioMs: sound === null ? 0 : wavDurationMs(sound), createdAt: draft.startedAt });
    files.forEach((file) => addImage({ noteId, ...file }));
    return noteId;
  });
  deleteDraft(draftId);
  setPoints(id, awardCapture(id, source));
  void (known === null && audioFile !== null ? hear(id) : processNote(id));
  return id;
};

/** Recognition worked and there was nothing to recognise. */
export class SilentRecording extends Error {}

const readWithAny = async ([engine, ...rest]: SpeechEngine[], read: (engine: SpeechEngine) => Promise<string>): Promise<string> => {
  if (engine === undefined) throw new Error("No speech engine");
  try {
    return await read(engine);
  } catch (error) {
    console.warn("transcribe", engine.id, error);
    if (rest.length === 0) throw error;
    return readWithAny(rest, read);
  }
};

/** The others when the first one cannot: a missing language must not leave a note without text. */
const readSound = async (uri: string, locale: string): Promise<string> =>
  readWithAny((await isScripted()) ? [demoSpeech] : speechOrder(locale), (engine) => engine.transcribeFile(uri, locale));

/** Reads the saved sound again. False when the person changed the text meanwhile: it stays, and the words wait in `rawText`. Rejects with a reason the screen can show. */
export const transcribeNote = async (id: string): Promise<boolean> => {
  const note = getNote(id);
  if (note === null || note.audioFile === null) return true;
  const text = (await readSound(mediaUri(note.audioFile), speechLocale())).trim();
  if (text === "") throw new SilentRecording();
  const body = getNote(id)?.body ?? "";
  // What was written beside the words of the recording belongs to the note as well as they do.
  const next = note.rawText === "" ? [body.trimEnd(), text].filter((part) => part !== "").join("\n\n")
    : body.includes(note.rawText) ? body.replace(note.rawText, () => text) : body === note.body ? text : null;
  updateNote(id, { ...(next === null ? {} : { body: next }), rawText: text });
  return next !== null;
};

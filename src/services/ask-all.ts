import { randomUUID } from "expo-crypto";
import { useLive, write } from "@/db/client";
import { getFolder, listFolders } from "@/db/folders";
import { kvGet, kvSet } from "@/db/kv";
import { undoBatch } from "@/db/mirror";
import { getNote, listImages, listNotes, type Note } from "@/db/notes";
import { effectiveTime, listForNote } from "@/db/reminders";
import { getSettings, useSettings, type Settings } from "@/db/settings";
import { FOLDER_CHOICES } from "@/features/default-folders";
import { i18n, speechLocale } from "@/i18n";
import { AiError } from "@/kapka-ai";
import type { Action } from "@/lib/actions";
import { inLists, languageOf, LISTED, lookOn, MEDIUM, oneByOne, proposalOf, startAsk, STRONG, type AskedNote, type Judge, type Limits, type Proposal, type Search, type Wish } from "@/lib/ask-all";
import { FOREIGN } from "@/lib/languages/gloss";
import type { Foreign } from "@/lib/languages/words";
import type { Ask } from "@/lib/note-tasks";
import { kapkaNative } from "@modules/kapka-native";
import { runActions } from "./actions";
import { activeModel, problemOf, readySource, type AiProblem } from "./ai";
import { hasPhoneModels } from "./phone-fit";
import { phoneMind } from "./phone-ai";
import { activePhoneModel, modelToCome, usePhoneModels } from "./phone-models";
import { countLeaves, onScreen } from "./screen";
import { forgetLastTidy, rememberTidy } from "./tidy";

/**
 * Languages where the strong model may change notes: at least nine of ten changes it proposed were right (qa/ASK-EVAL.md). In the others it only searches.
 * An empty list turns all changes off: on notes of people nobody has tuned it on, 25 of 29 were right, and most of the needed ones were left out. "own" is Ukrainian, Russian and English.
 */
const CHANGES_IN: readonly (Foreign | "own")[] = [];
/** Whether any model changes notes in any language. */
export const hasChanges = CHANGES_IN.length > 0;
/**
 * Languages where a model in the phone searches at all: it showed at least 70 of 100 needed notes, and 80 of 100 it was sure of were right (qa/ASK-EVAL.md). Elsewhere there is no way in.
 */
const SEARCHES_IN: Record<"strong" | "small", readonly (Foreign | "own")[]> = { strong: ["own", "fr"], small: [] };
/** Of the phone. By name: a phone in Polish is in none of the lists, and was taken for one of ours. */
const phoneLanguage = (): Foreign | "own" | null => FOREIGN.find((language) => speechLocale().toLowerCase().startsWith(language)) ?? (/^(?:uk|ru|en)(?![a-z])/i.test(speechLocale()) ? "own" : null);
const searchesIn = (settings: Settings, language: Foreign | "own" | null): boolean => {
  // WHY the one that would really come: with little space it is the medium one, and Kapka Pro was sold for a search that then did not start.
  const model = modelToCome(settings.phoneModel);
  return model !== null && language !== null && SEARCHES_IN[model.isSmall === true ? "small" : "strong"].includes(language);
};
/** How long one search with a key lasts: each round costs the person money. In the phone it goes on until every note was looked at. */
const SEARCH_MS = 20_000;
/** The list on the screen changes no more often than this. */
const SHOW_MS = 500;

/** What answers about all notes now. The way through the internet does not: the consent for it was about one note at a time. */
export const askEngine = (settings: Settings = getSettings(), hasPro?: boolean): "model" | "key" | null => {
  const source = readySource(settings, hasPro);
  return source === "model" || source === "key" ? source : null;
};
/** A phone that runs no model and has no key gets no button, and so does one that searches badly in the language of the person. */
export const canAskAll = (settings: Settings): boolean =>
  askEngine(settings) === "key" || (hasPhoneModels && searchesIn(settings, phoneLanguage()));
/** Also when the free space or the model on its way changes. */
export const useCanAskAll = (): boolean => { usePhoneModels(); return canAskAll(useSettings()); };
/** Whether this very request can be answered. Asked before Kapka Pro is offered for it. */
export const canSearchFor = (request: string, settings: Settings = getSettings()): boolean =>
  askEngine(settings) === "key" || searchesIn(settings, phoneLanguage() === null ? null : languageOf(request, speechLocale()) ?? "own");
/** Whether the chosen model changes notes at all, in some language. */
export const mayChange = (settings: Settings = getSettings()): boolean => askEngine(settings) === "model" && activePhoneModel(settings.phoneModel)?.isSmall !== true && hasChanges;

/** The consent for a key was given for the notes that are sorted or edited. Here the texts of many others go to the vendor, so it is asked once more. */
const AGREED = "askKeyAgreed";
export const isKeyAgreed = (): boolean => kvGet(AGREED) === getSettings().keyVendor;
export const useKeyAgreed = (): boolean => useLive(isKeyAgreed);
export const agreeKey = (vendor: string): void => write(() => kvSet(AGREED, vendor));

const askedOf = (note: Note): AskedNote => {
  const folder = note.folderId === null ? undefined : getFolder(note.folderId)?.name;
  const photo = note.source === "image" ? listImages(note.id).map(({ ocrText }) => ocrText).join("\n") : "";
  return {
    id: note.id, text: [note.title, note.body, photo].filter((part) => part.trim() !== "").join("\n"), folderId: note.folderId, tags: note.tags, createdAt: note.createdAt, ...(folder === undefined ? {} : { folder }),
    plans: listForNote(note.id).filter(({ doneAt }) => doneAt === null).map((plan) => ({ id: plan.id, title: plan.title, dueAt: effectiveTime(plan), allDay: plan.allDay && plan.snoozedUntil === null, repeat: plan.repeat })),
  };
};

type Mind = { ask: Ask; judge: Judge; limits: Limits };
const mindOf = async (signal: AbortSignal): Promise<Mind> => {
  if (askEngine() === "key") {
    const model = await activeModel();
    const answer = model?.answer;
    if (answer === undefined) throw new AiError("invalid_key");
    const ask: Ask = async ({ system, examples, input, schema }) => {
      const shown = examples.map(({ role, content }) => `${role === "user" ? "Request" : "Answer"}: ${content}`).join("\n");
      // Not every vendor knows a limit on the length of a list.
      const json = JSON.parse(JSON.stringify(schema, (key, value: unknown) => (key === "maxItems" ? undefined : value))) as Record<string, unknown>;
      const raw = await answer({ system: shown === "" ? system : `${system}\nExamples:\n${shown}`, input, schema: json }, { signal });
      return raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    };
    return { ask, judge: inLists(ask), limits: LISTED };
  }
  const model = askEngine() === "model" ? activePhoneModel() : null;
  if (model === null) throw new AiError("bad_output");
  const limits = model.isSmall === true ? MEDIUM : STRONG;
  const { ask, sureOf } = phoneMind(model, signal);
  /** iOS stops the model together with the app. That says nothing about the note, so it is asked again on return. */
  const stays = <Question, Answer>(call: (question: Question) => Promise<Answer>) => async (question: Question): Promise<Answer> => {
    for (;;) {
      const leaves = countLeaves();
      try {
        return await call(question);
      } catch (error) {
        if (signal.aborted || countLeaves() === leaves) throw error;
        await onScreen();
      }
    }
  };
  return { ask: stays(ask), judge: oneByOne(stays(sureOf), limits), limits };
};

/** `wish` and `proposal` are what was understood and found; `search` goes on with "Look further". */
export type Found = { wish: Wish | null; search: Search | null; proposal: Proposal; /** It ended here because of this. What was found before is all there, and `search` goes on from the same note. */ problem?: AiProblem };
type From = { request: string; known?: Wish | undefined } | { search: Search };
/** Reads the request, then the notes, the nearest first; `onLook` gets what is found so far. Nothing in the notes changes here. */
export const lookThrough = async (from: From, signal: AbortSignal, onLook: (found: Found) => void): Promise<Found> => {
  const isKey = askEngine() === "key";
  if ("request" in from && !canSearchFor(from.request)) return { wish: null, search: null, proposal: { kind: "ask", why: "language" } };
  // A request to a server may still end after the person has left the app.
  if (isKey) kapkaNative?.holdOn();
  let last = "search" in from ? from.search : null;
  try {
    const { ask, judge, limits } = await mindOf(signal);
    const { wish, start } = "search" in from ? { wish: from.search.wish, start: from.search } : await startAsk(ask, {
      ...from, limits, now: new Date(), newId: randomUUID, locale: speechLocale(), folders: listFolders().map(({ id, name }) => ({ id, name })),
      notes: listNotes({ limit: 100_000 }).filter(({ sortState }) => sortState !== "sorting").map(askedOf).filter(({ text }) => text !== ""),
      canChange: (language) => mayChange() && CHANGES_IN.includes(language ?? "own"),
    });
    if ("kind" in start) return { wish, search: null, proposal: start };
    const begun = Date.now();
    let shownAt = 0;
    const show = (search: Search): void => {
      last = search;
      if (signal.aborted || Date.now() - shownAt < SHOW_MS) return;
      shownAt = Date.now();
      onLook({ wish, search, proposal: proposalOf(search) });
    };
    const search = await lookOn(judge, start, (looked) => signal.aborted || (isKey && looked > start.sure.length && Date.now() - begun > SEARCH_MS), show);
    const looked = search.sure.length - start.sure.length;
    // Only how fast it was: no words of the person here.
    if (looked > 0) console.warn("ask speed", { engine: isKey ? getSettings().keyVendor : activePhoneModel()?.id, looked, perSecond: Math.round((looked * 10_000) / Math.max(1, Date.now() - begun)) / 10 });
    return { wish, search, proposal: proposalOf(search) };
  } catch (error) {
    if (signal.aborted || last === null || last.sure.length === 0) throw error;
    console.warn("ask all", error);
    return { wish: last.wish, search: last, proposal: proposalOf(last), problem: problemOf(error) };
  } finally {
    if (isKey) kapkaNative?.letGo();
  }
};

/** The answer without the notes that went to Trash while it is on the screen, so that the count is right too. */
export const withoutGone = (proposal: Proposal): Proposal => {
  const isHere = (id: string): boolean => { const note = getNote(id); return note !== null && note.deletedAt === null; };
  if (proposal.kind === "find") return { ...proposal, noteIds: proposal.noteIds.filter(isHere), maybeIds: proposal.maybeIds.filter(isHere) };
  return proposal.kind === "change" ? { ...proposal, rows: proposal.rows.filter(({ noteId }) => isHere(noteId)), maybe: proposal.maybe.filter(({ noteId }) => isHere(noteId)) } : proposal;
};

export type Applied = { batchId: string | null; noteIds: string[]; /** Notes that the person has changed since they were looked at. */ missed: number };
/** Writes the ticked rows, as one batch. A note that is not the same any more is left alone. */
export const applyAsk = ({ rows, maybe, newFolder, folderAction }: Extract<Proposal, { kind: "change" }>, picked: ReadonlySet<string>, { notes }: Search): Applied =>
  write(() => {
    const seen = new Map(notes.map((note) => [note.id, JSON.stringify(note)]));
    const chosen = [...rows, ...maybe].filter(({ noteId }) => picked.has(noteId));
    const ready = chosen.filter(({ noteId }) => { const note = getNote(noteId); return note !== null && note.deletedAt === null && JSON.stringify(askedOf(note)) === seen.get(noteId); });
    const look = FOLDER_CHOICES.find(({ key }) => i18n().t(key).toLowerCase() === newFolder?.name.toLowerCase());
    const actions: Action[] = [
      ...(newFolder === null || ready.length === 0 ? [] : [{ type: "add_folder" as const, folderId: newFolder.id, name: newFolder.name, icon: look?.icon ?? "folder", color: look?.color ?? "accent" }]),
      ...(folderAction === null ? [] : [folderAction]), ...ready.flatMap((row) => row.actions),
    ];
    const batchId = runActions(actions);
    const noteIds = batchId === null ? [] : ready.map(({ noteId }) => noteId);
    if (noteIds.length > 0) rememberTidy({ batchId, count: noteIds.length, tags: [], seen: notes.length, done: 0, total: 0, missed: 0, problem: null, isStopped: false, isAsked: true });
    return { batchId, noteIds, missed: chosen.length - ready.length };
  });
export const undoAsk = (batchId: string): { left: number } => { const result = undoBatch(batchId); forgetLastTidy(); return result; };

/** A request that was left while the model is on its way waits in the field. */
const WAITS = "askWaits";
export const keepRequest = (request: string): void => write(() => kvSet(WAITS, request));
export const keptRequest = (): string => kvGet(WAITS) ?? "";

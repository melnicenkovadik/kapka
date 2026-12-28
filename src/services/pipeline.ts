import { kapkaNative } from "@modules/kapka-native";
import { useCallback, useSyncExternalStore } from "react";
import { useLive, write } from "@/db/client";
import { deleteFolder, getFolder, listFolders } from "@/db/folders";
import { batchNow, knownWords, undoBatch } from "@/db/mirror";
import { getNote, listImages, listNotes, listTags, restoreNote, setImageText, updateNote, type Note } from "@/db/notes";
import { listForNote } from "@/db/reminders";
import { kvGet, kvSet } from "@/db/kv";
import { queue } from "@/db/queue";
import { wishedFolder } from "@/lib/wishes";
import { aboutLine, getSettings } from "@/db/settings";
import { i18n, speechLocale, type Lang } from "@/i18n";
import { FOLDER_CHOICES } from "@/features/default-folders";
import { planAction, sortActions, toOffer, type Action, type Offer } from "@/lib/actions";
import type { TextModel } from "@/kapka-ai";
import { startOfDay, toOffsetIso } from "@/lib/dates";
import { detectLanguage, structureText, type StructureItem, type StructureResult } from "@/lib/heuristic";
import { corrections, isMaybeKnown, mergeSaid, newPlans, readShown, type Said } from "@/lib/new-plans";
import type { SortInput } from "@/lib/note-tasks";
import { splitAdded } from "@/lib/said-parts";
import { withApostrophesOf } from "@/lib/speech-text";
import { surePlace, titlesFor } from "@/lib/tidy";
import { asHeard, cleanFrom, nameFrom } from "@/lib/unsure-hours";
import { randomUUID } from "expo-crypto";
import { activeModel, canTidy, problemOf, type AiProblem } from "./ai";
import { BRIDGE_ENGINE } from "./bridge";
import { gonePlans, knownPlans, runActions } from "./actions";
import { isPro } from "./entitlement";
import { mediaUri } from "./files";
import { closeOrder, orderOf, takeOrders } from "./orders";
import { isModelComing } from "./phone-models";

/** Why the simple rules did the work instead of the chosen engine. */
export type Notice = AiProblem | null;
export type Run = { notice: Notice; /** Made for this note a moment ago. */ newFolder: string | null; points: number; /** What to take back with "Undo". */ batchId: string | null };

const runs = new Map<string, Run>();
const watchers = new Set<() => void>();
const setRun = (id: string, patch: Partial<Run>): void => {
  runs.set(id, { notice: null, newFolder: null, points: 0, batchId: null, ...runs.get(id), ...patch });
  watchers.forEach((watcher) => watcher());
};
export const useRun = (id: string): Run | undefined =>
  useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => runs.get(id));
/**
 * Plans nobody is sure of: an hour that reads two ways, a sentence the rules do not know, a photo. The person ticks them.
 * WHY in the database: a note may be saved with no screen after it (a late transcription, a locked phone, an app closed at once), and Home shows them then.
 */
type Offered = { id: string; offers?: Offer[]; /** Looked at and left without a tick: they stay in the note, and Home does not ask about them again. */ seen?: Offer[]; /** Thrown away by a swipe. Only the person's own "Sort again" may ask about them once more. */ gone?: Offer[] };
const offered = queue<Offered>("offers");
const offeredFor = (id: string): Offered | undefined => offered.list().find((entry) => entry.id === id);
const setOffers = (id: string, found: Offer[]): void => {
  const { seen, gone = [] } = offeredFor(id) ?? {};
  const offers = newPlans(found, gone);
  if (offers.length > 0 || gone.length > 0) offered.put({ id, offers, seen, gone });
  else offered.drop(id);
};
/** What still waits for an answer. A plan that was made of it, whatever the person did to it later, is an answer. */
export const offersOf = (id: string): Offer[] => {
  const offers = offeredFor(id)?.offers;
  return offers === undefined || getNote(id)?.deletedAt !== null ? [] : newPlans(offers, knownPlans(id));
};
/** For the page of the note. Yesterday's question is not asked any more. */
export const freshOffers = (id: string, now: number): Offer[] =>
  offersOf(id).filter(({ dueAt, repeat }) => dueAt === null || repeat !== null || dueAt >= startOfDay(now).getTime());
/** For Home: the notes whose offers nobody has seen. */
export const openOffers = (now: number): { id: string; offers: Offer[] }[] =>
  offered.list().map(({ id }) => ({ id, offers: newPlans(freshOffers(id, now), offeredFor(id)?.seen ?? []) })).filter(({ offers }) => offers.length > 0);
/** The person has seen them and left. WHY they are kept: a plan without a tick was gone for good, and nobody had been told. */
export const closeOffers = (id: string): void => {
  const entry = offeredFor(id);
  if (entry === undefined) return;
  const { offers = [], seen = [], gone = [] } = entry;
  if (gone.length === 0 && newPlans(offers, knownPlans(id)).length === 0 && !waiting.list().some((other) => other.id === id)) offered.drop(id);
  else offered.put({ id, offers, seen: [...seen, ...newPlans(offers, seen)], gone });
};
/** Thrown away by a swipe, one of them, and taken back with "Undo". */
const without = (offers: Offer[], offer: Offer): Offer[] => offers.filter((other) => JSON.stringify(other) !== JSON.stringify(offer));
export const dropOffer = (id: string, offer: Offer): void => offered.put({ ...offeredFor(id), id, offers: without(offersOf(id), offer), gone: [...(offeredFor(id)?.gone ?? []), offer] });
export const bringOfferBack = (id: string, offer: Offer): void => offered.put({ ...offeredFor(id), id, offers: [...offersOf(id), offer], gone: without(offeredFor(id)?.gone ?? [], offer) });
export const setPoints = (id: string, points: number): void => setRun(id, { points });

/** WHY: an outage is news once, not beside every new note. It is told again after the engine has worked in between, or when the person asks to sort again. */
const tellOnce = (notice: Notice, engine: string, isFirst: boolean): Notice => {
  const told = kvGet("outageTold") === "1";
  if (notice === "busy" && !told) write(() => kvSet("outageTold", "1"));
  if (notice === null && engine !== "heuristic" && told) write(() => kvSet("outageTold", "0"));
  return notice === "busy" && told && isFirst ? null : notice;
};

/** A recording becomes a note later than it was made, by days when it was found after a crash. */
const saidAt = (note: Note): number => note.createdAt + note.audioMs;
/** On a second sorting the words that were added since have a later "tomorrow" than the first ones. */
const partsOf = (note: Note, text: string): Said[] => {
  const at = saidAt(note);
  if (note.engine === null) return [{ text, at }];
  const { old, added } = splitAdded(asHeard(text, note.rawText), [note.rawText, knownWords(note.id)]);
  // ponytail: one date for all that was added, the last edit; a date for every sentence would need its own table.
  return [{ text: old, at }, { text: added, at: Math.max(at, note.updatedAt) }].filter((part) => part.text !== "");
};

/** The first one decides what doubtful letters are read as. */
const PHOTO_LANGUAGES: Record<Lang, string[]> = {
  en: ["en-US", "uk-UA", "ru-RU"], uk: ["uk-UA", "ru-RU", "en-US"], ru: ["ru-RU", "uk-UA", "en-US"], it: ["it-IT", "en-US"], es: ["es-ES", "en-US"], fr: ["fr-FR", "en-US"], de: ["de-DE", "en-US"],
};
/** Text inside photos: for search and for sorting. */
const readImages = async (note: Note, isFirst: boolean): Promise<Said[]> => {
  const parts: Said[] = [];
  for (const image of listImages(note.id)) {
    let text = image.ocrText;
    if (text === "" && kapkaNative !== null) {
      text = (await kapkaNative.recognizeText(mediaUri(image.file), PHOTO_LANGUAGES[i18n().lang])).trim();
      if (text !== "") setImageText(image.id, note.id, text);
    }
    parts.push({ text, at: isFirst ? saidAt(note) : Math.max(image.createdAt, saidAt(note)) });
  }
  return parts.filter(({ text }) => text !== "");
};

type How = { isFirst: boolean; fromPhoto: boolean; /** The words as they were said. A text that differs from them has the hand of the person in it. */ body: string; /** What the rules did a moment ago: this answer adds to it, in the same batch. */ before: string | null; /** The text that was read. When the note says something else by now, new plans are only offered. */ seen: string; isLast: boolean };
/** `shown`: the same answer with plans read from its own text, for when that text takes the place of the words as they were said. Null when there is nothing to choose. */
const apply = (id: string, said: StructureResult, engine: string, { isFirst, fromPhoto, body, before, seen, isLast }: How, shown: StructureResult | null = null, leads = false): string | null =>
  write(() => {
    const note = getNote(id);
    if (note === null) return null;
    const placed = before === null ? null : batchNow(before, id);
    // Undone or thrown away meanwhile: the note stays as the person left it.
    if (note.deletedAt !== null || placed?.isUndone === true) {
      // Never sorted is not the same as sorted: it is done when the note comes back from the bin, see `bringNoteBack`.
      updateNote(id, { sortState: note.engine === null ? "raw" : "sorted" });
      return before;
    }
    // What the person has touched since stays, and then new plans are only offered.
    const isUntouched = placed?.isAsLeft !== false && note.body === seen;
    // The rules' own title and text may be replaced, so the note is judged by what it was before them.
    // A plan that was unticked says nothing about the name: the one the rules gave may still get better.
    const isSameText = note.body === seen;
    const settings = getSettings();
    // Text from a photo stays with the photo, and an edited note is never rewritten.
    const rewrite = settings.tidyText && isFirst && isSameText && (placed?.before.body ?? note.body) === body && !fromPhoto && note.source === "voice";
    // One text on the screen, and the plans are read from it.
    const isShown = rewrite && shown !== null;
    const found = isShown ? shown : said;
    const own: Note = isUntouched ? { ...note, ...placed?.before } : placed === null ? note : { ...note, title: placed.title === note.title ? (placed.before.title ?? note.title) : note.title };
    // A model that leads gives the plans their names and dates, and what the rules made of the talk goes away.
    const isNew = isShown || (leads && isFirst && isUntouched);
    const old = isNew ? (placed?.plans ?? []).filter((plan) => plan.isAsLeft && !found.items.some(({ planId }) => planId === plan.id)) : [];
    const plans = found.items.filter(({ planId }) => planId === undefined || placed?.plans.some((plan) => plan.id === planId && plan.isAsLeft) === true).map((item) => ({ item, plan: toOffer(item) }));
    const known = knownPlans(id).filter((plan) => !old.some((other) => other.id === plan.id));
    const corrected = corrections(plans.map(({ plan }) => plan), known, isShown ? found.cleanText : seen);
    const gone = gonePlans(id);
    const items = plans.flatMap(({ item, plan }): StructureItem[] => {
      if (item.planId !== undefined) return [item];
      const change = corrected.get(plan);
      if (change?.isKnown === true) return [];
      const own = known.find((other) => other.id === change?.planId);
      // A plan that the person has moved by hand is moved again only when they say so.
      if (own !== undefined) { const left = own.was?.at(-1); return [{ ...item, movesId: own.id, ...(left?.dueAt === own.dueAt && left.repeat === own.repeat ? {} : { isDoubtful: true }) }]; }
      return [isMaybeKnown(plan, known) || newPlans([plan], gone).length === 0 || (isNew && isMaybeKnown(plan, gone)) ? { ...item, isDoubtful: true } : item];
    });
    // A folder that was asked for and is not here waits for the person, and an order that was taken back is not done by the model instead.
    const order = orderOf(id);
    const isHeld = engine !== "heuristic" && order !== null && (order.missing !== null || !order.isOn);
    // Folders and tags belong to the model. The rules only find dates.
    const wished = order === null && isFirst ? wishedFolder(settings.sortWishes, `${note.title}\n${note.body}`, listFolders()) : null;
    const result = isHeld ? { ...found, folderId: null, newFolderName: null, tags: order.isOn ? found.tags : [], items } : engine === "heuristic" ? { ...found, folderId: wished, newFolderName: null, tags: [], items } : wished !== null ? { ...found, folderId: wished, newFolderName: null, items } : { ...found, items };
    const name = result.newFolderName?.trim() ?? "";
    const ready = FOLDER_CHOICES.find(({ key }) => i18n().t(key).toLowerCase() === name.toLowerCase());
    const isWeak = !canTidy();
    const newFolder = name === "" || !isFirst || !isUntouched || note.folderId !== null ? null : randomUUID();
    const folder: Action[] = newFolder === null ? [] : [{ type: "add_folder", folderId: newFolder, name, icon: ready?.icon ?? "folder", color: ready?.color ?? "accent" }, { type: "set_folder", noteId: id, folderId: newFolder, isWeak }];
    const { actions, offers } = sortActions(own, result, { rewrite, ask: fromPhoto || !(isUntouched || isShown), isWeak });
    const batchId = runActions([...folder, ...old.map(({ id: planId }): Action => ({ type: "drop_plan", noteId: id, planId })), ...actions], before ?? undefined) ?? before;
    updateNote(id, { summary: result.summary, engine, ...(isLast ? { sortState: "sorted" as const } : {}) });
    setOffers(id, offers);
    setRun(id, { batchId, newFolder });
    return batchId;
  });

/** Puts the note where the person says. A folder made for it a moment ago goes away again if it stays empty. */
export const placeNote = (id: string, folderId: string | null): void =>
  write(() => {
    const order = orderOf(id);
    const newFolder = runs.get(id)?.newFolder ?? (order !== null && order.newName !== null ? order.folderId : null);
    updateNote(id, { folderId });
    if (newFolder === null || newFolder === folderId || getFolder(newFolder)?.count !== 0) return;
    deleteFolder(newFolder);
    setRun(id, { newFolder: null });
  });
/** Takes back what sorting did to the note and stops a model that is still at it. What the person has changed since stays; `left` counts it. */
export const undoSorting = (id: string): { left: number } => {
  const batchId = runs.get(id)?.batchId ?? null;
  const { left } = batchId === null ? { left: 0 } : undoBatch(batchId);
  waiting.drop(id);
  offered.drop(id);
  setRun(id, { batchId: null, newFolder: null });
  return { left };
};

/** Notes whose first sorting is not over: the model is on its way to the phone, or the app was closed in the middle. `batchId`: what the rules have done. */
type Waiting = { id: string; batchId?: string | null; tries?: number };
const waiting = queue<Waiting>("waitingForModel");
/** The person has seen what was done as they asked, and left. */
export const leaveOrder = (id: string): void => closeOrder(id, !waiting.list().some((entry) => entry.id === id) && getNote(id)?.sortState !== "sorting");
/** AI will still come to this note by itself. */
export const useIsWaiting = (id: string): boolean => useLive(useCallback(() => waiting.list().some((entry) => entry.id === id), [id]));
/** A model that closes the app every time must not do it for ever. */
const MAX_TRIES = 3;

/** What the rules find, each part of the text by its own clock. */
const readRules = (note: Note, parts: Said[]): StructureResult => {
  const whole = structureText(inputOf(note, parts.map(({ text }) => text).join("\n\n"), lastOf(parts)));
  return parts.length < 2 ? whole : { ...whole, items: parts.flatMap(({ text, at }) => structureText(inputOf(note, text, new Date(at))).items) };
};
/** Names, title and text with the apostrophes of the note. The marks of unsure hours are in the text and nowhere else. */
const styled = (answer: StructureResult, source: string): StructureResult => {
  const as = (text: string): string => withApostrophesOf(source, text);
  const name = (text: string): string => nameFrom(source, as(text));
  return {
    ...answer, title: name(answer.title), cleanText: cleanFrom(source, as(answer.cleanText)), items: answer.items.map((item) => ({ ...item, title: name(item.title) })),
    summary: answer.summary === null ? null : name(answer.summary), tags: answer.tags.map((tag) => nameFrom(source, tag)), newFolderName: answer.newFolderName === null ? null : nameFrom(source, answer.newFolderName),
  };
};
const lastOf = (parts: Said[]): Date => new Date(Math.max(...parts.map(({ at }) => at)));
/** One on a server reads speech better than the rules do, see `mergeLed`. */
const isLeader = ({ engine }: TextModel): boolean => !engine.startsWith("local/");
/** The model's answer with everything the rules found in the same words. The only way from a model to plans. */
const askModel = async (model: TextModel, input: SortInput, parts: Said[], rules: StructureItem[], signal?: AbortSignal): Promise<StructureResult & { /** Its own plans, before the rules joined them. */ alone: StructureItem[] }> => {
  // WHY: told that the phone speaks Russian, a model on a server gave a Ukrainian note a Russian name and Russian plans.
  const locale = isLeader(model) ? detectLanguage(input.text, input.locale) : input.locale;
  const answer = styled(await model.structure({ ...input, locale, now: toOffsetIso(input.now) }, { signal }), input.text);
  return { ...answer, alone: answer.items, items: mergeSaid(answer.items, rules, parts, input.now, isLeader(model)) };
};
/** Only the model on the phone: titles of other notes do not leave it. What went wrong here must not cost the answer that is already there. */
const placeAgain = async ({ place }: TextModel, input: SortInput, first: string | null): Promise<string | null> => {
  if (place === undefined || !canTidy()) return first;
  const folders = listFolders();
  const own = folders.map(({ id, name }) => ({ id, name, notes: titlesFor(folders.length, listNotes({ folderId: id, limit: 10 }).map(({ title }) => title).filter((title) => title !== "")) }));
  try {
    return await surePlace((among) => place({ ...input, now: toOffsetIso(input.now), folders: [...among] }), first, own);
  } catch (error) {
    console.warn("second look", error);
    return first;
  }
};
const inputOf = (note: Note, text: string, now: Date): SortInput => ({
  text: text.slice(0, 20_000), locale: speechLocale(), now, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, source: note.source,
  folders: listFolders().map((folder) => ({ id: folder.id, name: folder.name })), about: aboutLine(), wishes: getSettings().sortWishes, longTitles: getSettings().longTitles, tags: listTags().slice(0, 30).map(({ tag }) => tag),
});

/** "Find tasks" in Ask: only looks, the person picks. */
export const findPlans = async (note: Note, text: string, signal?: AbortSignal): Promise<{ engine: string; items: Offer[] }> => {
  const parts = partsOf(note, text);
  if (parts.length === 0) return { engine: "heuristic", items: [] };
  const rules = readRules(note, parts).items;
  const model = await activeModel();
  const items = model === null ? rules : (await askModel(model, inputOf(note, text, lastOf(parts)), parts, rules, signal)).items;
  return { engine: model?.engine ?? "heuristic", items: items.map(toOffer) };
};
/** The plans the person picked. Those the note already has are not made twice. */
export const addPlans = (noteId: string, plans: readonly Offer[]): { batchId: string | null; added: number } => {
  const count = listForNote(noteId).length;
  const batchId = runActions(plans.map((plan) => planAction(noteId, plan)));
  return { batchId, added: listForNote(noteId).length - count };
};

/**
 * Sorts a saved note. The rules place it at once, so its reminders are there whatever happens next; the model then adds to what they did.
 * `resumed`: a first sorting that goes on after a pause. `isAsSaid`: the words of its recording have only now become text, so nothing in it was added later.
 */
export const processNote = async (id: string, resumed: Waiting | null = null, isAsSaid = false, isAdded = false): Promise<void> => {
  // The words of the recording came while the note without them is being sorted: they get their turn right after it.
  if (isAsSaid && getNote(id)?.sortState === "sorting") return heardLate.put({ id });
  await sortOnce(id, resumed, isAsSaid, isAdded);
  const late: Late | undefined = heardLate.list().find((entry) => entry.id === id);
  if (late === undefined || getNote(id)?.sortState === "sorting" || getNote(id)?.deletedAt != null) return;
  heardLate.drop(id);
  await sortOnce(id, null, late.isAdded !== true, late.isAdded);
};
/** Something was added to a note that is there already. While it is being sorted, the new part gets its turn right after. */
export const processAdded = async (id: string): Promise<void> => {
  if (getNote(id)?.sortState !== "sorting") return processNote(id, null, false, true);
  if (!heardLate.list().some((entry) => entry.id === id)) heardLate.put({ id, isAdded: true });
};
/** On disk, as the rest: an app closed in between must not lose the plans in those words. */
type Late = { id: string; /** Said into a note that was there, not the words of its recording. */ isAdded?: true };
const heardLate = queue<Late>("heardLate");
const sortOnce = async (id: string, resumed: Waiting | null, isAsSaid: boolean, isAdded = false): Promise<void> => {
  const note = getNote(id);
  if (note === null || note.deletedAt !== null || note.sortState === "sorting") return;
  const isFirst = note.engine === null || resumed !== null;
  const before = resumed?.batchId ?? null;
  const isPlaced = resumed !== null && note.engine !== null;
  updateNote(id, { sortState: "sorting" });
  setRun(id, { notice: null, newFolder: null, batchId: before });
  // Asked anew: what the person has left without a tick may be offered again. A model that goes on after the rules keeps their questions.
  // Something added to the note is not such a question: what was seen or thrown away stays so.
  if (!isPlaced && !isAdded) offered.drop(id);
  if (isFirst && !isPlaced) waiting.put({ id, batchId: null, tries: resumed?.tries });
  // A note thrown away meanwhile goes on when it is brought back.
  const finish = (): void => {
    if (getNote(id)?.deletedAt != null) return;
    waiting.drop(id);
    if (orderOf(id)?.isSeen === true) closeOrder(id, true);
  };
  try {
    if ((isFirst && !isPlaced) || isAsSaid) takeOrders(id);
    const photo = await readImages(note, isFirst);
    const fresh = getNote(id);
    if (fresh === null) return finish();
    const body = before === null ? fresh.body : (batchNow(before, id).before.body ?? fresh.body);
    const parts = [...(body.trim() === "" ? [] : isFirst || isAsSaid ? [{ text: asHeard(body.trim(), fresh.rawText), at: saidAt(fresh) }] : partsOf(fresh, body.trim())), ...photo];
    if (parts.length === 0) {
      updateNote(id, { sortState: "raw" });
      return finish();
    }
    const order = orderOf(id);
    // What is left without the orders is still as it was said. A list that was asked for is laid out already.
    const asSaid = order !== null && order.isOn && !order.isList ? order.rest : fresh.rawText;
    const how: How = { isFirst, fromPhoto: photo.length > 0 && fresh.body.trim() === "", body: asSaid, before, seen: fresh.body, isLast: false };
    // Text from a photo is read together with the words and never becomes a part of them.
    const cleaned = photo.length > 0 && body.trim() !== "" ? structureText(inputOf(fresh, body.trim(), new Date(saidAt(fresh)))).cleanText : null;
    const read = readRules(fresh, parts);
    const rules = { ...read, cleanText: cleaned ?? read.cleanText };
    const model = await activeModel();
    if (model === null) {
      const batchId = isPlaced ? before : apply(id, rules, "heuristic", { ...how, isLast: true });
      if (isPlaced) updateNote(id, { sortState: "sorted" });
      if (isFirst && isPro() && isModelComing() && getSettings().aiSource === "model") waiting.put({ id, batchId });
      else finish();
      return;
    }
    const placed = isFirst && !isPlaced ? apply(id, rules, "heuristic", how) : before;
    const left = getNote(id);
    if (left === null || left.deletedAt !== null) return finish();
    if (isFirst) {
      const tries = (resumed?.tries ?? 0) + (model.engine === BRIDGE_ENGINE ? 0 : 1);
      if (tries > MAX_TRIES) {
        updateNote(id, { sortState: "sorted" });
        return finish();
      }
      waiting.put({ id, batchId: placed, tries });
    }
    try {
      const plans = placed === null ? [] : batchNow(placed, id).plans;
      const idOf = (item: StructureItem): string | undefined => plans.find(({ title, dueAt }) => title === item.title.trim() && dueAt === toOffer(item).dueAt)?.id;
      const known = rules.items.map((item) => ({ ...item, planId: idOf(item) }));
      const text = parts.map((part) => part.text).join("\n\n");
      const input = inputOf(fresh, text, lastOf(parts));
      const answer = await askModel(model, input, parts, known);
      const found = { ...answer, cleanText: cleaned ?? answer.cleanText, folderId: fresh.folderId === null ? await placeAgain(model, input, answer.folderId) : answer.folderId };
      const plansShown = isFirst && found.cleanText !== rules.cleanText ? readShown(found.alone, found.cleanText, parts, (some) => readRules(fresh, some).items.map((item) => ({ ...item, planId: idOf(item) }))) : null;
      const shown = plansShown === null ? null : { ...found, items: plansShown };
      apply(id, shown === null ? { ...found, cleanText: rules.cleanText } : found, model.engine, { ...how, before: placed, seen: left.body, isLast: true }, shown, isLeader(model));
      tellOnce(null, model.engine, isFirst);
    } catch (error) {
      console.warn("sorting", model.engine, error);
      // The way through the internet did not work: the note waits for the model on the phone, as without that way. Nothing to tell.
      if (isFirst && model.engine === BRIDGE_ENGINE) return updateNote(id, { sortState: "sorted" });
      // The rules never refuse, need no internet and cost nothing.
      if (!isFirst) apply(id, rules, "heuristic", how);
      updateNote(id, { sortState: "sorted" });
      setRun(id, { notice: tellOnce(problemOf(error), "heuristic", isFirst) });
    }
    finish();
  } catch (error) {
    console.warn("sorting", error);
    updateNote(id, { sortState: "failed" });
    finish();
  }
};

const resume = async ({ id }: { id: string }): Promise<void> => {
  // It may be over by now: another round takes the same list.
  const entry: Waiting | undefined = waiting.list().find((other) => other.id === id);
  if (entry === undefined) return;
  const note = getNote(id);
  if (note === null || (entry.batchId != null && batchNow(entry.batchId, id).isUndone)) return waiting.drop(id);
  await processNote(id, entry);
};
/** At every start, and when a model arrives: what was not finished goes on from what the rules did. What the person changed stays. */
export const sortWaiting = async (): Promise<void> => {
  for (const entry of waiting.list()) await resume(entry);
  for (const { id, isAdded } of heardLate.list() as Late[]) {
    if (getNote(id)?.deletedAt != null) continue;
    heardLate.drop(id);
    await sortOnce(id, null, isAdded !== true, isAdded);
  }
};

/** Out of the bin. A note that was thrown away before its first sorting, or in the middle of it, gets it now. */
export const bringNoteBack = (id: string): void => {
  restoreNote(id);
  if (waiting.list().some((entry) => entry.id === id)) void resume({ id });
  else if (getNote(id)?.sortState === "raw") void processNote(id);
};

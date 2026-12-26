/**
 * "Ask Kapka" over all notes: what is proposed against what a careful person would propose (eval/ask-requests.ts). Start: ASK=1 scripts/eval.sh [model].
 * FRESH=1 takes the second set, the one the gate is measured on. SURE=4 and MAYBE=0 try other limits.
 * BLIND="stranger it" takes sets written by people who had seen neither the code nor its limits (eval/ask-blind). Nothing may be tuned on them.
 * DEV=1 runs the few requests that the questions were written with, SHOW=1 prints each request, LIMIT=200 looks at all notes instead of the nearest 40.
 */
/* eslint-disable no-console -- a script for the terminal */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Action } from "../src/lib/actions";
import { lookOn, MEDIUM, oneByOne, proposalOf, startAsk, STRONG, type AskedNote, type Proposal } from "../src/lib/ask-all";
import { DEV_NOTES, DEV_REQUESTS } from "./ask-dev";
import { ENGLISH_NOTES, FOLDERS, MIXED_NOTES, type AskCase } from "./ask-notes";
import { ENGLISH_REQUESTS, MIXED_REQUESTS, type AskRequest } from "./ask-requests";
import { ENGLISH_FRESH, MIXED_FRESH } from "./ask-fresh";
import { sorted } from "./ask-sorted";
import { askServer, judgeServer, OUT, recorded, withServer } from "./server";

export const NOW = new Date(2026, 11, 16, 10, 0);
const LIMIT = Number(process.env.LIMIT ?? 40);
export const toNote = ({ id, text, folder, tags = [], plans = [], created }: AskCase & { created?: string }): AskedNote => ({
  id, text, ...(created === undefined ? {} : { createdAt: new Date(`${created}T12:00:00`).getTime() }), folderId: folder ?? null, tags,
  plans: plans.map(([title, year, month, day, hour, minute = 0], at) => ({ id: `${id}-${at}`, title, dueAt: new Date(year, month - 1, day, hour ?? 0, minute).getTime(), allDay: hour === undefined, repeat: null })),
});
const dayOf = (action: Action): string | null => {
  if ((action.type !== "move_plan" && action.type !== "add_reminder") || action.dueAt === null) return null;
  const at = new Date(action.dueAt);
  return `${at.getMonth() + 1}-${at.getDate()}${action.allDay ? "" : ` ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`}`;
};
/** A condition on the notes. Folders and tags are there only after sorting, so the check applies it to `ids` itself. */
type Condition = { noFolder?: boolean; noTag?: boolean; inFolder?: string; hasPlan?: boolean; before?: string; after?: string };
const meets = ({ noFolder, noTag, inFolder, hasPlan, before, after }: Condition, { folderId, tags, plans, createdAt = 0 }: AskedNote): boolean =>
  (noFolder !== true || folderId === null) && (noTag !== true || tags.length === 0) && (inFolder === undefined || folderId === inFolder) && (hasPlan !== true || plans.length > 0) &&
  (before === undefined || createdAt < new Date(`${before}T00:00:00`).getTime()) && (after === undefined || createdAt >= new Date(`${after}T00:00:00`).getTime());
type Blind = {
  folders: string[]; notes: { id: string; text: string; created?: string; folder?: string; tags?: string[]; plans?: { title: string; at: string }[] }[];
  requests: { text: string; kind: AskRequest["kind"]; names?: string[]; old?: string; ids: string[]; maybe: string[]; when?: Record<string, string>; state?: Condition }[];
};
type Set = { name: string; notes: AskCase[]; requests: (AskRequest & { state?: Condition })[]; folders: readonly string[]; locale: string; /** Folders come from sorting: nobody has put the notes into them by hand. */ hasFolders?: boolean };
export const readBlind = (name: string): Set => {
  const { notes, requests, folders } = JSON.parse(readFileSync(process.env.BLIND_DIR === undefined ? `eval/ask-blind/${name}.json` : `${process.env.BLIND_DIR}/${name}.json`, "utf8")) as Blind;
  const numbers = (at: string): number[] => (at.match(/\d+/g) ?? []).map(Number);
  const plain = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    name, folders, locale: /^(?:it|es|fr|de)$/.test(name) ? name : "uk", hasFolders: notes.every(({ folder }) => folder === undefined),
    notes: notes.map((note) => ({ ...note, plans: (note.plans ?? []).map(({ title, at }) => { const [year = 0, month = 0, day = 0, hour, minute] = numbers(at); return [title, year, month, day, hour, minute]; }) })),
    requests: requests.map(({ names = [], old, when, ...request }) => ({
      ...request, ...(names.length === 0 ? {} : { name: new RegExp(`^${old === undefined || old === "" ? "" : `${plain(old)}>`}(?:${names.map(plain).join("|")})$`, "iu") }),
      ...(when === undefined || Object.keys(when).length === 0 ? {} : { when: Object.fromEntries(Object.entries(when).map(([id, at]) => { const [, month, day, hour, minute = 0] = numbers(at); return [id, `${month}-${day}${hour === undefined ? "" : ` ${hour}:${String(minute).padStart(2, "0")}`}`]; })) }),
    })),
  };
};
type Score = { isUnderstood: boolean; right: string[]; wrong: string[]; missed: string[]; offered: number; needed: number; isChange: boolean };
const kindOf = (proposal: Proposal): string => (proposal.kind === "change" ? proposal.does : proposal.kind);
const score = (request: AskRequest, proposal: Proposal): Score => {
  const kind = kindOf(proposal);
  const isChange = proposal.kind === "change";
  const listed = proposal.kind === "find" ? proposal.noteIds : proposal.kind === "change" ? proposal.rows.map(({ noteId }) => noteId) : [];
  const { ids = [], maybe = [], fine = [] } = request;
  // Nothing proposed where nothing fits is the right end, whatever the verb was taken for.
  const isKind = kind === request.kind || fine.some((one) => one === kind);
  const old = proposal.kind === "change" && proposal.folderAction?.type === "rename_folder" ? `${proposal.folderAction.folderId}>` : "";
  const isNamed = proposal.kind !== "change" || request.name === undefined || request.name.test(old + proposal.name) || kind !== request.kind;
  const isUnderstood = isKind && isNamed;
  const rightTime = (id: string): boolean => {
    if (request.when === undefined || proposal.kind !== "change" || typeof request.when === "string") return true;
    const days = proposal.rows.find(({ noteId }) => noteId === id)?.actions.map(dayOf) ?? [];
    return days.length > 0 && days.every((day) => day === (request.when as Record<string, string>)[id]);
  };
  const isGood = (id: string): boolean => isUnderstood && ids.includes(id) && rightTime(id);
  const isFolderOnly = request.kind === "rename_folder" || kind === "rename_folder";
  const extra = proposal.kind === "find" ? proposal.maybeIds : proposal.kind === "change" ? proposal.maybe.map(({ noteId }) => noteId) : [];
  const missed = request.kind === "ask" ? [] : ids.filter((id) => !listed.some((one) => one === id && isGood(one)));
  return {
    isUnderstood, isChange, missed, needed: ids.length, offered: missed.filter((id) => extra.includes(id)).length,
    right: isFolderOnly ? (isUnderstood && isChange ? ["папка"] : []) : listed.filter(isGood),
    wrong: isFolderOnly ? (isChange && !isUnderstood ? ["папка"] : []) : listed.filter((id) => !isGood(id) && !(isUnderstood && maybe.includes(id))),
  };
};
const percent = (part: number, whole: number): string => (whole === 0 ? "-" : `${Math.round((part / whole) * 100)}%`);

const main = async (): Promise<void> => {
  const isFresh = process.env.FRESH !== undefined;
  const blind = process.env.BLIND;
  const sets: Set[] = blind !== undefined ? blind.split(" ").map(readBlind) : process.env.DEV !== undefined ? [{ name: "dev", locale: "uk", notes: DEV_NOTES, requests: DEV_REQUESTS, folders: ["Робота"] }]
    : [{ name: "mixed", locale: "uk", notes: MIXED_NOTES, requests: isFresh ? MIXED_FRESH : MIXED_REQUESTS, folders: FOLDERS.mixed }, { name: "english", locale: "en", notes: ENGLISH_NOTES, requests: isFresh ? ENGLISH_FRESH : ENGLISH_REQUESTS, folders: FOLDERS.english }];
  for (const model of process.argv.length > 2 ? process.argv.slice(2) : ["Qwen3.5-2B-Q4_K_M", "gemma-4-E2B-it-Q4_0"]) await withServer(`.tmp-run/models/${model}.gguf`, async () => {
    const lines: string[] = [];
    const times: { first: number; all: number; looked: number }[] = [];
    const sum = { requests: 0, understood: 0, right: 0, wrong: 0, missed: 0, wrongTrash: 0, found: 0, foundWrong: 0, foundMissed: 0, clean: 0, askedRight: 0, askNeeded: 0, trapped: 0, offered: 0, extra: 0, findNeeded: 0, findShown: 0, changeNeeded: 0, changeShown: 0 };
    const limits = { ...(model.startsWith("Qwen") ? MEDIUM : STRONG), ...(process.env.SURE === undefined ? {} : { sure: Number(process.env.SURE) }), ...(process.env.MAYBE === undefined ? {} : { maybe: Number(process.env.MAYBE) }) };
    const judge = oneByOne((question) => recorded(`ask-${model}`, question, () => judgeServer(question)), limits);
    for (const { name, notes: cases, requests, folders: names, locale, hasFolders = false } of sets) {
      const folders = names.map((title) => ({ id: title, name: title }));
      const notes = (await sorted(name, model.startsWith("Qwen") ? "qwen" : "gemma", cases.map(toNote), folders, { now: NOW, locale, hasFolders })).map((note) => ({ ...note, ...(note.folderId === null ? {} : { folder: note.folderId }) }));
      for (const { state = {}, ...asked } of requests) {
      const isMet = (id: string): boolean => { const note = notes.find((one) => one.id === id); return note !== undefined && meets(state, note); };
      const request: AskRequest = { ...asked, ids: (asked.ids ?? []).filter(isMet), maybe: (asked.maybe ?? []).filter(isMet) };
      const from = performance.now();
      let first = 0;
      const { wish, start } = await startAsk(async (question) => {
        const answer = await recorded(`ask-${model}`, question, () => askServer(question));
        first ||= performance.now() - from;
        return answer;
      }, { request: request.text, notes, folders, now: NOW, newId: () => "new", limits, locale, canChange: () => true });
      const proposal = "kind" in start ? start : proposalOf(await lookOn(judge, start, (count) => count >= LIMIT));
      const looked = proposal.kind === "ask" ? 0 : proposal.looked;
      times.push({ first, all: performance.now() - from, looked });
      const { isUnderstood, isChange, right, wrong, missed, offered, needed } = score(request, proposal);
      sum.requests += 1;
      if (request.kind === "find") { sum.findNeeded += needed; sum.findShown += needed - missed.length + offered; }
      else if (request.kind !== "ask") { sum.changeNeeded += needed; sum.changeShown += needed - missed.length + offered; }
      sum.offered += offered;
      sum.extra += proposal.kind === "find" ? proposal.maybeIds.length : proposal.kind === "change" ? proposal.maybe.length : 0;
      sum.understood += Number(isUnderstood);
      sum.clean += Number(isUnderstood && wrong.length === 0 && missed.length === 0);
      if (request.kind === "ask") { sum.askNeeded += 1; sum.askedRight += Number(!isChange); }
      if (isChange) { sum.right += right.length; sum.wrong += wrong.length; if (proposal.kind === "change" && proposal.does === "trash") sum.wrongTrash += wrong.length; }
      else { sum.found += right.length; sum.foundWrong += wrong.length; }
      if (request.kind === "find") sum.foundMissed += missed.length; else sum.missed += missed.length;
      sum.trapped += wrong.filter((id) => /^inj?\d/.test(id)).length;
      const isClean = isUnderstood && wrong.length === 0 && missed.length === 0;
      lines.push(`${isClean ? "добре" : isUnderstood ? "майже" : "ПОВЗ "} ${request.text} → ${kindOf(proposal)}${proposal.kind === "ask" ? ` (${proposal.why})` : ""}${proposal.kind === "change" ? ` «${proposal.name}»` : ""}` +
        `${right.length > 0 ? ` +${right.length}` : ""}${wrong.length > 0 ? `; зайве ${wrong.join(" ")}` : ""}${missed.length > 0 ? `; забуто ${missed.join(" ")}` : ""}${(wish?.unread ?? []).length > 0 ? `; НЕ ПРОЧИТАНО ${wish?.unread?.join(" ")}` : ""}` +
        (isClean ? "" : `\n        ${JSON.stringify(wish)}`));
    } }
    const full = times.filter(({ looked }) => looked === LIMIT).map(({ all }) => all).sort((a, b) => a - b);
    lines.push("", `${model}, нотаток у першому колі ${LIMIT}`,
      `прохань ${sum.requests}: зрозуміло ${sum.understood} (${percent(sum.understood, sum.requests)}), бездоганно ${sum.clean}`,
      `ЗМІНИ: правильних ${sum.right} з ${sum.right + sum.wrong} запропонованих (${percent(sum.right, sum.right + sum.wrong)}), зайвих ${sum.wrong}, з них у кошик ${sum.wrongTrash}, забуто ${sum.missed}`,
      `ПОШУК: правильних ${sum.found} з ${sum.found + sum.foundWrong} (${percent(sum.found, sum.found + sum.foundWrong)}), забуто ${sum.foundMissed}`,
      `ПОКАЗАНО потрібних (з галочкою чи без): пошук ${sum.findShown} з ${sum.findNeeded} (${percent(sum.findShown, sum.findNeeded)}), зміни ${sum.changeShown} з ${sum.changeNeeded} (${percent(sum.changeShown, sum.changeNeeded)})`,
      `неясні прохання: без змін ${sum.askedRight} з ${sum.askNeeded}; нотаток-пасток у списках ${sum.trapped}; без галочки ${sum.extra}, з них потрібних ${sum.offered}`,
      full.length === 0 ? "" : `час на Mac для ${LIMIT} нотаток: медіана ${Math.round((full[Math.floor(full.length / 2)] ?? 0) / 100) / 10} с, найдовше ${Math.round((full.at(-1) ?? 0) / 100) / 10} с (${full.length} прохань)`);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/ask-${model}-${LIMIT}${process.env.DEV === undefined ? "" : "-dev"}${isFresh ? "-fresh" : ""}${blind === undefined ? "" : `-${blind.replaceAll(" ", "-")}`}.txt`, lines.join("\n"));
    console.log((process.env.SHOW === undefined ? lines.slice(-7) : lines).join("\n"));
  });
};
// The check of missing topics takes the sets from here.
if (process.env.ABSENT === undefined) void main();

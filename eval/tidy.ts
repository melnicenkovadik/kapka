/** Runs "Tidy up" on sets of notes: how many of the eight notes get the right folder, how many needless folders appear. Start: TIDY=1 scripts/eval.sh.
 * RULED=1: the notes begin where simple rules have put them, in "To do" and then in their right folder. How many leave for a wrong one. */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createOwnKeyModel } from "../src/kapka-ai";
import { toOffsetIso } from "../src/lib/dates";
import { placeNote } from "../src/lib/note-tasks";
import { findPlace, planTidy, titlesFor, type Guess, type TidyPlan, type TidyFolder, type TidyNote } from "../src/lib/tidy";
import { STRINGS } from "../src/i18n/strings";
import { saidFolder } from "../src/lib/heuristic";
import { askServer, isReplay, OUT, recorded, withServer } from "./server";
import { HELD_OUT, TIDY_SETS, type TidySet } from "./tidy-notes";

const NOW = new Date(2026, 11, 23, 9, 41);
/** As in src/features/default-folders.ts, which needs the database. */
const OFFERED = ["folderTodo", "folderWork", "folderShopping", "folderHealth", "folderPersonal", "folderIdeas", "folderStudy", "folderHome", "folderTravel", "folderMoney"] as const;
/** WHY: at temperature 0 the same question has the same answer, so each run after the first has the folders and their notes in another order, as another person would. */
const RUNS = 5;
/** The person's own key: every answer costs money, so two runs. */
const CLOUD = "gpt-6-luna";
const turned = <T>(list: readonly T[], by: number): T[] => list.map((_, index) => list[(index + by) % list.length] as T);

const cloud = createOwnKeyModel({ vendor: "openai", key: process.env.OPENAI_API_KEY ?? "replay", model: CLOUD });
type Choice = { id: string; name: string; notes?: string[] };
/** Both beginnings of RULED=1 ask the same questions. */
const known = new Map<string, ReturnType<typeof placeNow>>();
const placeBy: typeof placeNow = (...question) => {
  const key = JSON.stringify(question);
  const answer = known.get(key) ?? placeNow(...question);
  known.set(key, answer);
  return answer;
};
const placeNow = async (name: string, text: string, lang: 0 | 1, folders: readonly Choice[]): Promise<{ folderId: string | null; tags: string[] }> => {
  const input = { text, locale: lang === 0 ? "uk-UA" : "en-US", timezone: "Europe/Kyiv", source: "text" as const };
  if (name !== CLOUD) return placeNote((question) => recorded(`tidy-${name}`, question, () => askServer(question)), { ...input, now: NOW, folders });
  const request = { ...input, now: toOffsetIso(NOW), folders: folders.map(({ id, name: title }) => ({ id, name: title })) };
  return recorded(`tidy-${name}`, request, () => cloud.structure(request));
};

const planOf = async (name: string, set: TidySet, lang: 0 | 1, run: number, start: (index: number) => string | null): Promise<TidyPlan> => {
  const here = turned(set.folders, run).map((folder): TidyFolder & { notes: string[] } => ({ id: folder.name[lang], name: folder.name[lang], icon: "", color: "", isNew: false, notes: turned(folder.notes, run).map((note) => note[lang]) }));
  const fresh = OFFERED.map((key) => STRINGS[key][lang === 0 ? 1 : 0]).filter((title) => !here.some((folder) => folder.name === title)).map((title): TidyFolder => ({ id: title, name: title, icon: "", color: "", isNew: true }));
  const folders: TidyFolder[] = [...here.map(({ notes: _, ...folder }) => folder), ...fresh];
  const own = here.map(({ id, name: title, notes }) => ({ id, name: title, notes: titlesFor(here.length, notes.map((note) => note.split("\n")[0] ?? "")) }));
  const loose = set.loose.map(({ note }, index): TidyNote => ({ id: String(index), title: note[lang].split("\n")[0] ?? "", folderId: start(index), tags: [], body: note[lang].split("\n")[1] ?? "", isVoice: false }));
  const guesses = await Promise.all(loose.map(async (note): Promise<Guess> => {
    const text = `${note.title}\n${note.body}`;
    const ask = (choices: readonly Choice[]): ReturnType<typeof placeBy> => placeBy(name, text, lang, choices);
    const { folderId, tags, said = saidFolder(text, own) }: Omit<Guess, "noteId"> = name === CLOUD ? await ask(folders) : await findPlace<Choice>(ask, own, fresh.map(({ id, name: title }) => ({ id, name: title })));
    return { noteId: note.id, folderId, tags, said };
  }));
  return planTidy(loose, folders, guesses, {});
};
const tidyUp = async (name: string, set: TidySet, lang: 0 | 1, run: number): Promise<{ right: number; misplaced: number; needless: string[]; faults: string[] }> => {
  const plan = await planOf(name, set, lang, run, () => null);
  const wrong = set.loose.flatMap(({ to }, index) => {
    const got = plan.changes.find(({ noteId }) => noteId === String(index))?.to ?? null;
    return got === to[lang] ? [] : [`${set.loose[index]?.note[lang].split("\n")[0]}: ${got ?? "—"} (${to[lang]})`];
  });
  const needless = plan.folders.filter(({ isNew, id }) => isNew && !set.loose.some(({ to }) => to[lang] === id)).map(({ id }) => id);
  return { right: set.loose.length - wrong.length, misplaced: wrong.filter((fault) => !fault.includes(": — (")).length, needless, faults: wrong };
};

/** Of the notes that the rules have placed: moved right, moved wrong, left. A right place that is a folder still to be made is not begun from. */
const TODO = ["Справи", "To-do"] as const;
const ruled = async (name: string, set: TidySet, lang: 0 | 1, run: number): Promise<{ right: number; wrong: string[]; stayed: number }> => {
  const base: TidySet = set.folders.some((folder) => folder.name[lang] === TODO[lang]) ? set : { ...set, folders: [...set.folders, { name: [...TODO], notes: [] }] };
  const names = new Set(base.folders.map((folder) => folder.name[lang]));
  const total = { right: 0, wrong: [] as string[], stayed: 0 };
  for (const from of ["todo", "right"] as const) {
    const start = (index: number): string => { const to = base.loose[index]?.to[lang] ?? ""; return from === "todo" || !names.has(to) ? TODO[lang] : to; };
    const plan = await planOf(name, base, lang, run, start);
    base.loose.forEach(({ to }, index) => {
      if (from === "right" && !names.has(to[lang])) return;
      const got = plan.changes.find(({ noteId }) => noteId === String(index))?.to ?? null;
      if (got === null) total.stayed += 1;
      else if (got === to[lang]) total.right += 1;
      else total.wrong.push(`${to[lang]} [${start(index)}] → ${got}: ${base.loose[index]?.note[lang].split("\n")[0]}`);
    });
  }
  return total;
};

const main = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  const rows: string[] = [];
  const faults: string[] = [];
  const check = async (name: string): Promise<void> => {
    if (process.env.RULED !== undefined) {
      const sum = { right: 0, wrong: 0, stayed: 0 };
      for (const set of [...TIDY_SETS, ...HELD_OUT]) for (const lang of [0, 1] as const) for (let run = 0; run < 3; run += 1) {
        const { right, wrong, stayed } = await ruled(name, set, lang, run);
        sum.right += right; sum.stayed += stayed; sum.wrong += wrong.length;
        faults.push(...wrong.map((fault) => `${name} ${set.name} ${run + 1}: ${fault}`));
      }
      rows.push(`| ${name} | ${sum.right} | ${sum.wrong} (${((100 * sum.wrong) / (sum.right + sum.wrong)).toFixed(1)}%) | ${sum.stayed} |`);
      process.stdout.write(`${rows.at(-1)}\n`);
      return;
    }
    for (const set of process.env.HELD === undefined ? TIDY_SETS : HELD_OUT) for (const lang of [0, 1] as const) {
      const results = [];
      for (let run = 0; run < (name === CLOUD ? 2 : RUNS); run += 1) results.push(await tidyUp(name, set, lang, run));
      const right = results.map((result) => result.right);
      const mean = (values: number[]): string => (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1);
      rows.push(`| ${name} | ${set.name} | ${lang === 0 ? "uk" : "en"} | ${right.join(", ")} | ${mean(right)} | ${mean(results.map(({ misplaced }) => misplaced))} | ${results.map(({ needless }) => needless.length).join(", ")} |`);
      process.stdout.write(`${rows.at(-1)}\n`);
      results.forEach((result, run) => faults.push(`${name} ${set.name} ${lang === 0 ? "uk" : "en"} ${run + 1}: ${result.faults.join("; ")}${result.needless.length > 0 ? ` | зайві: ${result.needless.join(", ")}` : ""}`));
    }
  };
  for (const name of ["Qwen3.5-2B-Q4_K_M", "gemma-4-E2B-it-Q4_0", ...(process.env.OPENAI_API_KEY === undefined && !isReplay ? [] : [CLOUD])].filter((model) => wanted.length === 0 || wanted.includes(model))) {
    if (name === CLOUD) await check(name);
    else if (existsSync(`.tmp-run/models/${name}.gguf`)) await withServer(`.tmp-run/models/${name}.gguf`, () => check(name));
  }
  writeFileSync(`${OUT}/${process.env.RULED === undefined ? "tidy" : "ruled"}${wanted.length === 1 ? `-${wanted[0]}` : ""}.md`, `${rows.join("\n")}\n\n${faults.join("\n")}\n`);
};
void main();

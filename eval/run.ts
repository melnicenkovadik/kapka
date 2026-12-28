/** Runs the corpus through the rules, the phone models and OpenAI, and writes the table to .tmp-run/eval; the conclusions are in qa/ACTIONS-EVAL.md. Start it with scripts/eval.sh. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createOwnKeyModel } from "../src/kapka-ai";
import { toOffsetIso } from "../src/lib/dates";
import { structureText, type StructureInput, type StructureItem, type StructureResult } from "../src/lib/heuristic";
import { markDates, mergeSaid, readShown } from "../src/lib/new-plans";
import { sortNote } from "../src/lib/note-tasks";
import { findDates } from "../src/lib/length";
import { askServer, isReplay, OUT, recorded, withServer } from "./server";
import { CORPUS, isHeldOut, SAID_AT_ONCE, type Plan, type Sample } from "./corpus";

const NOW = new Date(2026, 11, 24, 10, 0);
const NAMES: Record<"uk" | "en", string[]> = { uk: ["Покупки", "Робота", "Ідеї", "Справи", "Особисте"], en: ["Shopping", "Work", "Ideas", "To-do", "Personal"] };
const LETTERS = ["S", "W", "I", "T", "P"];
const inputOf = ({ lang, text }: Sample): StructureInput => ({
  text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice",
  folders: NAMES[lang === "en" ? "en" : "uk"].map((name, index) => ({ id: LETTERS[index] ?? "", name })),
});

type Engine = (input: StructureInput) => Promise<StructureResult>;
type Outcome = { sample: Sample; index: number; result: StructureResult | null; error: string; seconds: number };

const when = ({ dueAt, allDay, repeat }: StructureItem): string => {
  if (dueAt === null) return "-";
  const [day = "", time = ""] = [dueAt.slice(5, 10), dueAt.slice(11, 16)];
  return `${day.startsWith("12-") ? day.slice(3) : day}${allDay ? "" : `T${time}`}${repeat === null ? "" : ` ${repeat}`}`;
};
type Score = { plan: Plan; item: StructureItem | null; isRight: boolean };
const isAsked = (item: StructureItem | null): boolean => item?.isDoubtful === true;
/** The date is right, but the plan is ticked where the person had to be asked. */
const isTooSure = (name: string) => ({ plan, item, isRight }: Score): boolean => isRight && !isAsked(item) && (plan[2] === "offer" || (plan[2] === "maybe" && name === "rules"));
/** Named a day in the text and is nowhere, neither as a plan nor as a question. */
const isLost = ({ plan, item }: Score): boolean => item === null && !plan[1].split("/").includes("-");
const score = ({ plans, may }: Sample, items: StructureItem[]): { scores: Score[]; extra: StructureItem[] } => {
  const free = [...items];
  const take = (fits: (item: StructureItem) => boolean): StructureItem | null => { const at = free.findIndex(fits); return at === -1 ? null : (free.splice(at, 1)[0] ?? null); };
  const fits = (plan: Plan) => (item: StructureItem): boolean => plan[1].split("/").includes(when(item));
  const right = plans.map((plan) => take((item) => plan[0].test(item.title) && fits(plan)(item)));
  const scores = plans.map((plan, index): Score => {
    const item = right[index] ?? null;
    return item === null ? { plan, item: take(({ title }) => plan[0].test(title)), isRight: false } : { plan, item, isRight: true };
  });
  return { scores, extra: free.filter(({ title }) => may?.test(title) !== true) };
};

const run = async (engine: Engine, atOnce = 1, texts = CORPUS): Promise<Outcome[]> => {
  const outcomes: Outcome[] = [];
  const queue = CORPUS.map((sample, index) => ({ sample, index })).filter(({ sample }) => texts.includes(sample));
  const work = async (): Promise<void> => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const started = performance.now();
      const { result, error } = await engine(inputOf(next.sample)).then((value) => ({ result: value, error: "" }), (reason: unknown) => ({ result: null, error: String(reason) }));
      outcomes.push({ ...next, result, error, seconds: (performance.now() - started) / 1000 });
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return outcomes.sort((a, b) => a.index - b.index);
};

const rules: Engine = async (input) => structureText(input);
const openAi = (model: string): Engine => {
  const text = createOwnKeyModel({ vendor: "openai", key: process.env.OPENAI_API_KEY ?? "replay", model });
  return async (input) => {
    const result = await recorded(model, input, () => text.structure({ ...input, now: toOffsetIso(input.now) }));
    // As in src/services/pipeline.ts: the plans are read from the text that is shown.
    const parts = [{ text: input.text, at: input.now.getTime() }];
    const shown = readShown(result.items, result.cleanText, parts, ([part]) => structureText({ ...input, text: part?.text ?? "" }).items);
    return shown === null ? { ...result, cleanText: structureText(input).cleanText, items: mergeSaid(result.items, structureText(input).items, parts, input.now, true) } : { ...result, items: shown };
  };
};

const percent = (part: number, whole: number): string => (whole === 0 ? "-" : `${Math.round((100 * part) / whole)}%`);
const report = (name: string, outcomes: Outcome[], base: Outcome[]): { row: string; faults: string[] } => {
  const rows = outcomes.map((outcome) => ({ ...outcome, ...score(outcome.sample, outcome.result?.items ?? []) }));
  const plans = rows.flatMap(({ scores }) => scores);
  const right = plans.filter(({ isRight }) => isRight).length;
  const held = rows.filter(({ index }) => isHeldOut(index)).flatMap(({ scores }) => scores);
  const wrong = plans.filter(({ item, isRight }) => item !== null && !isRight).length;
  const quiet = rows.filter(({ sample }) => sample.plans.length === 0);
  const made = (items: StructureItem[]): StructureItem[] => items.filter(({ isDoubtful }) => isDoubtful !== true);
  const invented = quiet.filter(({ extra }) => made(extra).length > 0).length;
  const extra = rows.filter(({ sample }) => sample.plans.length > 0).reduce((sum, row) => sum + made(row.extra).length, 0);
  // Two plans from one: the title of an extra plan is that of an expected one.
  const twice = rows.reduce((sum, { sample, extra: more }) => sum + made(more).filter(({ title }) => sample.plans.some(([name]) => name.test(title))).length, 0);
  const asked = rows.reduce((sum, row) => sum + row.extra.length - made(row.extra).length, 0);
  const lost = rows.reduce((sum, row) => {
    const before = score(row.sample, base[row.index]?.result?.items ?? []).scores;
    return sum + before.filter(({ isRight }, at) => isRight && row.scores[at]?.isRight !== true).length;
  }, 0);
  const events = plans.filter(({ plan, isRight }) => plan[2] === "event" && isRight);
  const folders = rows.filter(({ sample }) => sample.folder !== undefined);
  const tags = rows.filter(({ sample }) => sample.tags !== undefined);
  /** What the page shows: rows with a date whose words are not coloured in the text, and coloured words that no row was read from. */
  const seen = rows.map(({ result }) => {
    const items = (result?.items ?? []).map((item) => ({ dueAt: item.dueAt === null ? null : Date.parse(item.dueAt), allDay: item.allDay, quotes: [item.quote], title: item.title }));
    const { marks, bare } = markDates(result?.cleanText ?? "", NOW, items);
    const pale = findDates(result?.cleanText ?? "", NOW).filter(({ from }) => !marks.some((mark) => mark.from === from)).map(({ from, to }) => (result?.cleanText ?? "").slice(from, to));
    return { bare: bare.map(({ title }) => title), pale };
  });
  const errands = folders.filter(({ result }) => result?.folderId === "T").length;
  const seconds = rows.reduce((sum, row) => sum + row.seconds, 0) / rows.length;
  const cells = [
    name, plans.filter(isLost).length, wrong, twice, plans.filter(isTooSure(name)).length, `${right} / ${plans.length} (${percent(right, plans.length)})`, percent(held.filter(({ isRight }) => isRight).length, held.length), plans.length - right - wrong, lost,
    `${invented} / ${quiet.length}`, extra, asked, plans.filter(({ item, isRight }) => isRight && isAsked(item)).length, percent(events.filter(({ item }) => item?.kind === "event").length, events.length),
    percent(folders.filter(({ sample, result }) => result?.folderId != null && sample.folder?.includes(result.folderId)).length, folders.length),
    percent(tags.filter(({ sample, result }) => result?.tags.some((tag) => sample.tags?.test(tag)) === true).length, tags.length),
    percent(errands, folders.length), percent(rows.filter(({ result }) => result?.folderId === "T").length, rows.length), `${seen.reduce((sum, { bare }) => sum + bare.length, 0)} / ${seen.reduce((sum, { pale }) => sum + pale.length, 0)}`,
    rows.filter(({ error }) => error !== "").length, `${seconds.toFixed(1)} с`,
  ];
  const faults = rows.flatMap(({ sample, index, scores, extra: more, error }) => {
    const missed = scores.filter(({ isRight }) => !isRight).map(({ plan, item }) => `${plan[0].source} ${plan[1]} → ${item === null ? "немає" : when(item)}`);
    const added = more.map((item) => `${item.isDoubtful === true ? "питання" : "зайве"}: ${item.title} [${when(item)}]`);
    missed.push(...scores.filter(isTooSure(name)).map(({ plan }) => `${plan[0].source} ${plan[1]} → без питання`));
    added.push(...(seen[index]?.bare ?? []).map((title) => `рядок без виразу: ${title}`), ...(seen[index]?.pale ?? []).map((words) => `вираз без рядка: ${words}`));
    return missed.length + added.length === 0 && error === "" ? [] : [`${index}${isHeldOut(index) ? "*" : ""} ${sample.text}\n   ${[...missed, ...added, error].filter((part) => part !== "").join("\n   ")}`];
  });
  return { row: `| ${cells.join(" | ")} |`, faults };
};

const main = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  const base = await run(rules);
  const engines: [string, () => Promise<Outcome[]>][] = [
    ["rules", async () => base],
    ...["Qwen3-0.6B-Q4_0", "gemma-3-1b-it-Q4_K_M", "Qwen3-1.7B-Q4_K_M", "Qwen3.5-2B-Q4_K_M", "gemma-4-E2B-it-Q4_0", "gemma-4-E4B-it-Q4_0"].map((name): [string, () => Promise<Outcome[]>] =>
      [name, () => withServer(`.tmp-run/models/${name}.gguf`, () => run((input) => sortNote((question) => recorded(name, question, () => askServer(question)), input, name.startsWith("Qwen3.5"))))]),
    ...["gpt-6-luna"].map((name): [string, () => Promise<Outcome[]>] => [name, () => run(openAi(name), 6, CORPUS.filter(({ plans }) => plans !== SAID_AT_ONCE))]),
  ];
  for (const [name, work] of engines) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    if (name.startsWith("gpt") && process.env.OPENAI_API_KEY === undefined && !isReplay) continue;
    if (/gemma|Qwen/.test(name) && !existsSync(`.tmp-run/models/${name}.gguf`)) continue;
    const { row, faults } = report(name, await work(), base);
    writeFileSync(`${OUT}/${name}.md`, `${row}\n${faults.join("\n")}\n`);
    process.stdout.write(`${row}\n`);
  }
  const rows = engines.map(([name]) => `${OUT}/${name}.md`).filter(existsSync).map((file) => readFileSync(file, "utf8").split("\n")[0] ?? "");
  writeFileSync(`${OUT}/table.md`, [
    "| Рушій | Втрачено | Хибний час | Дубль | Мав спитати, а не спитав | Плани з правильною датою | На відкладених текстах | Не знайдено | Втрачено проти правил | Вигадано в текстах без планів | Зайві плани в інших | Зайві питання «Додати?» | Правильні плани, що чекають галочки | Подію названо подією | Папка | Мітка | У «Справах» серед нотаток із відомою папкою | У «Справах» з усіх | Рядок без виразу / вираз без рядка (не підсвічено) | Збої | Час на нотатку (Mac) |",
    `|${" --- |".repeat(21)}`, ...rows, "",
  ].join("\n"));
};
void main();

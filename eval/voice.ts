/** What of the things the buttons do comes out of a spoken phrase, for each engine. Start: VOICE=1 scripts/eval.sh. The table is in qa/VOICE-EVAL.md. */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createOwnKeyModel } from "../src/kapka-ai";
import { toOffer } from "../src/lib/actions";
import { toOffsetIso } from "../src/lib/dates";
import { structureText, type StructureInput, type StructureItem, type StructureResult } from "../src/lib/heuristic";
import { mergeSaid, readShown } from "../src/lib/new-plans";
import { sortNote } from "../src/lib/note-tasks";
import { readOrders } from "../src/lib/orders";
import { askServer, isReplay, OUT, recorded, withServer } from "./server";
import { FOLDERS, SAID, type Said } from "./voice-notes";

const NOW = new Date(2026, 11, 24, 10, 0);
const CLOUD = "gpt-6-luna";
const namesOf = ({ lang }: Said): string[] => FOLDERS[lang === "en" ? "en" : "uk"];
const inputOf = (said: Said): StructureInput => ({ text: said.text, locale: said.lang === "en" ? "en-US" : "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: namesOf(said).map((name) => ({ id: name, name })) });
/** As in src/lib/actions.ts, where every item becomes a plan. */
const placeOf = (item: StructureItem | undefined): string => (item === undefined ? "" : (toOffer(item).place ?? ""));
const when = ({ dueAt, allDay, repeat }: StructureItem): string =>
  dueAt === null ? "-" : `${dueAt.slice(5, 8) === "12-" ? dueAt.slice(8, 10) : dueAt.slice(5, 10)}${allDay ? "" : `T${dueAt.slice(11, 16)}`}${repeat === null ? "" : ` ${repeat}`}`;

/** Every thing that was asked for, one by one. */
const check = (said: Said, { items, folderId, newFolderName, tags, cleanText }: StructureResult): [what: string, isRight: boolean, got: string][] => {
  const { plans = [], folder, newFolder, tags: wanted, list, gone, kept, none } = said;
  const sure = items.filter(({ isDoubtful }) => isDoubtful !== true);
  const boxes = cleanText.split("\n").filter((line) => line.startsWith("- [")).length;
  return [
    ...plans.flatMap(({ title, when: at, kind, minutes, place, lead }): [string, boolean, string][] => {
      const named = sure.filter((item) => title.test(item.title));
      const item = named.find((one) => at.split("/").includes(when(one))) ?? named[0];
      const got = item === undefined ? "немає" : when(item);
      return [
        [at.includes(" ") ? "Повтор" : at === "-" ? "Справа без дати" : "Дата й час", at.split("/").includes(got), got],
        ...(kind === undefined ? [] : [["Саме подія", item?.kind === kind, String(item?.kind)] as [string, boolean, string]]),
        ...(minutes === undefined ? [] : [["Тривалість", item?.minutes === minutes, String(item?.minutes)] as [string, boolean, string]]),
        ...(place === undefined ? [] : [["Місце", place.test(placeOf(item)), placeOf(item)] as [string, boolean, string]]),
        ...(lead === undefined ? [] : [["Раннє сповіщення", item?.lead === lead, String(item?.lead)] as [string, boolean, string]]),
      ];
    }),
    ...(folder === undefined ? [] : [["Названа папка", folderId === folder, folderId ?? newFolderName ?? "немає"] as [string, boolean, string]]),
    ...(newFolder === undefined ? [] : [["Нова папка", newFolder.test(newFolderName ?? ""), newFolderName ?? folderId ?? "немає"] as [string, boolean, string]]),
    ...(wanted === undefined ? [] : [["Названі теги", wanted.every((tag) => tags.includes(tag)), tags.join(", ")] as [string, boolean, string]]),
    ...(list === undefined ? [] : [["Список із галочками", boxes === list, `${boxes} з ${list}`] as [string, boolean, string]]),
    ...(gone === undefined ? [] : [["Указівки немає в тексті", !gone.test(cleanText), cleanText] as [string, boolean, string]]),
    ...(kept === undefined ? [] : [["Слова нотатки на місці", kept.test(cleanText), cleanText] as [string, boolean, string]]),
    ...(none === undefined ? [] : [["Згадка папки не стає вказівкою", newFolderName === null, newFolderName ?? ""] as [string, boolean, string]]),
  ];
};

const openAi = async (input: StructureInput): Promise<StructureResult> => {
  const model = createOwnKeyModel({ vendor: "openai", key: process.env.OPENAI_API_KEY ?? "replay", model: CLOUD });
  const result = await recorded(`voice-${CLOUD}`, input, () => model.structure({ ...input, now: toOffsetIso(input.now) }));
  const parts = [{ text: input.text, at: input.now.getTime() }];
  const shown = readShown(result.items, result.cleanText, parts, ([part]) => structureText({ ...input, text: part?.text ?? "" }).items);
  return shown === null ? { ...result, cleanText: structureText(input).cleanText, items: mergeSaid(result.items, structureText(input).items, parts, input.now, true) } : { ...result, items: shown };
};
const local = (name: string) => (input: StructureInput): Promise<StructureResult> => sortNote((question) => recorded(`voice-${name}`, question, () => askServer(question)), input, name.startsWith("Qwen"));
/** As in src/services/orders.ts: what the note is told to be is done first, and the engine gets the words without it. */
const asSorted = async (engine: (input: StructureInput) => Promise<StructureResult>, input: StructureInput): Promise<StructureResult> => {
  const orders = readOrders(input.text, input.folders);
  if (orders === null) return engine(input);
  const { folder, tags, rest, isList } = orders;
  const result = await engine({ ...input, text: rest, folders: folder?.is === "new" ? [...input.folders, { id: folder.name, name: folder.name }] : input.folders });
  const place = folder === null ? {} : { folderId: folder.is === "own" ? folder.id : null, newFolderName: folder.is === "new" ? folder.name : null };
  return { ...result, ...place, tags: [...tags, ...result.tags], cleanText: isList ? rest : result.cleanText };
};
const run = async (engine: (input: StructureInput) => Promise<StructureResult>, atOnce = 1): Promise<(StructureResult | string)[]> => {
  const results: (StructureResult | string)[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (next < SAID.length) { const at = next; next += 1; results[at] = await asSorted(engine, inputOf(SAID[at] as Said)).catch(String); }
  }));
  return results;
};

const main = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const engines: [string, string, () => Promise<(StructureResult | string)[]>][] = [
    // As in src/services/pipeline.ts: folders and tags belong to a model.
    ["rules", "Без ШІ", () => run(async (input) => ({ ...structureText(input), folderId: null, newFolderName: null, tags: [] }))],
    ...([["Qwen3.5-2B-Q4_K_M", "Середня"], ["gemma-4-E2B-it-Q4_0", "Сильна"]] as const).map(([file, title]): [string, string, () => Promise<(StructureResult | string)[]>] => [file, title, () => withServer(`.tmp-run/models/${file}.gguf`, () => run(local(file)))]),
    [CLOUD, "Ключ OpenAI", () => run(openAi, 6)],
  ];
  const wanted = process.argv.slice(2);
  const table = new Map<string, Map<string, [right: number, all: number]>>();
  const names: string[] = [];
  for (const [name, title, work] of engines) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    if (name === CLOUD && process.env.OPENAI_API_KEY === undefined && !isReplay) continue;
    if (/gemma|Qwen/.test(name) && !isReplay && !existsSync(`.tmp-run/models/${name}.gguf`)) continue;
    names.push(title);
    const faults: string[] = [];
    let whole = 0;
    (await work()).forEach((result, index) => {
      const said = SAID[index] as Said;
      const checks = typeof result === "string" ? [["Відповідь", false, result] as [string, boolean, string]] : check(said, result);
      for (const [what, isRight] of checks) {
        const row = table.get(what) ?? table.set(what, new Map()).get(what);
        const [right, all] = row?.get(title) ?? [0, 0];
        row?.set(title, [right + Number(isRight), all + 1]);
      }
      const wrong = checks.filter(([, isRight]) => !isRight);
      if (wrong.length === 0) whole += 1;
      else faults.push(`${index} ${said.text}\n   ${wrong.map(([what, , got]) => `${what}: ${got.replaceAll("\n", " / ")}`).join("\n   ")}`);
    });
    table.set("Усе у фразі виконано", (table.get("Усе у фразі виконано") ?? new Map<string, [number, number]>()).set(title, [whole, SAID.length]));
    writeFileSync(`${OUT}/voice-${name}.md`, `${faults.join("\n")}\n`);
  }
  const rows = [...table].map(([what, row]) => `| ${what} | ${names.map((name) => row.get(name)?.join(" / ") ?? "-").join(" | ")} |`);
  const text = [`| Що сказано | ${names.join(" | ")} |`, `|${" --- |".repeat(names.length + 1)}`, ...rows, ""].join("\n");
  writeFileSync(`${OUT}/voice-table.md`, text);
  process.stdout.write(text);
};
void main();

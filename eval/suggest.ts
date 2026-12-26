/** "Suggest folders": does a model choose folders that a person would? Start: SUGGEST=1 scripts/eval.sh.
 * A folder counts for the topic that most of its notes have; a note is right when it lies in a folder of its topic. Names are read by a person: the table has them all. */
import { mkdirSync, writeFileSync } from "node:fs";
import { createOwnKeyModel } from "../src/kapka-ai";
import { readSuggested, suggestTask, suggestText, type SuggestInput } from "../src/lib/suggest";
import { MIXED, type MixedSet } from "./mixed-notes";
import { OUT, recorded } from "./server";

const RUNS = 3;
const CLOUD = "gpt-6-luna";
const turned = <T>(list: readonly T[], by: number): T[] => list.map((_, index) => list[(index * 7 + by * 11) % list.length] as T);
type Ask = (input: SuggestInput) => Promise<string>;
type Note = { id: string; topic: string; text: string };
type Shelf = { name: string; ids: string[] };

const score = (notes: Note[], shelves: Shelf[]): { right: number; of: number; kept: Shelf[] } => {
  const kept = shelves.filter(({ ids }) => ids.length >= 2);
  const topicOf = (id: string): string => notes.find((note) => note.id === id)?.topic ?? "";
  const main = new Map(kept.map(({ name, ids }) => { const topics = ids.map(topicOf); return [name, topics.reduce((best, topic) => (topics.filter((one) => one === topic).length > topics.filter((one) => one === best).length ? topic : best), topics[0] ?? "")]; }));
  const filed = notes.filter(({ topic }) => topic !== "-");
  return { right: filed.filter(({ id, topic }) => kept.some(({ name, ids }) => ids.includes(id) && main.get(name) === topic)).length, of: filed.length, kept };
};

const main = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  const rows: string[] = ["| Модель | Набір | Мова | Прогін | Папок | На місці | Не на місці |", "| --- | --- | --- | --- | --- | --- | --- |"];
  const names: string[] = [];
  const check = async (engine: string, set: MixedSet, lang: 0 | 1, run: number, ask: Ask): Promise<void> => {
    const notes = turned(set.notes.map(([topic, ...texts], at): Note => ({ id: String(at), topic, text: texts[lang] })), run);
    const own = (set.own ?? []).map((name) => name[lang]);
    const input: SuggestInput = { notes, own, wishes: "", amount: null };
    const found = readSuggested(await recorded(`suggest-${engine}`, [suggestTask(input), suggestText(input)], () => ask(input)), notes);
    if (found === null) throw new Error("no JSON");
    const { right, of, kept } = score(notes, found.map(({ name, noteIds }) => ({ name, ids: noteIds })));
    const titleOf = (id: string): string => notes.find((note) => note.id === id)?.text.split("\n")[0] ?? "";
    rows.push(`| ${engine} | ${set.name} | ${lang === 0 ? "uk" : "en"} | ${run + 1} | ${kept.length} | ${right} / ${of} | ${kept.flatMap(({ ids }) => ids).length - right} |`);
    process.stdout.write(`${rows.at(-1)}\n`);
    names.push(`${engine} ${set.name} ${lang === 0 ? "uk" : "en"} ${run + 1}`, ...kept.map(({ name, ids }) => `  ${name} (${found.find((one) => one.name === name)?.icon ?? ""}): ${ids.map(titleOf).join("; ")}`));
  };
  const key = process.env.OPENAI_API_KEY;
  if (key === undefined) throw new Error("OPENAI_API_KEY is needed: only a key does this");
  const engine = wanted[0] ?? CLOUD;
  const cloud = createOwnKeyModel({ vendor: "openai", key, model: engine });
  const ask: Ask = (input) => cloud.edit({ text: suggestText(input), action: "custom", instruction: suggestTask(input), locale: "uk-UA" });
  await Promise.all(MIXED.flatMap((set) => ([0, 1] as const).flatMap((lang) => Array.from({ length: RUNS }, (_, run) => check(engine, set, lang, run, ask).catch((error: unknown) => { rows.push(`| ${engine} | ${set.name} | ${lang} | ${run + 1} | ${String(error)} | | |`); })))));
  writeFileSync(`${OUT}/suggest-${engine}.md`, `${rows.join("\n")}\n\n${names.join("\n")}\n`);
};
void main();

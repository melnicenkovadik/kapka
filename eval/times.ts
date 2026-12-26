/** Days and hours in hard texts: how many are right, asked, missed, and wrong with a tick. Start it with TIMES=1 scripts/eval.sh [tester|fresh|second|third|fourth|fifth] [all]. MODEL=<name> asks a phone model as well, with REPLAY=1 its answers of the last run. LANGS="it es fr de" reads the texts in those languages instead: eval/four.ts, and eval/four-fresh.ts, which has "en" too. */
import { structureText, type StructureInput, type StructureItem } from "../src/lib/heuristic";
import { sortNote } from "../src/lib/note-tasks";
import { FOUR } from "./four";
import { FOUR_FRESH, FOUR_SECOND } from "./four-fresh";
import { FRESH } from "./fresh";
import { SECOND } from "./fresh-second";
import { THIRD } from "./fresh-third";
import { FOURTH } from "./fresh-fourth";
import { FIFTH } from "./fresh-fifth";
import { askServer, recorded, withServer } from "./server";
import { TESTER } from "./tester";
import { type Hard, judge, when, type Verdict } from "./times-score";

const NOW = new Date(2026, 11, 24, 10, 0);
const wanted = process.argv.slice(2);
const model = process.env.MODEL;
const read = async (input: StructureInput): Promise<StructureItem[]> =>
  (model === undefined ? structureText(input) : await sortNote((question) => recorded(model, question, () => askServer(question)), input, model.startsWith("Qwen3.5"))).items;

const LOCALES: Record<string, string> = { it: "it-IT", es: "es-ES", fr: "fr-FR", de: "de-DE", en: "en-US" };
const langs = (process.env.LANGS ?? "").split(/\s+/).filter((lang) => lang !== "");
const SETS: Record<string, Hard[]> = langs.length === 0 ? { tester: TESTER, fresh: FRESH, second: SECOND, third: THIRD, fourth: FOURTH, fifth: FIFTH }
  : Object.fromEntries(langs.flatMap((lang) => ([[lang, FOUR], [`${lang} fresh`, FOUR_FRESH], [`${lang} second`, FOUR_SECOND]] as const).flatMap(([name, sets]) => Object.entries<Hard[]>(sets).filter(([key]) => key === name.slice(0, 2)).map(([, texts]) => [name, texts] as const))));

const main = async (): Promise<void> => {
  for (const [name, texts] of Object.entries(SETS)) {
    if (wanted.some((word) => word !== "all") && !wanted.includes(name)) continue;
    const rows: { sample: (typeof texts)[number]; items: StructureItem[]; verdict: Verdict }[] = [];
    for (const sample of texts) {
      const items = await read({ text: sample.text, locale: (langs.length === 0 ? undefined : LOCALES[name.slice(0, 2)]) ?? "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] });
      rows.push({ sample, items, verdict: judge(sample, items) });
    }
    const count = (one: Verdict): number => rows.filter(({ verdict }) => verdict === one).length;
    for (const { sample, items, verdict } of rows) {
      if (verdict === "right" && !wanted.includes("all")) continue;
      process.stdout.write(`${verdict.toUpperCase()} ${sample.id ?? ""} ${sample.text.slice(0, 200)}\n    want ${sample.plans.map(([title, at, kind]) => `${title.source} ${at}${kind === undefined ? "" : " ?"}`).join(" · ") || "nothing"}\n` +
        items.map((item) => `    ${item.isDoubtful === true ? "?" : "✓"} ${item.title} [${when(item)}]${item.lead === undefined ? "" : ` lead ${item.lead}`}${item.minutes == null ? "" : ` ${item.minutes} min`}${item.kind === "event" ? " event" : ""}\n`).join(""));
    }
    process.stdout.write(`== ${name}: ${rows.length} texts, right ${count("right")}, small ${count("small")}, missed ${count("missed")}, wrong with a tick ${count("wrong")}, questions ${rows.reduce((sum, { items }) => sum + items.filter(({ isDoubtful }) => isDoubtful === true).length, 0)}\n`);
  }
};
void (model === undefined ? main() : withServer(`.tmp-run/models/${model}.gguf`, main));

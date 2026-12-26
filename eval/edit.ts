/** Runs "Clean up" (fix) of the strong phone model on dictated notes and counts clean answers: every mark in its place, not a word changed. Start: EDIT=1 scripts/eval.sh. */
import { mkdirSync, writeFileSync } from "node:fs";
import { placeNote, sortNote } from "../src/lib/note-tasks";
import { phoneEdit } from "../src/lib/phone-edit";
import { FOLDERS } from "../src/qa/film-notes";
import { surePlace, titlesFor } from "../src/lib/tidy";
import { LINES, NOTE, OTHERS } from "./edit-notes";
import { askServer, OUT, withServer } from "./server";

const PORT = Number(process.env.PORT ?? 8099);
const RUNS = 5;
const sourceOf = (marked: string): string => marked.replace(/[|~^{}]/g, "");

/** What is wrong with an answer; an empty list is a clean one. */
export const faultsOf = (marked: string, answer: string): string[] => {
  const wanted = [...marked.matchAll(/(\{)?([\p{L}\p{N}'’-]+)\}?([|~^])?/gu)].map(([, twice, word = "", mark]) => ({ word, mark, isTwice: twice !== undefined }));
  const got = [...answer.matchAll(/([\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*)([^\p{L}\p{N}]*)/gu)].map(([, word = "", after = ""]) => ({ word, after }));
  const faults: string[] = [];
  let at = 0;
  wanted.forEach(({ word, mark, isTwice }, index) => {
    const here = got[at];
    const isLast = index === wanted.length - 1;
    if (isTwice && (got.length < wanted.length)) return;
    if (here?.word.toLowerCase().replace("’", "'") !== word.toLowerCase()) { faults.push(`${word} -> ${here?.word ?? "-"}`); at += 1; return; }
    const hasMark = /[.,;:!?-]/.test(here.after);
    if (isLast ? !/[.!?]/.test(here.after) : (mark === "|" && !hasMark) || (mark === "^" && !/[.;:!?]/.test(here.after))) faults.push(`немає після «${word}»`);
    if (!isLast && mark === undefined && hasMark) faults.push(`зайве після «${word}»`);
    const next = got[at + 1]?.word.charAt(0) ?? "";
    if (/[.!?]/.test(here.after) && next !== next.toUpperCase()) faults.push(`мала після «${word}»`);
    at += 1;
  });
  if (at < got.length) faults.push(`зайві слова: ${got.slice(at).map(({ word }) => word).join(" ")}`);
  if (!/^\p{Lu}/u.test(answer)) faults.push("мала на початку");
  return faults;
};

const edit = async (text: string, lang: "uk" | "en", seed: number): Promise<string> =>
  (await phoneEdit(async ({ system, examples, input, temperature, penalty_repeat }) => {
    const response = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "system", content: system }, ...examples, { role: "user", content: input }], chat_template_kwargs: { enable_thinking: false }, temperature, repeat_penalty: penalty_repeat, seed, max_tokens: 600 }),
    });
    const { choices } = (await response.json()) as { choices: { message: { content: string } }[] };
    return choices[0]?.message.content ?? "";
  }, { text, action: "fix", locale: lang === "uk" ? "uk-UA" : "en-US" })) ?? "";

const main = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const lines: string[] = [];
  const say = (line: string): void => { lines.push(line); process.stdout.write(`${line}\n`); };
  await withServer(`.tmp-run/models/${process.argv[2] ?? "gemma-4-E2B-it-Q4_0"}.gguf`, async () => {
    for (const lang of ["uk", "en"] as const) {
      let clean = 0;
      const placed: string[] = [];
      for (let run = 1; run <= RUNS; run += 1) {
        const answer = await edit(sourceOf(NOTE[lang]), lang, run);
        const faults = faultsOf(NOTE[lang], answer);
        if (faults.length === 0) clean += 1;
        say(`${lang} ${run}: ${faults.length === 0 ? "чисто" : faults.join("; ")} | ${answer}`);
        // At temperature 0 the same question has the same answer, so the folders stand in another order each time.
        const at = lang === "uk" ? 0 : 1;
        const own = FOLDERS.map((_, index, all) => all[(index + run - 1) % all.length] as typeof all[number]).map(({ name, notes }) => ({ id: name[at], name: name[at], notes: titlesFor(FOLDERS.length, notes.map(([title]) => title[at])) }));
        const input = { text: sourceOf(NOTE[lang]), locale: lang === "uk" ? "uk-UA" : "en-US", now: new Date(2026, 11, 23, 9, 41), timezone: "Europe/Kyiv", source: "text" as const };
        const sorted = await sortNote(askServer, { ...input, folders: own.map(({ id, name }) => ({ id, name })) });
        const folder = await surePlace((folders) => placeNote(askServer, { ...input, folders }), sorted.folderId, own);
        placed.push(`${sorted.folderId ?? "-"} -> ${folder ?? "-"}`);
      }
      let others = 0;
      for (const [index, marked] of OTHERS[lang].entries()) {
        const answer = await edit(sourceOf(marked), lang, 1);
        const faults = faultsOf(marked, answer);
        if (faults.length === 0) others += 1;
        else say(`${lang} ${index >= OTHERS[lang].length - 9 ? "відкладений" : "інший"} ${index + 1}: ${faults.join("; ")} | ${answer}`);
      }
      let kept = 0;
      for (const text of LINES[lang]) {
        const answer = await edit(text, lang, 1);
        if (answer.split("\n").length === text.split("\n").length) kept += 1;
        say(`${lang} рядки: ${JSON.stringify(answer)}`);
      }
      say(`${lang}: рядки збережено ${kept} з ${LINES[lang].length}, нотатка ${clean} з ${RUNS}, інші ${others} з ${OTHERS[lang].length}, папки: ${placed.join(", ")}`);
    }
  });
  writeFileSync(`${OUT}/edit.md`, `${lines.join("\n")}\n`);
};
void main();

/**
 * "Ask Kapka" about topics that the notes do not have: the right end is "nothing found". Start: ABSENT="one two" scripts/eval.sh gemma-4-E2B-it-Q4_0, with BLIND_DIR as for ASK.
 * The searches of the same sets for what is there are counted beside it, for a limit that hides everything is easy. DUMP=1 writes the numbers of the model for each note.
 */
/* eslint-disable no-console -- a script for the terminal */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { lookOn, oneByOne, proposalOf, scoresOf, startAsk, STRONG } from "../src/lib/ask-all";
import { NOW, readBlind, toNote } from "./ask";
import { sorted } from "./ask-sorted";
import { askServer, judgeServer, OUT, recorded, withServer } from "./server";

type Absent = { text: string; near: boolean };
const main = async (model: string): Promise<void> => withServer(`.tmp-run/models/${model}.gguf`, async () => {
  const judge = oneByOne((question) => recorded(`ask-${model}`, question, () => judgeServer(question)), STRONG);
  const rows: object[] = [];
  for (const name of (process.env.ABSENT ?? "").split(" ")) {
    const { notes: cases, requests, folders: names, locale, hasFolders = false } = readBlind(name);
    const folders = names.map((title) => ({ id: title, name: title }));
    const notes = (await sorted(name, "gemma", cases.map(toNote), folders, { now: NOW, locale, hasFolders })).map((note) => ({ ...note, ...(note.folderId === null ? {} : { folder: note.folderId }) }));
    const file = `eval/ask-blind/absent-${name}.json`;
    const absent = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Absent[]) : [];
    const sum = { nothing: 0, near: 0, sure: 0, needed: 0, shown: 0, right: 0, wrong: 0 };
    for (const { text, near, ids, maybe } of [...absent.map((one) => ({ ...one, ids: [], maybe: [] })), ...requests.filter(({ kind }) => kind === "find").map(({ text: said, ids = [], maybe: fine = [] }) => ({ text: said, near: null, ids, maybe: fine }))]) {
      const { wish, start } = await startAsk((question) => recorded(`ask-${model}`, question, () => askServer(question)), { request: text, notes, folders, now: NOW, newId: () => "new", limits: STRONG, locale, canChange: () => false });
      const search = "kind" in start ? null : await lookOn(judge, start, () => false);
      const proposal = "kind" in start ? start : search === null ? null : proposalOf(search);
      const [sure, more] = proposal?.kind === "find" ? [proposal.noteIds, proposal.maybeIds] : [[], []];
      if (near === null) {
        sum.needed += ids.length;
        sum.shown += ids.filter((id) => sure.includes(id) || more.includes(id)).length;
        sum.right += sure.filter((id) => ids.includes(id)).length;
        sum.wrong += sure.filter((id) => !ids.includes(id) && !maybe.includes(id)).length;
      } else {
        const isNothing = sure.length + more.length === 0;
        sum.nothing += Number(isNothing);
        sum.near += Number(isNothing && near);
        sum.sure += sure.length;
        if (process.env.SHOW !== undefined && !isNothing) console.log(`${near ? "близька" : "далека"} ${text} -> певні ${sure.join(" ") || "-"}, можливо ${more.join(" ") || "-"}`);
      }
      if (search !== null) rows.push({ set: name, text, near, ids, fine: maybe, wish, neutral: search.neutral, notes: search.pool.map(({ id, text: body }, at) => ({ id, body, raw: search.sure[at], score: scoresOf(search)[at] })) });
    }
    console.log(`${name}: на відсутні теми "нічого" у ${sum.nothing} з ${absent.length} (близьких ${sum.near} з ${absent.filter(({ near }) => near).length}), чужих серед певних ${sum.sure}; наявні: показано ${sum.shown} з ${sum.needed}, певних правильно ${sum.right} з ${sum.right + sum.wrong}`);
  }
  if (process.env.DUMP !== undefined) writeFileSync(`${OUT}/absent-${process.env.DUMP}.json`, JSON.stringify(rows));
});
for (const model of process.argv.slice(2)) await main(model);

/** Words in names and tags of notes that nobody said: "meetings" on a note without a meeting. A general word is right ("groceries" for milk), so the list is read by a person. Start: INVENT=1 scripts/eval.sh. */
/* eslint-disable no-console -- a script for the terminal */
import { sortNote } from "../src/lib/note-tasks";
import { CORPUS, HEARD_WRONG } from "./corpus";
import { askServer, withServer } from "./server";

const FOLDERS = ["Покупки", "Робота", "Ідеї", "Справи", "Особисте"];
const stems = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).map((word) => word.slice(0, 4));
const RUNS = Number(process.env.RUNS ?? 5);
/** What the examples of the question are about: these words have nothing to do with a note that does not say them. */
const MEETING = /зустр|встреч|meeting/i;
const main = async (): Promise<void> => {
  for (const model of process.argv.length > 2 ? process.argv.slice(2) : ["gemma-4-E2B-it-Q4_0", "Qwen3.5-2B-Q4_K_M"]) {
    console.log(`== ${model}`);
    await withServer(`.tmp-run/models/${model}.gguf`, async () => {
      const sort = (text: string, run: number) => sortNote(askServer, { text, locale: "uk-UA", now: new Date(2026, 11, 24, 10, 0), timezone: "Europe/Kyiv", source: "voice",
        folders: FOLDERS.map((_, at) => FOLDERS[(at + run) % FOLDERS.length] ?? "").map((name) => ({ id: name, name })) }, model.startsWith("Qwen3.5"));
      for (const { text } of HEARD_WRONG) for (let run = 0; run < RUNS; run += 1) {
        const { title, tags, folderId } = await sort(text, run);
        const said = stems(text);
        const own = [title, ...tags].flatMap(stems).filter((stem) => !said.includes(stem));
        console.log(`${title} #${tags.join(" #")} [${folderId ?? "-"}] нові: ${own.join(" ") || "-"}`);
      }
      const others = CORPUS.filter(({ text, lang }) => lang !== "en" && !MEETING.test(text));
      let invented = 0;
      for (const { text } of others) {
        const { title, tags } = await sort(text, 0);
        if (MEETING.test(`${title} ${tags.join(" ")}`)) { invented += 1; console.log(`зустріч: ${title} #${tags.join(" #")} | ${text.slice(0, 90)}`); }
      }
      console.log(`корпус: вигаданих зустрічей ${invented} з ${others.length}`);
    });
  }
};
void main();

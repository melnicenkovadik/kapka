/** Names of notes that speak of several days: a name with one of the days ("Tomorrow's tasks") hides the others. Start: TITLE=1 scripts/eval.sh. */
/* eslint-disable no-console -- a script for the terminal */
import { FOLDERS } from "../src/qa/film-notes";
import { phrase } from "../src/qa/script";
import { sortNote } from "../src/lib/note-tasks";
import { dateWords } from "../src/lib/parse-date";
import { CORPUS } from "./corpus";
import { askServer, withServer } from "./server";

const now = new Date(2026, 11, 24, 10, 0);
const DAY = /tomorrow|today|tonight|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?<!після|после)завтра|післязавтра|послезавтра|сьогодн|сегодня|понеділ|понедельн|вівтор|вторник|серед[ауи]|четвер|четверг|п['’]ятниц|пятниц|субот|суббот|неділ[юія]|воскресен|дня$|день$/giu;
const daysIn = (text: string): number => new Set(dateWords(text, now).days).size;
const isNarrow = (title: string): boolean => new Set((title.toLowerCase().match(DAY) ?? [])).size === 1 && !/week|тижд|недел/i.test(title);
const main = async (): Promise<void> => {
  for (const model of process.argv.length > 2 ? process.argv.slice(2) : ["gemma-4-E2B-it-Q4_0", "Qwen3.5-2B-Q4_K_M"]) {
    console.log(`== ${model}`);
    await withServer(`.tmp-run/models/${model}.gguf`, async () => {
      for (const at of [0, 1] as const) {
        const names = FOLDERS.map(({ name }) => name[at]);
        for (let run = 0; run < 5; run += 1) {
          const folders = names.map((_, index) => names[(index + run) % names.length] ?? "").map((name) => ({ id: name, name }));
          const { title } = await sortNote(askServer, { text: phrase(at === 0 ? "uk" : "en", true), locale: "uk-UA", now: new Date(2026, 11, 23, 9, 41), timezone: "Europe/Kyiv", source: "voice", folders });
          console.log(`${isNarrow(title) ? "вузька" : "добра "} ${title}`);
        }
      }
      const several = CORPUS.filter(({ text }) => daysIn(text) > 1 && !/every|щодня/i.test(text));
      let narrow = 0;
      for (const { text } of several) {
        const { title } = await sortNote(askServer, { text, locale: "uk-UA", now, timezone: "Europe/Kyiv", source: "voice", folders: FOLDERS.map(({ name }) => ({ id: name[0], name: name[0] })) });
        if (isNarrow(title)) { narrow += 1; console.log(`вузька: ${title} | ${text.slice(0, 90)}`); }
        else if (process.env.ALL === "1") console.log(`добра: ${title} | ${text.slice(0, 90)}`);
      }
      console.log(`корпус: вузьких ${narrow} з ${several.length}`);
    });
  }
};
void main();

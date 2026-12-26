/** Names of notes: they say what the note is about, without "reminder", "plans" and "note", and fit in one line. Start: NAMES=1 scripts/eval.sh. */
/* eslint-disable no-console -- a script for the terminal */
import { sortNote } from "../src/lib/note-tasks";
import { CORPUS } from "./corpus";
import { askServer, withServer } from "./server";

const now = new Date(2026, 11, 24, 10, 0);
const EMPTY = /нагадуван|напоминан|(?<!\p{L})план(?:и|ы|ів|ов)?(?!\p{L})|нотатк|заметк|(?<!\p{L})справи(?!\p{L})|завдання|задач|remind|(?<!\p{L})(?:plans?|notes?|tasks?|to-?dos?)(?!\p{L})/iu;
/** About as many letters as a row of the list holds. */
const ROW = 34;
const main = async (): Promise<void> => {
  const model = process.argv[2] ?? "gemma-4-E2B-it-Q4_0";
  const part = Number(process.env.PART ?? 0);
  const notes = [
    { text: "Завтра о десятій зустріч з Ігорем про ремонт, ні, не завтра, а в суботу, нагадай за пів години" },
    { text: "Завтра о дев'ятій зустріч з Ігорем про ремонт і купити фарбу" },
    { text: "Завтра забрати посилку, подзвонити Олі й о сьомій вечора тренування" },
    { text: "Нагадай у п'ятницю заплатити за інтернет і в суботу привітати тата" },
    ...CORPUS.filter(({ text }) => text.length > 40).filter((_, at) => at % 3 === part),
  ];
  await withServer(`.tmp-run/models/${model}.gguf`, async () => {
    const count = { empty: 0, long: 0 };
    for (const { text } of notes) {
      const { title } = await sortNote(askServer, { text, locale: "uk-UA", now, timezone: "Europe/Kyiv", source: "voice", folders: ["Робота", "Покупки", "Справи", "Особисте", "Ідеї"].map((name) => ({ id: name, name })) });
      const [isEmpty, isLong] = [EMPTY.test(title) && (/нагадуван|напоминан|remind/i.test(title) || !EMPTY.test(text)), title.length > ROW];
      count.empty += Number(isEmpty); count.long += Number(isLong);
      console.log(`${isEmpty ? "порожня" : isLong ? "довга  " : "добра  "} ${title} | ${text.slice(0, 110).replace(/\n/g, " ")}`);
    }
    console.log(`${model}: порожніх ${count.empty}, довгих ${count.long} з ${notes.length}`);
  });
};
void main();

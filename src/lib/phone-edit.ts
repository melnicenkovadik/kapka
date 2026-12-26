import type { EditRequest } from "@/kapka-ai";
import { editInput, finishEdit } from "@/kapka-ai/prompts";
import { detectLanguage, type Language } from "./heuristic";
import { wordsOf } from "./languages/gloss";
import type { Message } from "./note-tasks";

const EDIT_PROMPT = "You edit personal notes. Do the task on the text. Reply only with the resulting text, in the same language as the text unless the task names another one. Keep every name, number and date. Never add facts.";

/** WHY: told to fix the marks, the strong model forgot the commas around "honestly" and "на жаль"; two notes done for it teach more than a rule. */
const FIXED: Record<Language, readonly (readonly string[])[]> = {
  en: [
    ["luckily the rain stopped but but to be honest we got cold the jackets stayed at home\nsocks\ntea", "Luckily, the rain stopped, but, to be honest, we got cold. The jackets stayed at home.\nSocks\nTea"],
    ["the hotel is by the station no balcony but the room is quiet the window looks at a park the shower is hot and it seems the bikes are free", "The hotel is by the station, no balcony, but the room is quiet. The window looks at a park. The shower is hot, and, it seems, the bikes are free."],
  ],
  uk: [
    ["на щастя дощ скінчився але але правду кажучи ми змерзли куртки лишились удома\nшкарпетки\nчай", "На щастя, дощ скінчився, але, правду кажучи, ми змерзли. Куртки лишились удома.\nШкарпетки\nЧай"],
    ["готель біля вокзалу номер тихий балкона немає сніданок до десятої а велосипеди здається безкоштовні", "Готель біля вокзалу, номер тихий, балкона немає, сніданок до десятої, а велосипеди, здається, безкоштовні."],
  ],
  ru: [
    ["к счастью дождь кончился но но честно говоря мы замёрзли куртки остались дома\nноски\nчай", "К счастью, дождь кончился, но, честно говоря, мы замёрзли. Куртки остались дома.\nНоски\nЧай"],
    ["гостиница у вокзала номер тихий балкона нет завтрак до десяти а велосипеды кажется бесплатные", "Гостиница у вокзала, номер тихий, балкона нет, завтрак до десяти, а велосипеды, кажется, бесплатные."],
  ],
  it: wordsOf("it").examples.fixed, es: wordsOf("es").examples.fixed, fr: wordsOf("fr").examples.fixed, de: wordsOf("de").examples.fixed,
};

export type EditQuestion = { system: string; examples: Message[]; input: string; temperature: number; penalty_repeat: number };
/** How a model on the phone is asked to change a text; eval/edit.ts asks the same on a Mac. Plain text, not JSON: small models return the text untouched when they also have to keep a form. */
export const editQuestion = (request: EditRequest): EditQuestion => {
  const { task, about } = JSON.parse(editInput(request)) as { task: string; about?: string };
  const ask = (text: string): string => `Task: ${task}\nText: ${text}`;
  const isFix = request.action === "fix";
  return {
    system: about === undefined ? EDIT_PROMPT : `${EDIT_PROMPT}\nThe person about themselves, only to spell names right, never to be added to the text: ${about}`,
    examples: !isFix ? [] : FIXED[detectLanguage(request.text, request.locale)].flatMap(([said = "", fixed = ""]): Message[] => [{ role: "user", content: ask(said) }, { role: "assistant", content: fixed }]),
    input: ask(request.text),
    // WHY: a corrected text is the same text. Chance took commas away in two runs of five, and the fine for repeating turned "вікна" into "вікно".
    ...(isFix ? { temperature: 0, penalty_repeat: 1 } : { temperature: 0.2, penalty_repeat: 1.05 }),
  };
};

const ASIDE = "(?:чесно|правду|відверто|щиро|загалом) кажучи|на (?:жаль|щастя|диво)|до речі|здається|мабуть|як на мене|по-моєму|(?:честно|откровенно|вообще) говоря|к (?:сожалению|счастью)|кстати|кажется|по-моему";
const HALF_ASIDE = new RegExp(`(?<![\\p{L}])(але|проте|но) (${ASIDE}),`, "giu");
/** Words said aside have a comma on both sides: "але чесно кажучи," becomes "але, чесно кажучи,". WHY a rule: in all runs the model put only the second one, whatever the examples showed. */
export const closeAsides = (text: string): string => text.replace(HALF_ASIDE, "$1, $2,");

const STUTTER = /(?<![\p{L}'’-])(але|і|та|но|и|а|but|and|ma|e|pero|y|mais|et|aber|und)(?:[ \t]+\1)+(?![\p{L}'’-])/giu;
/** "aber aber" is said once. WHY a rule and only small joining words: the models leave them in German and Italian whatever the examples show, and "sehr sehr" or "piano piano" is meant so. */
export const withoutStutter = (text: string): string => text.replace(STUTTER, "$1");

const isWritten = (line: string): boolean => line.trim() !== "";
const MARKER = /^\s*(?:- \[[ xX]\] |[-*•] |\d+[.)] )?/;
/** The whole edit, whoever answers. `null`: the answer cannot be used. */
export const phoneEdit = async (ask: (question: EditQuestion) => Promise<string>, asked: EditRequest): Promise<string | null> => {
  const request = asked.action === "fix" ? { ...asked, text: withoutStutter(asked.text) } : asked;
  const once = async (text: string): Promise<string | null> => finishEdit({ text: await ask(editQuestion({ ...request, text })) }, { ...request, text });
  const whole = await once(request.text);
  if (request.action !== "fix" || whole === null) return whole;
  const lines = request.text.trim().split("\n");
  const fixed = whole.split("\n").filter(isWritten);
  // WHY: the model wrote a list of three lines as one sentence and dropped empty lines, although it is told to keep them. Lines that ran together are asked about one by one.
  if (fixed.length === lines.filter(isWritten).length) return closeAsides(lines.map((line) => (isWritten(line) ? fixed.shift() : "")).join("\n"));
  const single: string[] = [];
  for (const line of lines) {
    const marker = MARKER.exec(line)?.[0] ?? "";
    const text = line.slice(marker.length).trim();
    // A word on its own or a link has nothing to put marks between.
    const answer = text.includes(" ") ? await once(text) : text;
    single.push(answer === null || answer.includes("\n") ? line : marker + answer);
  }
  return closeAsides(single.join("\n"));
};

import { startsWithVerb } from "./heuristic";
import { withoutMarks } from "./unsure-hours";

/**
 * What a person tells Kapka to do with the note itself, in the same breath: "put it into Work", "створи папку Подорожі", "тег відпустка" (SPEC 24.18 a).
 * Only an order that nobody can take for the note: when it is not sure, the words stay where they are and nothing is done.
 * WHY no model: the ones on the phone made none of ten folders that were asked for, and left every order in the text (qa/VOICE-EVAL.md).
 */
export type FolderOrder = { is: "own"; id: string } | { is: "new"; name: string } | { /** Asked for, but there is none, and nobody said to make it. */ is: "missing"; name: string };
export type Orders = { /** The note without the orders. */ rest: string; /** The orders, as they were said. */ words: string; /** They closed the note, so that is where they go back. */ isLast: boolean; folder: FolderOrder | null; tags: string[]; /** Boxes were asked for, so the text is laid out already. */ isList: boolean };
type Folder = { id: string; name: string };

const L = "\\p{L}\\p{N}'’ʼ-";
/** WHY groups by number: Hermes gives no names of groups in `matchAll`, so on the phone every order with a folder was silently missed. */
const rx = (source: string, flags = "iu"): RegExp => new RegExp(source, flags);
const END = `(?![${L}])`;
const START = `(?<![${L}])`;
const PUT = "(?:поклад(?:и|іть)|клади|збереж(?:и|іть)|запиш(?:и|іть)|закинь(?:те)?|кинь(?:те)?|дода[йв](?:те)?|добавь(?:те)?|перенес(?:и|іть|ите)|полож(?:и|ите)|сохран(?:и|ите)|помест(?:и|ите)|поміст(?:и|іть)|put|save|file|move|add)";
const MAKE = "(?:створ(?:и|іть)|зроб(?:и|іть)|завед(?:и|іть|ите)|созда[йв](?:те)?|сдела[йв](?:те)?|дода[йв](?:те)?|добавь(?:те)?|create|make|add)";
const ME = "(?:\\s+(?:мені|мне|me))?";
const THIS = "(?:\\s+(?:це|цю\\s+нотатку|цей\\s+запис|это|эту\\s+заметку|її|его|this(?:\\s+note)?|it|the\\s+note))";
const INTO = "(?:у|в|во|до|to|in|into|under)";
const FOLDER = "(?:папк[аоуиіе]|папці|folder)";
const JOIN = "(?:і|й|та|и|and)";
/** What is left of "and put it there". */
const THERE = `(?:[\\s,]*(?:${JOIN}\\s+)?${PUT}${THIS}?\\s+(?:туди|туда|there)${THIS}?(?:[\\s,]+(?:що|что|that))?${END})?`;
const BEFORE = `(?:(?:^|[.!?;,\\n]\\s*)(?:${JOIN}\\s+)?|\\s+${JOIN}\\s+|\\s+)`;
const NAME_WORD = `[${L}]+`;
/** Somebody else is told to do it, or somebody else did it. */
const OTHERS = rx(`${START}(?:сказа\\p{L}*|каже|скаж\\p{L}*|говор\\p{L}*|попрос\\p{L}*|прос(?:ить|ит|ила|ив|ил)|напиш\\p{L}*|написа\\p{L}*|щоб|щоби|чтобы?|як|как|не|don't|not|to|said|says|told|tell|ask(?:ed|s)?|i|we|he|she|they|you)\\s+(?:[${L}]+\\s+){0,1}$`);
/** "A folder for contracts": a thing to do, not a name. */
const NOT_NAME = rx(`^(?:для|з|із|зі|с|со|на|в|у|о|об|про|від|от|по|і|й|та|и|або|или|що|что|де|где|for|with|on|in|of|about|from|and|or|that|where|is|was|are|${PUT})${END}`);
const HALF_NAME = /(?:ий|ій|ый|ой|ськ[аеі]|цьк[аеі]|ск(?:ая|ое|ие)|н(?:ая|ое|ые))$/iu;
const CALLED = "(?:\\s+(?:(?:з|із|с)\\s+(?:назвою|названием)|під\\s+назвою|под\\s+названием|called|named))?";

const plain = (text: string): string => text.toLowerCase().replace(/[’ʼ`]/g, "'");
/** "Подорожі" and "в подорож", "Робота" and "в роботу". A short word may change one letter, a long one two or three. */
const isForm = (said: string, name: string): boolean => {
  const [a, b] = [plain(said), plain(name)];
  if (a === b) return true;
  const least = Math.max(3, Math.max(a.length, b.length) - (Math.max(a.length, b.length) > 7 ? 3 : 2));
  return a.length >= 3 && a.slice(0, least) === b.slice(0, least);
};
const wordsOf = (text: string): { word: string; to: number }[] => [...text.matchAll(rx(NAME_WORD, "giu"))].map((match) => ({ word: match[0], to: match.index + match[0].length }));
/** A folder the text begins with, and where its name ends. The exact and the longest name first. */
export const folderAt = (text: string, folders: readonly Folder[]): { id: string; to: number } | null => {
  const said = wordsOf(text);
  if (/^\s*["«“]?\s*$/.test(text.slice(0, text.search(rx(NAME_WORD)))) === false) return null;
  const found = folders.flatMap(({ id, name }) => {
    const own = wordsOf(name);
    const last = said[own.length - 1];
    // The words stand side by side: a full stop between them means another sentence.
    if (own.length === 0 || last === undefined || /[.!?,;\n]/.test(text.slice(0, last.to)) || !own.every(({ word }, at) => isForm(said[at]?.word ?? "", word))) return [];
    return [{ id, to: last.to, size: own.length, isExact: own.every(({ word }, at) => plain(said[at]?.word ?? "") === plain(word)) }];
  });
  return found.sort((a, b) => Number(b.isExact) - Number(a.isExact) || b.size - a.size)[0] ?? null;
};
/** A name nobody knows yet: in quotes, up to a stop or "and put it there" when that is near, or else one word, two when the first only describes. */
const nameAt = (text: string): { name: string; to: number } | null => {
  const quoted = /^\s*["«“]([^"»”]{1,40})["»”]/u.exec(text);
  if (quoted !== null) return { name: (quoted[1] ?? "").trim(), to: quoted[0].length };
  if (NOT_NAME.test(text.trimStart()) || !rx(`^\\s*[${L}]`).test(text)) return null;
  const stop = text.search(rx(`[.!?;,:\\n]|\\s+(?:${JOIN}\\s+)?${PUT}${THIS}?\\s+(?:туди|туда|there)${END}|$`));
  const said = wordsOf(text);
  const whole = wordsOf(text.slice(0, stop));
  const take = whole.length <= 3 && !whole.some(({ word }, at) => at > 0 && startsWithVerb(word)) ? whole.length : HALF_NAME.test(said[0]?.word ?? "") ? 2 : 1;
  const to = said[take - 1]?.to;
  return to === undefined ? null : { name: text.slice(0, to).trim(), to };
};

type Found = { from: number; to: number; folder?: FolderOrder; tags?: string[]; isList?: boolean };
const isTold = (text: string, at: number): boolean => OTHERS.test(`${text.slice(0, at).split(/[.!?;\n]/).at(-1) ?? ""} `.replace(/\s+$/, " "));

const NEW = rx(`${BEFORE}(?:${MAKE}${ME}(?:\\s+(?:нову|новую|a|the|new))*\\s+${FOLDER}|(?:нова\\s+папка|новая\\s+папка|(?:a\\s+)?new\\s+folder))${CALLED}(?=\\s)`, "giu");
const newFolder = (text: string, folders: readonly Folder[]): Found | null => {
  for (const match of text.matchAll(NEW)) {
    const at = match.index + match[0].length;
    // "Нова папка" without a verb is an order only when the note begins with it.
    const isBare = !rx(MAKE).test(match[0]);
    const name = nameAt(text.slice(at));
    if (name === null || name.name.length > 40 || isTold(text, match.index + (/^\s/.test(match[0]) ? 1 : 0)) || (isBare && text.slice(0, match.index).trim() !== "")) continue;
    const known = folderAt(name.name, folders);
    const end = at + name.to;
    return { from: match.index, to: end + (rx(`^${THERE}`).exec(text.slice(end))?.[0].length ?? 0), folder: known !== null && wordsOf(name.name).length === wordsOf(name.name.slice(0, known.to)).length ? { is: "own", id: known.id } : { is: "new", name: name.name } };
  }
  return null;
};

const INTO_FOLDER = rx(`${BEFORE}(${PUT})?(${THIS})?\\s*${START}${INTO}(?:\\s+(?:the|my|мою|свою))?(\\s+${FOLDER})?(?=\\s)`, "giu");
const intoFolder = (text: string, folders: readonly Folder[]): Found | null => {
  for (const match of text.matchAll(INTO_FOLDER)) {
    const [, verb, it, folder] = match;
    const at = match.index + match[0].length;
    const tail = text.slice(at);
    const own = folderAt(tail, folders);
    const isFirst = text.slice(0, match.index).trim() === "";
    const after = own === null ? "" : tail.slice(own.to);
    const named = /^["»”]?\s+(?:folder|папку)(?![\p{L}])/iu.exec(after)?.[0].length ?? /^["»”]/.exec(after)?.[0].length ?? 0;
    const isLast = own !== null && /^[\s.!?]*$/.test(after.slice(named));
    // "Поклади в роботу, …": a sentence of its own. "Запиши в ідеї, що …" says what to write down there, and it is not this note.
    const isOwn = own !== null && /^[.!?\n]/.test(match[0]) && /^\s*(?:[.!?\n]|,(?!\s*(?:що|щоб|что|чтобы|that)(?![\p{L}])))/iu.test(after.slice(named));
    const says = folder !== undefined || named > 1;
    // Without a verb: "у папку Особисте …" at the very beginning. A verb alone ("запиши в ідеї") counts at an edge and in a sentence of its own, and with "it" or "folder" anywhere.
    if (verb === undefined ? !(isFirst && folder !== undefined && own !== null) : !(says || it !== undefined || isFirst || isLast || isOwn)) continue;
    if (isTold(text, match.index + (/^\s/.test(match[0]) ? 1 : 0))) continue;
    if (own !== null) return { from: match.index, to: at + own.to + named, folder: { is: "own", id: own.id } };
    const name = says ? nameAt(tail) : null;
    if (name !== null) return { from: match.index, to: at + name.to, folder: { is: "missing", name: name.name } };
  }
  return null;
};

const TAG = "(?:тег(?:и|ом|ами)?|тэг(?:и|ом)?|х[еэ]штег(?:и)?|tags?|hashtags?)";
const TAGS = rx(`${BEFORE}(?:((?:постав(?:те)?|поставь(?:те)?|дода[йв](?:те)?|добавь(?:те)?|познач(?:те)?|add|set|put)${THIS}?(?:\\s+(?:a|the))?)\\s+)?(${TAG})(\\s+(?:it|this))?(?:\\s+(?:as|з|with))?[\\s:]+(?=[#"«${L}])`, "giu");
/** "Fix the tag title": a tag of a web page. */
const NOT_ORDER = rx(`(?:[${L}](?:ти|ть|ий|ый)|${START}(?:the|a|this|html|цей|этот|на|в|у|про|з|о))\\s*$`);
/** `isAfter`: an order has just been said before these words, so a bare "tag …" goes on with it. */
const tagsOf = (text: string, isAfter: boolean): Found | null => {
  for (const match of text.matchAll(TAGS)) {
    const [, verb, word = "", it] = match;
    const at = match.index + match[0].length;
    const many = rx(`^#?${NAME_WORD}(?:(?:\\s*,\\s*(?:${JOIN}\\s+)?|\\s+${JOIN}\\s+)#?${NAME_WORD})*`).exec(text.slice(at))?.[0];
    if (many === undefined) continue;
    const isPlural = /(?:и|s)$/iu.test(word);
    const said = isPlural ? many : (rx(`^#?${NAME_WORD}`).exec(many)?.[0] ?? "");
    const isLast = /^[\s.!?]*$/.test(text.slice(at + said.length));
    if ((verb === undefined && it === undefined && !(isAfter && match.index === 0) && !(isLast && !NOT_ORDER.test(text.slice(0, match.index)))) || isTold(text, match.index + (/^\s/.test(match[0]) ? 1 : 0))) continue;
    const tags = said.split(rx(`\\s*,\\s*(?:${JOIN}\\s+)?|\\s+${JOIN}\\s+`)).map((tag) => plain(tag.replace(/^#/, ""))).filter((tag) => tag !== "");
    return { from: match.index, to: at + said.length, tags };
  }
  return null;
};

const LIST_ORDER = rx(`^\\s*(?:(?:зроб(?:и|іть)|склад(?:и|іть)|створ(?:и|іть)|состав(?:ь|ьте)|сдела[йв](?:те)?|созда[йв](?:те)?|make|create|write)${ME}(?:\\s+(?:a|новий|новый))?\\s+)?((?:shopping|packing|grocery)\\s+list|check\\s?list|list|список(?:\\s+(?:покупок|справ|дел|речей|вещей))?|чек-?лист|чекліст)(\\s+(?:на|для|for|of)\\s+(?:the\\s+)?[${L}]+)?\\s*[:.,]?\\s+(?=\\S)`);
/** "…і нагадай завтра" is said about the list and is not a thing in it. */
const LIST_END = rx(`[.!?\\n]|[\\s,]+(?:${JOIN}\\s+)?(?:нагада(?:й|йте)|напомни(?:те)?|remind\\s+me)${END}`);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** A list that was asked for by this word. Speech has no commas: every word is a thing then, or every action with its words. */
const asList = (text: string, isAfter: boolean): string | null => {
  const order = LIST_ORDER.exec(text);
  if (order === null) return null;
  const tail = text.slice(order[0].length);
  const stop = tail.search(LIST_END);
  const [said, after] = stop === -1 ? [tail, ""] : [tail.slice(0, stop), tail.slice(stop).replace(rx(`^[\\s,.]*(?:${JOIN}\\s+)?`), "")];
  // "Список гостей ще не готовий" tells about a list. A bare word needs a verb, a kind, or the commas of a list.
  const isBare = !rx("^\\s*(?:список|чек|shopping|packing|grocery|list|check)").test(text) ? false : order[2] === undefined && !/\s/.test(order[1] ?? "") && !/:/.test(order[0]) && !/,/.test(said);
  if ((isBare && !isAfter) || rx(`${START}(?:ще|еще|ещё|не|немає|нет|є|есть|був|було|були|был|было|были|is|are|was|were|not|has|have)${END}`).test(said)) return null;
  // "Взяти в дорогу паспорт …": the place belongs to the heading.
  const lead = rx(`^([${L}]+\\s+(?:у|в|на|до|з|із|для|for|on|to)\\s+[${L}]+)\\s+(?=\\S)`).exec(said);
  const head = lead !== null && startsWithVerb(lead[1] ?? "") ? (lead[1] ?? "") : null;
  const body = head === null ? said : said.slice(lead?.[0].length ?? 0);
  const words = body.split(/\s+/).filter((word) => word !== "");
  const verbs = words.filter((word) => startsWithVerb(word)).length;
  const pieces = /,/.test(body) ? body.split(rx(`\\s*,\\s*(?:${JOIN}\\s+)?|\\s+${JOIN}\\s+`))
    : words.reduce<string[]>((things, word) => {
        const last = things.at(-1);
        if (rx(`^${JOIN}$`).test(word)) return [...things, ""];
        if (last === undefined || last === "") return [...things.slice(0, last === "" ? -1 : undefined), word];
        const joins = verbs > 1 ? !startsWithVerb(word) : HALF_NAME.test(last) || NOT_NAME.test(word) || NOT_NAME.test(last.split(" ").at(-1) ?? "") || (things.length === 1 && startsWithVerb(last) && !last.includes(" "));
        return joins ? [...things.slice(0, -1), `${last} ${word}`] : [...things, word];
      }, []);
  const things = pieces.map((thing) => thing.trim()).filter((thing) => thing !== "");
  if (things.length < 2 || things.some((thing) => thing.split(/\s+/).length > 6)) return null;
  const name = head ?? (order[2] === undefined && !/\s/.test(order[1] ?? "") ? null : `${order[1] ?? ""}${order[2] ?? ""}`);
  return [...(name === null ? [] : [`${capital(name)}:`]), ...things.map((thing) => `- [ ] ${capital(thing)}`), ...(after.trim() === "" ? [] : ["", capital(after.trim())])].join("\n");
};

const tidyEdges = (text: string): string => text.replace(/^[\s,.;:!?–-]+/, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/[\s,;:–-]+$/, "");
/** Null when nothing was asked for. */
export const readOrders = (text: string, folders: readonly Folder[]): Orders | null => {
  let rest = text.trim();
  let folder: FolderOrder | null = null;
  const tags: string[] = [];
  const words: string[] = [];
  let isLast = false;
  let isAfter = false;
  // ponytail: one folder order for a note, the first one; a second "put it into …" stays in the text.
  for (const read of [newFolder, intoFolder, tagsOf, tagsOf]) {
    if (read === intoFolder && folder !== null) continue;
    const found: Found | null = read === tagsOf ? tagsOf(rest, isAfter) : (read as typeof newFolder)(rest, folders);
    if (found === null) continue;
    if (found.folder !== undefined) folder = found.folder;
    // There is nowhere to put it yet, so the words wait in the text for "Create".
    if (found.folder?.is === "missing") continue;
    tags.push(...(found.tags ?? []));
    words.push(rest.slice(found.from, found.to).replace(/^[\s,.;]+/, "").replace(rx(`^${JOIN}\\s+`), ""));
    isAfter ||= rest.slice(0, found.from).trim() === "";
    isLast = rest.slice(0, found.from).trim() !== "" && rest.slice(found.to).replace(/[\s.!?]+/g, "") === "";
    const before = rest.slice(0, found.from).trimEnd();
    // The order took the end of the sentence before it, and the comma after it belonged to the order.
    const after = rest.slice(found.to).replace(rx(`^\\s*,\\s*(?:${JOIN}\\s+)?(\\S)`), (all, next: string) => (/^[.!?\n]/.test(rest.slice(found.from)) ? `. ${next.toUpperCase()}` : all));
    rest = tidyEdges(before === "" ? after : /^[\s.!?]*$/.test(after) ? before : `${before}${/^[.!?,]/.test(after) ? "" : " "}${after.trimStart()}`);
  }
  const list = asList(withoutMarks(rest), isAfter);
  if (folder === null && tags.length === 0 && list === null) return null;
  // Nothing but orders: the words are the note, or it would be empty.
  if (rest === "") return { rest: text.trim(), words: "", isLast: false, folder, tags, isList: false };
  return { rest: list ?? capital(rest), words: words.join(". "), isLast, folder, tags, isList: list !== null };
};

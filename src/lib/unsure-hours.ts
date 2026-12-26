import type { StructureItem } from "./heuristic";

/**
 * Kapka's pack writes "о 1:30 (?) зустріч" when it has not heard an hour for sure (modules/kapka-asr). The mark stays in the text, where the person sees
 * which hour it is, and a plan with that hour is asked about. Everything that reads the text reads it without the mark. "Торт (?)" is somebody's own word.
 */
const MARK = /(?<=(?<![\d:])\d{1,2}:\d{2}) \(\?\)/g;
const HOUR = /(?<![\d:])(\d{1,2}:\d{2})(?!:?\d| \(\?\))/g;
export const withoutMarks = (text: string): string => text.replace(MARK, "");
export const unsureHours = (text: string): string[] => places(text).map(({ hour }) => hour);

/** A name that a model gave has no marks: neither after an hour nor in a place of its own. Those that the person typed stay. */
export const nameFrom = (source: string, name: string): string => (withoutMarks(source).includes("(?)") ? withoutMarks(name) : name.replace(/\s*\(\?\)/g, ""));

const isList = (text: string): boolean => /^- \[[ x]\]/m.test(text);
/** A clean text of a model: an unsure hour keeps its mark, a list has none. */
export const cleanFrom = (source: string, text: string): string => (isList(text) && !isList(source) ? withoutMarks(text) : keepMarks(source, text));

/** "1:30" and "13:30" are one hour that was read twice. */
const face = (hours: number, minutes: number): string => `${hours % 12}:${minutes}`;
const faceOf = (hour: string): string => { const [hours = 0, minutes = 0] = hour.split(":").map(Number); return face(hours, minutes); };
/** What was made of a text has lost its marks: a list, an answer of a model. The hours are as unsure as before. */
export const keepMarks = (source: string, text: string): string => {
  const unsure = unsureHours(source).map(faceOf);
  return unsure.length === 0 ? text : text.replace(HOUR, (hour) => (unsure.includes(faceOf(hour)) ? `${hour} (?)` : hour));
};

/** Plans at an unsure hour, or with one in the words they were read from. Nobody can settle them but the person, see `isUnknown`. */
export const doubtHours = <T extends StructureItem>(items: readonly T[], hours: readonly string[]): T[] => {
  const unsure = hours.map(faceOf);
  const isIn = ({ dueAt, allDay, minutes, quote = "" }: T): boolean => {
    if (dueAt === null || unsure.length === 0) return false;
    // The beginning and the end.
    const ends = [0, minutes ?? 0].map((after) => new Date(Date.parse(dueAt) + after * 60_000));
    return (!allDay && ends.some((at) => unsure.includes(face(at.getHours(), at.getMinutes())))) || [...quote.matchAll(HOUR)].some(([hour]) => unsure.includes(faceOf(hour)));
  };
  return items.map((item) => (isIn(item) ? { ...item, isDoubtful: true, isUnknown: undefined } : item));
};

type Place = { hour: string; /** The words on both sides. */ beside: string };
const places = (text: string): Place[] => [...text.matchAll(MARK)].map(({ index }) => {
  const [before, hour = ""] = [text.slice(0, index).replace(/\d+:\d+$/, ""), /\d+:\d+$/.exec(text.slice(0, index))?.[0]];
  return { hour, beside: `${/[\p{L}\p{N}]+(?=[^\p{L}\p{N}]*$)/u.exec(before)?.[0] ?? ""} ${/[\p{L}\p{N}]+/u.exec(text.slice(index))?.[0] ?? ""}`.toLowerCase() };
});
/** The person has written another hour in front of the mark and left the mark there: that hour is theirs, and there is nothing to ask. `heard`: the words as they were recognised. */
export const withoutAnswered = (text: string, heard: string): string => {
  const now = places(text);
  const gone = places(heard).filter(({ hour }) => !now.some((place) => place.hour === hour));
  let at = 0;
  return text.replace(MARK, (mark) => { const place = now[at++]; return gone.some(({ beside }) => beside === place?.beside) ? "" : mark; });
};
/** A text of a note as it is to be read. A list was laid out without the marks, so it is no answer of the person that they are not there. */
export const asHeard = (text: string, heard: string): string => (isList(text) && unsureHours(text).length === 0 ? keepMarks(heard, text) : withoutAnswered(text, heard));

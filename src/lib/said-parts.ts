import { parseDate } from "./parse-date";


const words = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
/** "(?)" after an hour ends nothing. */
const sentences = (text: string): string[] => text.match(/(?:\(\?\)|[^.!?\n])+(?:[.!?]+|\n|$)\s*/g) ?? [];
/** One of them is the other with a few words changed. */
const isEdited = (was: string, now: string): boolean => {
  const [old, own] = [words(was), words(now)];
  return own.filter((word) => old.includes(word)).length * 2 > Math.max(old.length, own.length);
};

/**
 * What a text already said when it was sorted before, and what has been added to it since: "tomorrow" means another day in each.
 * A sentence that took the place of one much like it is the old one, corrected.
 */
export const splitAdded = (text: string, before: string[]): { old: string; added: string } => {
  const whole = before.filter((part) => part.trim() !== "" && text.includes(part.trim())).sort((a, b) => b.length - a.length)[0]?.trim();
  if (whole !== undefined) {
    const [head = "", ...tail] = text.split(whole);
    // "Meeting" that became "Meeting tomorrow at 12:00": two halves of a sentence are no plan each. Without a date of its own the old half is read with the new one.
    const last = sentences(whole).at(-1) ?? "";
    const more = tail.join(whole);
    if (/^[^\S\n]*[^\s.!?…]/u.test(more) && !/[.!?…]$/u.test(whole) && last.trim() !== "" && parseDate(last, new Date()).dueAt === null) {
      const start = whole.slice(0, whole.length - last.length).trim();
      const rest = start === "" && head.trim() === "" ? { old: "", added: "" } : splitAdded([head, start].filter((part) => part.trim() !== "").join("\n"), [...before.filter((part) => part.trim() !== whole), start]);
      return { old: rest.old, added: [rest.added, `${last}${more}`.trim()].filter((part) => part !== "").join("\n") };
    }
    const rest = splitAdded([head, more].filter((part) => part.trim() !== "").join("\n"), before.filter((part) => part.trim() !== whole));
    return { old: [whole, rest.old].filter((part) => part !== "").join("\n"), added: rest.added };
  }
  const known = before.flatMap(sentences).map((part) => part.trim());
  const gone = known.filter((part) => !text.includes(part));
  const isOld = (part: string): boolean => known.includes(part.trim()) || gone.some((was) => isEdited(was, part));
  const parts = sentences(text);
  return { old: parts.filter(isOld).join("").trim(), added: parts.filter((part) => !isOld(part)).join("").trim() };
};

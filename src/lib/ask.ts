import type { EditAction } from "@/kapka-ai";
import { withoutMarks } from "./unsure-hours";

/** Offsets in the body of the note. */
export type Range = { from: number; to: number };

const lines = (body: string, { from, to }: Range, text: string): string => {
  const before = body.slice(0, from);
  const after = body.slice(to);
  return `${before}${before === "" || before.endsWith("\n") ? "" : "\n"}${text}${after === "" || after.startsWith("\n") ? "" : "\n"}${after}`;
};

/** The body after "Accept". A summary goes above the note and a continuation below the text: neither replaces anything. */
export const applyEdit = (body: string, range: Range, action: EditAction, result: string): string => {
  if (action === "summarize") return `${result}\n\n${body}`;
  if (action === "checklist") return lines(body, range, result);
  if (action !== "continue") return body.slice(0, range.from) + result + body.slice(range.to);
  const before = body.slice(0, range.to).trimEnd();
  const after = body.slice(range.to);
  const isList = /^\s*[-*]\s/.test(before.slice(before.lastIndexOf("\n") + 1)) || /^\s*[-*]\s/.test(result);
  return `${before}${before === "" ? "" : isList ? "\n" : " "}${result}${after === "" || /^\s/.test(after) ? "" : isList ? "\n" : " "}${after}`;
};

/** Dictated words are a sentence of their own: close the one before if nobody did. */
export const appendSpeech = (body: string, said: string): string => {
  const text = body.trimEnd();
  const isOpen = /[\p{L}\p{N})»"]$/u.test(text) && !/^\s*[-*]\s/.test(text.slice(text.lastIndexOf("\n") + 1)) && /^\p{Lu}/u.test(said);
  return applyEdit(isOpen ? `${text}.` : text, { from: 0, to: text.length + (isOpen ? 1 : 0) }, "continue", said);
};

/** Models number and quote their suggestions however they like. */
export const parseTitles = (text: string): string[] =>
  [...new Set(withoutMarks(text).split("\n").map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim().replace(/^["«“](.*)["»”]\.?$/, "$1").replace(/(?<!\.)\.$/, "").trim()).filter((line) => line !== ""))].slice(0, 3);

export type BodyLine =
  | { kind: "text"; index: number; text: string }
  | { kind: "check"; index: number; text: string; done: boolean };

const CHECK = /^\s*[-*]\s\[([ xXхХ])\]\s?(.*)$/;

export const parseBody = (body: string): BodyLine[] =>
  body.split("\n").map((line, index) => {
    const match = CHECK.exec(line);
    return match === null
      ? { kind: "text", index, text: line }
      : { kind: "check", index, text: match[2] ?? "", done: match[1] !== " " };
  });

export const toggleCheck = (body: string, index: number): string =>
  body
    .split("\n")
    .map((line, at) => {
      const match = at === index ? CHECK.exec(line) : null;
      return match === null ? line : `- [${match[1] === " " ? "x" : " "}] ${match[2] ?? ""}`;
    })
    .join("\n");

export const plainText = (body: string): string =>
  parseBody(body)
    .filter((line) => line.text.trim() !== "")
    .reduce((text, line) => (text === "" ? line.text.trim() : `${text}${line.kind === "check" && !/[.!?:;,…]$/.test(text) ? "," : ""} ${line.text.trim()}`), "");

/** For text that leaves the app: boxes instead of markdown brackets. */
export const toEditor = (body: string): string => body.replace(/^\s*[-*]\s\[ \]\s?/gm, "☐ ").replace(/^\s*[-*]\s\[[xXхХ]\]\s?/gm, "☑ ");

/** A field of the editor: a run of plain lines, or one line with a box. `at` is where its text starts in the body. */
export type Block = { kind: "text" | "check"; line: number; lines: number; at: number; text: string; done: boolean };
export const blocksOf = (body: string): Block[] => {
  const raw = body.split("\n");
  let at = 0;
  return parseBody(body).reduce<Block[]>((blocks, line) => {
    const length = raw[line.index]?.length ?? 0;
    const last = blocks[blocks.length - 1];
    if (line.kind === "text" && last?.kind === "text") blocks.splice(-1, 1, { ...last, lines: last.lines + 1, text: `${last.text}\n${line.text}` });
    else blocks.push({ kind: line.kind, line: line.index, lines: 1, at: at + length - line.text.length, text: line.text, done: line.kind === "check" && line.done });
    at += length + 1;
    return blocks;
  }, []);
};
const boxed = (text: string, done = false): string => `- [${done ? "x" : " "}] ${text}`;
export const setLines = (body: string, line: number, count: number, next: string[]): string => {
  const lines = body.split("\n");
  lines.splice(line, count, ...next);
  return lines.join("\n");
};

/** Where the cursor goes after a change: a line of the body and a place in its text. */
export type Caret = { line: number; col: number };
export type Edited = { body: string; caret: Caret | null };

/** Where the cursor stands after an edit: right before the part at the end that both texts share. */
export const endOfChange = (before: string, after: string): number => {
  const most = Math.min(before.length, after.length);
  let same = 0;
  while (same < most && before[before.length - 1 - same] === after[after.length - 1 - same]) same += 1;
  return after.length - same;
};
/** New text of a field. In a list every pasted line gets its own box. */
export const typeInto = (body: string, block: Block, text: string): Edited => {
  if (block.kind === "text") {
    const next = setLines(body, block.line, block.lines, text.split("\n"));
    // Somebody typed "- [ ] " by hand: the line became a box, and the cursor has to follow it there.
    const made = blocksOf(next).find((item) => item.kind === "check" && item.line >= block.line && item.line < block.line + text.split("\n").length);
    return { body: next, caret: made === undefined ? null : { line: made.line, col: made.text.length } };
  }
  const [head = "", ...more] = text.split("\n");
  return { body: setLines(body, block.line, 1, [boxed(head, block.done), ...more.map((line) => boxed(line))]), caret: more.length === 0 ? null : { line: block.line + more.length, col: (more[more.length - 1] ?? "").length } };
};
/** Return in a list: the next box, and out of the list from an empty one. */
export const splitCheck = (body: string, { line, text, done }: Block, col: number): Edited =>
  text.trim() === ""
    ? { body: setLines(body, line, 1, [""]), caret: { line, col: 0 } }
    : { body: setLines(body, line, 1, [boxed(text.slice(0, col), done), boxed(text.slice(col).trimStart())]), caret: { line: line + 1, col: 0 } };
/** Backspace at the very beginning: a box becomes plain text, plain text joins the box above it. */
export const eraseBefore = (body: string, block: Block): Edited | null => {
  if (block.kind === "check") return { body: setLines(body, block.line, 1, [block.text]), caret: { line: block.line, col: 0 } };
  const above = blocksOf(body).find((item) => item.kind === "check" && item.line === block.line - 1);
  if (above === undefined) return null;
  const [head = "", ...rest] = block.text.split("\n");
  return { body: setLines(body, above.line, 1 + block.lines, [boxed(above.text + head, above.done), ...rest]), caret: { line: above.line, col: above.text.length } };
};
/** The "List" button: a new empty box after the cursor's line, or in place of an empty line. */
export const addCheck = (body: string, line: number | null): Edited => {
  const lines = body.split("\n");
  const at = line ?? lines.length - 1;
  const isEmpty = (lines[at] ?? "").trim() === "";
  return { body: setLines(body, isEmpty ? at : at + 1, isEmpty ? 1 : 0, [boxed("")]), caret: { line: isEmpty ? at : at + 1, col: 0 } };
};

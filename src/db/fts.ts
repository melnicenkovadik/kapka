/** Turns what the user typed into a safe FTS5 query: every word must be present, as a prefix. */
export const ftsQuery = (input: string): string | null => {
  const words = input.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words === null ? null : words.map((word) => `"${word}"*`).join(" ");
};

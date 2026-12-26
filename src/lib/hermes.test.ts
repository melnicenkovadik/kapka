import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** WHY: on the phone Hermes gives no names of groups in `matchAll` and the text is silently read wrong, while every test here passes. So nothing in the app names a group. */
it("names no groups in regular expressions", () => {
  const src = join(__dirname, "..");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((file) => /\(\?<[a-z_$]/i.test(readFileSync(join(src, file), "utf8")))).toEqual([]);
});

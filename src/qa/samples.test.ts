import { expect, it } from "vitest";
import { FOLDERS, LOOSE } from "./film-notes";
import { SAMPLES, sampleIn } from "./samples";

it("the notes for the camera are there in every language", () => {
  const texts = [...LOOSE, ...FOLDERS.flatMap(({ notes }) => notes)].flatMap(([title, body, tag]) => [title, body, ...(tag === null ? [] : [tag])]).concat(FOLDERS.map(({ name }) => name));
  (["ru", "it", "es", "fr", "de"] as const).forEach((lang) => texts.forEach(([uk, en]) => expect(sampleIn(lang, en, uk)).not.toBe("")));
  expect(Object.values(SAMPLES).map(({ DEMO, FILM }) => [DEMO, FILM].every((text) => text !== undefined && text !== ""))).toEqual([true, true, true, true, true]);
});

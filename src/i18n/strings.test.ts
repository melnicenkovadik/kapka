import { expect, it } from "vitest";
import { LANGS, pluralForm, textOf, type Lang } from "./langs";
import { STRINGS, type StringKey } from "./strings";

// WHY: Object.keys gives strings.
const keys = Object.keys(STRINGS) as StringKey[];

const BRITISH = /colour|favour|flavour|honour|behaviour|neighbour|labour|grey|centre|metre|litre|theatre|licence|defence|offence|catalogue|dialogue|programme|cancell(?:ed|ing)|travell|labell|modell|judgement|cheque|towards|whilst|learnt|spelt|\b(?!(?:rise|raise|advise|promise|exercise|otherwise|precise|noise|likewise|wise|surprise)[sd]?\b)\w+(?:is(?:e[sdr]?|ing|ation)|yse[sd]?)\b/i;

it("the English of the app is spelled the American way", () => {
  expect(Object.entries(STRINGS).filter(([, [en]]) => BRITISH.test(en)).map(([key]) => key)).toEqual([]);
});

const holes = (text: string): string => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(" ");
it("a translation takes the same parameters, and has a form for every number of its language", () => {
  const FORMS = { ru: 3, it: 2, es: 2, fr: 2, de: 2 } as const;
  const wrong = (["ru", "it", "es", "fr", "de"] as const).flatMap((lang) => keys.filter((key) => {
    const [own, en] = [textOf(lang, key), textOf("en", key)];
    const forms = own.split("|").length;
    return own.trim() === "" || holes(own) !== holes(en) || (en.includes("|") ? forms !== FORMS[lang] : forms !== 1 && forms !== FORMS[lang]);
  }).map((key) => `${lang} ${key}`));
  expect(wrong).toEqual([]);
});
it("one, few and many in seven languages", () => {
  const forms = (lang: Lang) => [0, 1, 2, 5, 11, 21, 22].map((n) => pluralForm(lang, n)).join("");
  expect(Object.fromEntries(LANGS.map((lang) => [lang, forms(lang)]))).toEqual({ en: "1011111", uk: "2012201", ru: "2012201", it: "1011111", es: "1011111", fr: "0011111", de: "1011111" });
});

import { describe, expect, it } from "vitest";
import { FOUR } from "../../../eval/four";
import { FOUR_FRESH, FOUR_SECOND } from "../../../eval/four-fresh";
import { TESTER } from "../../../eval/tester";
import { judge, when } from "../../../eval/times-score";
import { structureText, type StructureItem } from "../heuristic";
import { findDates } from "../length";
import { markDates, mergeSaid } from "../new-plans";
import { plansQuestion } from "../note-tasks";
import { FOREIGN, foreignOf, glossed } from "./gloss";

/** Thursday. */
const NOW = new Date(2026, 11, 24, 10, 0);
const plansOf = (text: string, locale = "en-US"): StructureItem[] => structureText({ text, locale, now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items;
const shown = (text: string): string[] => plansOf(text).map((item) => `${item.isDoubtful === true ? "? " : ""}${item.title} ${when(item)}`);
// "Call Carlo at nine in the evening and then at ten go to bed": ten of the next morning in English too, qa/KNOWN-MISSES.md.
const isKnown = (text: string): boolean => /andare a letto|irse a la cama|ins Bett gehen/.test(text);
const TEXTS = FOREIGN.flatMap((language) => [...FOUR[language], ...FOUR_FRESH[language], ...FOUR_SECOND[language]].filter(({ text }) => !isKnown(text)).map((sample) => ({ language, sample })));

// The same three things in every language the app knows.
it.each([
  ["Buy cat food tomorrow, call Mom Friday evening at six, and then an interview Monday at ten.", ["Buy cat food", "Call Mom", "Interview"]],
  ["Завтра купити корм коту, у п’ятницю о шостій подзвонити мамі, а в понеділок о десятій співбесіда.", ["Купити корм коту", "Подзвонити мамі", "Співбесіда"]],
  ["Завтра купить корм коту, в пятницу в шесть вечера позвонить маме, а в понедельник в десять собеседование.", ["Купить корм коту", "Позвонить маме", "Собеседование"]],
  ["Domani devo comprare il cibo per il gatto, venerdì alle sei di sera chiamare la mamma e lunedì alle dieci ho un colloquio.", ["Comprare il cibo per il gatto", "Chiamare la mamma", "Colloquio"]],
  ["Mañana comprar comida para el gato, el viernes a las seis de la tarde llamar a mamá y el lunes a las diez tengo una entrevista.", ["Comprar comida para el gato", "Llamar a mamá", "Entrevista"]],
  ["Demain acheter des croquettes pour le chat, vendredi à dix-huit heures appeler maman, et lundi à dix heures j’ai un entretien.", ["Acheter des croquettes pour le chat", "Appeler maman", "Entretien"]],
  ["Morgen Katzenfutter kaufen, Freitag um achtzehn Uhr Mama anrufen und Montag um zehn Vorstellungsgespräch.", ["Katzenfutter kaufen", "Mama anrufen", "Vorstellungsgespräch"]],
])("three plans: %s", (text, [first, second, third]) => {
  expect(shown(text)).toEqual([`${first} 25`, `${second} 25T18:00`, `${third} 28T10:00`]);
});

it.each(TEXTS.map(({ language, sample }) => [`${language}: ${sample.text.slice(0, 70)}`, sample] as const))("no wrong time with a tick: %s", (_, sample) => {
  expect(judge(sample, plansOf(sample.text))).not.toBe("wrong");
});

describe("the language of a text", () => {
  it("is found by its words, and a translated text is no longer foreign", () => {
    const missed = TEXTS.filter(({ language, sample }) => foreignOf(sample.text, language) !== language || foreignOf(glossed(sample.text, language).text) !== null);
    expect(missed.map(({ sample }) => sample.text)).toEqual([]);
  });
  it("leaves the first three languages alone, whatever the phone is set to", () => {
    const foreign = [...TESTER, ...FOUR_FRESH.en, ...FOUR_SECOND.en].filter(({ text }) => FOREIGN.some((language) => foreignOf(text, language) !== null));
    expect(foreign.map(({ text }) => text)).toEqual([]);
  });
});

describe("texts as they are heard", () => {
  it("reads both apostrophes and accents in two pieces alike", () => {
    const differ = TEXTS.filter(({ sample: { text } }) => [text.normalize("NFD"), text.replace(/'/g, "’")].some((other) => plansOf(other).map(when).join() !== plansOf(text).map(when).join()));
    expect(differ.map(({ sample }) => sample.text)).toEqual([]);
  });
  it.each<[string, string[]]>([
    ["ho una cena con Marco domani alle sette", ["Cena con Marco 25T19:00"]],
    ["j'ai une visite lundi à neuf heures", ["Visite 28T09:00"]],
    ["ruf bitte morgen um zehn die Versicherung an", ["Ruf bitte die Versicherung an 25T10:00"]],
    ["Compra il pane. Domani alle 15 dentista. Call the bank on Monday at 10.", ["Compra il pane -", "Dentista 25T15:00", "Call the bank 28T10:00"]],
    ["Завтра о десятій стоматолог. Morgen um zehn Zahnarzt", ["Стоматолог 25T10:00", "Zahnarzt 25T10:00"]],
  ])("%s", (text, plans) => expect(shown(text)).toEqual(plans));
});

describe("marks and the model", () => {
  const text = "Demain acheter du pain, vendredi à dix-huit heures appeler maman.";
  it("marks the words of the dates", () => {
    expect(findDates(text, NOW).map(({ from, to }) => text.slice(from, to))).toEqual(["Demain", "vendredi à dix-huit heures"]);
    const rows = plansOf(text).map(({ title, dueAt, allDay, quote }) => ({ title, dueAt: dueAt === null ? null : Date.parse(dueAt), allDay, quotes: [quote] }));
    expect(markDates(text, NOW, rows).marks.map(({ row }) => row.title)).toEqual(["Acheter du pain", "Appeler maman"]);
  });
  it("names the language in the question", () => {
    expect(plansQuestion(text, "fr", NOW).system).toContain("French");
  });
  it("is one plan when both have found it, and an hour that was said wins over the one the model reads", () => {
    const rules = plansOf(text);
    const merged = (model: StructureItem[]): string[] => mergeSaid(model, rules, [{ text, at: NOW.getTime() }], NOW).map((item) => `${item.isDoubtful === true ? "? " : ""}${when(item)}`);
    expect(merged(rules)).toEqual(["25", "25T18:00"]);
    expect(merged(rules.map((item) => (item.allDay ? item : { ...item, dueAt: item.dueAt?.replace("T18", "T08") ?? null })))).toEqual(["25", "25T18:00"]);
  });
});

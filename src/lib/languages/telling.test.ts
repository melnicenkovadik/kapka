import { expect, it } from "vitest";
import { dateSpans } from "../parse-date";
import { foreignOf, FOREIGN } from "./gloss";

/** Notes that tell about something. The lists of common words grew from plans, and an Italian story was taken for Spanish because of one "ha": then the model was asked for a Spanish name. */
const TOLD = {
  it: ["la nonna ha raccontato come andò in treno a Torino durante la guerra con una sola valigia", "Marco ha detto che la macchina era vecchia", "hanno cambiato casa e adesso vivono vicino al mare", "la serie era bella ma troppo lunga", "ha una sorella a Madrid", "il vicino aveva ragione", "Luca ha preso la patente", "con la nuova ricetta la torta era perfetta", "una cosa buona ha detto Anna", "erano tutti stanchi"],
  es: ["la abuela contó cómo viajó en tren a Valencia durante la guerra con una sola maleta", "Marcos dijo que el coche era viejo", "han cambiado de casa y ahora viven cerca del mar", "la serie era bonita pero demasiado larga", "tiene una hermana en Roma", "el vecino tenía razón", "Lucas ha sacado el carné", "con la receta nueva la tarta era perfecta", "una cosa buena dijo Ana", "eran todos muy simpáticos"],
  fr: ["mamie a raconté comment elle a pris le train pour Lyon pendant la guerre avec une seule valise", "Marc disait que la voiture était vieille", "ils ont déménagé et vivent près de la mer", "la série était belle mais trop longue", "elle a une sœur à Madrid", "le voisin avait raison", "Lucas a eu son permis", "avec la nouvelle recette la tarte était parfaite", "Anne a dit une bonne chose", "ils étaient tous fatigués"],
  de: ["Oma hat erzählt wie sie im Krieg mit dem Zug nach Leipzig gefahren ist nur mit einem Koffer", "Markus sagte das Auto war alt", "sie sind umgezogen und wohnen jetzt am Meer", "die Serie war schön, aber zu lang", "er hat eine Schwester in Madrid", "der Nachbar hatte recht", "Lukas hat den Führerschein", "vielleicht eine App, die Pflanzen ans Gießen erinnert", "die Lampe hat sie auch", "alle waren müde"],
} as const;

it("a story is read in its own language, also on a phone in another one", () => {
  const wrong = FOREIGN.flatMap((language) => TOLD[language].flatMap((text) => [language, "uk-UA", "en-US"].filter((locale) => foreignOf(text, locale) !== language).map((locale) => `${language} (${locale}) as ${foreignOf(text, locale)}: ${text}`)));
  expect(wrong).toEqual([]);
});
it("English stays English", () => {
  const texts = ["grandma told how she took the train to Leeds during the war", "the series was nice but far too long", "Marco has a sister in Madrid", "they moved and live near the sea", "call Anna at 10 am", "the plants will die without water", "what an era, we were all tired", "en route to Lyon with Ana"];
  expect(texts.filter((text) => foreignOf(text, "en-US") !== null)).toEqual([]);
  expect(["fr-FR", "it-IT", "es-ES", "de-DE"].flatMap((locale) => ["book a table for two", "buy a new lamp and a rug"].filter((text) => foreignOf(text, locale) !== null))).toEqual([]);
});
it("a word that English has too does not make a note foreign", () => {
  const texts = ["Son birthday 12 May", "Try on shoes on Saturday", "Notes on taxes", "I bought a lamp", "Old hat for sale", "Watched a war film", "Plants die in winter", "Come over on Friday", "Call me on Monday", "Pour concrete Tuesday", "Social media post", "Papa turns 70 on 3 June", "Price per box", "Era of silent films", "Sin city tickets",
    "Bring son home at 5", "Turn on heating", "Hat, gloves, scarf", "I love jazz", "On sale: boots"];
  expect(["en-US", "uk-UA", "ru-RU"].flatMap((locale) => texts.filter((text) => foreignOf(text, locale) !== null).map((text) => `${text} (${locale}) ${foreignOf(text, locale)}`))).toEqual([]);
  expect(["Son birthday 12 May", "Try on shoes on Saturday"].map((text) => dateSpans(text, new Date(2026, 11, 24, 10)).length)).toEqual([1, 1]);
  expect([["Son anniversaire le 12 mai", "fr"], ["On mange chez Paul samedi", "fr"], ["Die Oma kommt am Freitag", "de"], ["Vieni con me domani", "it"], ["Dame el libro", "es"]].filter(([text = "", language]) => foreignOf(text, "uk-UA") !== language)).toEqual([]);
});
it("what somebody has is not an hour, and an hour stays one", () => {
  const read = (text: string, language: (typeof FOREIGN)[number]): string => dateSpans(text, new Date(2026, 11, 24, 10), language).map(({ from, to }) => text.slice(from, to)).join("|");
  expect([read("el lunes a las diez tengo una", "es"), read("quiero una", "es"), read("tengo dos", "es"), read("ho un", "it"), read("voglio due", "it"), read("j'ai un", "fr"), read("habe ich ein", "de")]).toEqual(["el lunes a las diez", "", "", "", "", "", ""]);
  expect([read("comer a la una", "es"), read("tengo cita a las dos", "es"), read("ho il dentista alle due", "it"), read("j'ai dentiste à une heure", "fr"), read("Montag um eins", "de")]).toEqual(["a la una", "a las dos", "alle due", "à une heure", "Montag um eins"]);
});

import { LANGS, textOf } from "@/i18n/langs";
import { foreignOf } from "./languages/gloss";
import { describe, expect, it } from "vitest";
import { readRequest, unreadIn, type Read } from "./ask-rules";
import type { Foreign } from "./languages/words";

const now = new Date(2026, 11, 16, 10, 0);
const own: [string, Read][] = [
  ["Нагадай у суботу об 11 про цибулини тюльпанів", { do: "remind", about: "цибулини тюльпанів", to: "у суботу об 11" }],
  ["Нагадай завтра об одинадцятій про квитки", { do: "remind", about: "квитки", to: "завтра об одинадцятій" }],
  ["Нагадай о сьомій про ліки", { do: "remind", about: "ліки", to: "о сьомій" }],
  ["Напомни завтра о новой прививке", { do: "remind", about: "новой прививке", to: "завтра" }],
  ["Remind me on Friday about the lease", { do: "remind", about: "lease", to: "on Friday" }],
];
const foreign: Record<Foreign, [string, Read][]> = {
  it: [
    ["Raccogli tutto sul matrimonio in una cartella separata", { do: "folder", about: "matrimonio" }], ["Metti le note sulla pesca nella cartella Hobby", { do: "folder", about: "pesca", name: "Hobby" }],
    ["Crea una cartella Viaggi e mettici tutto sui voli", { do: "folder", about: "voli", name: "Viaggi" }], ["Aggiungi il tag cucina a tutte le torte", { do: "tag", about: "torte", name: "cucina" }], ["Tagga le note sulla chitarra con musica", { do: "tag", about: "chitarra", name: "musica" }],
    ["Dove ho scritto dell'affitto?", { do: "find", about: "affitto" }], ["Trova le note sul gatto", { do: "find", about: "gatto" }], ["Sposta le cose scadute a domani", { do: "move_plans", plans: "overdue", to: "domani", about: "" }],
    ["Sposta il massaggio a giovedì alle 17", { do: "move_plans", plans: "none", about: "massaggio", to: "giovedì alle 17" }], ["Sposta tutto da martedì a venerdì", { do: "move_plans", plans: "day", from: "martedì", to: "venerdì", about: "" }],
    ["Ricordami domani alle 9 del passaporto", { do: "remind", about: "passaporto" }], ["Elimina le note sui corsi", { do: "trash", about: "corsi" }], ["Elimina tutto", { do: "trash", about: "" }],
    ["Rinomina la cartella Roba in Archivio", { do: "rename_folder", old: "Roba", name: "Archivio" }], ["Rinomina la nota sulle api in Apiario", { do: "rename_note", about: "api", name: "Apiario" }],
  ],
  es: [
    ["Junta todo sobre la boda en una carpeta aparte", { do: "folder", about: "boda" }], ["Pon las notas de pesca en la carpeta Aficiones", { do: "folder", about: "pesca", name: "Aficiones" }], ["Añade la etiqueta cocina a todas las tartas", { do: "tag", about: "tartas", name: "cocina" }],
    ["Etiqueta las notas sobre guitarra con música", { do: "tag", about: "guitarra", name: "música" }], ["¿Dónde escribí sobre el alquiler?", { do: "find", about: "alquiler" }], ["Pasa lo atrasado a mañana", { do: "move_plans", plans: "overdue", to: "mañana", about: "" }],
    ["Mueve el masaje al jueves a las 5", { do: "move_plans", plans: "none", about: "masaje", to: "al jueves a las 5" }], ["Recuérdame mañana a las 9 el pasaporte", { do: "remind", about: "pasaporte" }], ["Borra las notas sobre cursos", { do: "trash", about: "cursos" }],
    ["Cambia el nombre de la carpeta Cosas a Archivo", { do: "rename_folder", old: "Cosas", name: "Archivo" }], ["Bórralo todo", { do: "trash", about: "" }],
  ],
  fr: [
    ["Rassemble tout sur le mariage dans un dossier à part", { do: "folder", about: "mariage" }], ["Mets les notes de pêche dans le dossier Loisirs", { do: "folder", about: "pêche", name: "Loisirs" }], ["Ajoute l'étiquette cuisine à toutes les tartes", { do: "tag", about: "tartes", name: "cuisine" }],
    ["Où ai-je noté le loyer ?", { do: "find", about: "loyer" }], ["Trouve les notes sur l'école", { do: "find", about: "école" }], ["Reporte tout ce qui est en retard à demain", { do: "move_plans", plans: "overdue", to: "demain", about: "" }],
    ["Déplace le massage à jeudi à 17h", { do: "move_plans", plans: "none", about: "massage", to: "jeudi à 17h" }], ["Rappelle-moi demain à 9h le passeport", { do: "remind", about: "passeport" }], ["Supprime les notes sur les cours", { do: "trash", about: "cours" }],
    ["Renomme le dossier Trucs en Archives", { do: "rename_folder", old: "Trucs", name: "Archives" }],
  ],
  de: [
    ["Sammle alles über die Hochzeit in einem eigenen Ordner", { do: "folder", about: "Hochzeit" }], ["Leg die Notizen zum Angeln in den Ordner Hobby", { do: "folder", about: "Angeln", name: "Hobby" }], ["Füge allen Kuchen das Tag Küche hinzu", { do: "tag", about: "Kuchen", name: "Küche" }],
    ["Markiere die Notizen zur Gitarre mit Musik", { do: "tag", about: "Gitarre", name: "Musik" }], ["Wo steht was zur Miete?", { do: "find", about: "Miete" }], ["Verschieb alles Überfällige auf morgen", { do: "move_plans", plans: "overdue", to: "morgen", about: "" }],
    ["Verschiebe die Massage auf Donnerstag um 17 Uhr", { do: "move_plans", plans: "none", about: "Massage", to: "auf Donnerstag um 17 Uhr" }], ["Erinnere mich morgen um 9 an den Reisepass", { do: "remind", about: "Reisepass" }], ["Wirf die Notizen über Kurse weg", { do: "trash", about: "Kurse" }],
    ["Benenne den Ordner Zeug in Archiv um", { do: "rename_folder", old: "Zeug", name: "Archiv" }],
  ],
};
describe("a request read by its words", () => {
  it.each(own)("%s", (text, read) => { expect(readRequest(text, now)).toMatchObject(read); });
  for (const language of ["it", "es", "fr", "de"] as const) it.each(foreign[language])(`${language}: %s`, (text, read) => { expect(readRequest(text, now, language)).toMatchObject(read); });
});

it("reads the examples that the page itself offers, in every language", () => {
  const read = LANGS.flatMap((lang) => (["askExampleFolder", "askExampleMove", "askExampleTag", "askExampleFind"] as const).map((key) => {
    const { do: does, about, plans, to } = readRequest(textOf(lang, key), new Date(2026, 11, 25), foreignOf(textOf(lang, key), lang));
    return does === "move_plans" ? plans === "overdue" && to !== "" : (about ?? "").split(" ").length === 1 && about !== "" && { askExampleFolder: "folder", askExampleTag: "tag", askExampleFind: "find", askExampleMove: "" }[key] === does;
  }));
  expect(read.filter((isRight) => !isRight)).toEqual([]);
});
it("reads what the notes have to be like, and names what it has not read", () => {
  const stateOf = (request: string): Read["state"] => readRequest(request, now).state;
  expect(stateOf("Збери все про кота, що ще не в папці, у папку Кіт")).toMatchObject({ noFolder: true });
  expect(stateOf("Put recipes that have no tag into Kitchen")).toMatchObject({ noTag: true });
  expect(stateOf("Видали покупки, старші за місяць")?.before).toBeLessThan(now.getTime());
  const request = "Видали все про кота, крім фотографій";
  expect(unreadIn(request, now, readRequest(request, now)).length).toBeGreaterThan(0);
  // Another form of a word that was read is read too.
  expect(unreadIn("Все що є про Бублика", now, { do: "find", about: "Бублик" })).toEqual([]);
  expect(unreadIn("what have I got about Willow Pool", now, { do: "find", about: "Willow Pool" })).toEqual([]);
  expect(unreadIn("коли в Соні весілля", now, { do: "find", about: "розпис" })).toEqual(["соні", "весілля"]);
  expect(unreadIn("Видали все про кота", now, readRequest("Видали все про кота", now))).toEqual([]);
});

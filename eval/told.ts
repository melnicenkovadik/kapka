/** Names of notes that tell about something, in German, French, Spanish and Italian: "Wohnung Beschreibung", "cuisine petite" are no names. To be read by eye. Start: TOLD=1 scripts/eval.sh. */
/* eslint-disable no-console -- a script for the terminal */
import { FOREIGN, wordsOf } from "../src/lib/languages/gloss";
import { sortNote } from "../src/lib/note-tasks";
import { askServer, withServer } from "./server";

const NOTES = {
  de: ["also die Wohnung ist im dritten Stock kein Aufzug aber ehrlich gesagt richtig hell die Fenster gehen zum Hof und die Küche ist klein aber für uns reicht sie", "das Auto von Markus hat achtzigtausend Kilometer neue Reifen und einen Kratzer an der Tür er will sechstausend dafür", "der neue Kindergarten gefällt mir große Räume eine nette Erzieherin aber der Weg ist weit", "gestern das Buch über Bienen zu Ende gelesen das Kapitel über den Winter war am schönsten", "Oma hat erzählt wie sie im Krieg mit dem Zug nach Leipzig gefahren ist nur mit einem Koffer", "der Zahnarzt sagt der Zahn oben links braucht eine Krone das kostet ungefähr achthundert Euro"],
  fr: ["alors l'appartement est au troisième sans ascenseur mais il est très lumineux les fenêtres donnent sur la cour la cuisine est petite mais ça nous suffit", "la voiture de Marc a quatre-vingt mille kilomètres des pneus neufs et une rayure sur la portière il en veut six mille", "la nouvelle crèche me plaît de grandes salles une éducatrice gentille mais c'est loin", "j'ai fini hier le livre sur les abeilles le chapitre sur l'hiver était le plus beau", "mamie a raconté comment elle a pris le train pour Lyon pendant la guerre avec une seule valise", "le dentiste dit que la dent en haut à gauche a besoin d'une couronne ça coûte environ huit cents euros"],
  es: ["bueno el apartamento está en el tercero sin ascensor pero entra muchísima luz las ventanas dan al patio la cocina es pequeña pero nos basta", "el coche de Marcos tiene ochenta mil kilómetros ruedas nuevas y un arañazo en la puerta pide seis mil", "la guardería nueva me gusta salas grandes una maestra simpática pero está lejos", "ayer terminé el libro sobre las abejas el capítulo del invierno fue el más bonito", "la abuela contó cómo viajó en tren a Valencia durante la guerra con una sola maleta", "el dentista dice que la muela de arriba a la izquierda necesita una corona cuesta unos ochocientos euros"],
  it: ["allora la casa è al terzo piano senza ascensore ma c'è tantissima luce le finestre danno sul cortile la cucina è piccola ma per noi basta", "la macchina di Marco ha ottantamila chilometri gomme nuove e un graffio sulla portiera ne vuole seimila", "il nuovo asilo mi piace stanze grandi una maestra gentile ma è lontano", "ieri ho finito il libro sulle api il capitolo sull'inverno era il più bello", "la nonna ha raccontato come andò in treno a Torino durante la guerra con una sola valigia", "il dentista dice che il dente in alto a sinistra ha bisogno di una corona costa circa ottocento euro"],
};
/** Ordinary notes and the folder each belongs in: the examples that teach the names must not spoil the folders. */
const PLACED = {
  de: [["Milch, Brot, Eier und Waschmittel", "Einkaufen"], ["neue Lampe und zwei Kissen kaufen", "Einkaufen"], ["Kunde will das Angebot bis Montag, Präsentation noch kürzen", "Arbeit"], ["im Team besprochen: der Release kommt erst im Januar", "Arbeit"], ["vielleicht eine App, die Pflanzen ans Gießen erinnert", "Ideen"], ["man könnte einen Podcast über alte Häuser machen", "Ideen"], ["Paket abholen, Miete überweisen, Fahrrad zur Reparatur bringen", "Aufgaben"], ["heute im Park gesessen und an die Kindheit gedacht", "Persönlich"]],
  fr: [["lait, pain, œufs et lessive", "Courses"], ["acheter une nouvelle lampe et deux coussins", "Courses"], ["le client veut le devis avant lundi, raccourcir la présentation", "Travail"], ["vu en équipe : la sortie du produit est repoussée à janvier", "Travail"], ["peut-être une appli qui rappelle d'arroser les plantes", "Idées"], ["on pourrait faire un podcast sur les vieilles maisons", "Idées"], ["récupérer le colis, payer le loyer, porter le vélo à réparer", "À faire"], ["assis au parc aujourd'hui, j'ai repensé à mon enfance", "Personnel"]],
  es: [["leche, pan, huevos y detergente", "Compras"], ["comprar una lámpara nueva y dos cojines", "Compras"], ["el cliente quiere el presupuesto antes del lunes, acortar la presentación", "Trabajo"], ["hablado con el equipo: el lanzamiento pasa a enero", "Trabajo"], ["quizás una app que recuerde regar las plantas", "Ideas"], ["se podría hacer un podcast sobre casas antiguas", "Ideas"], ["recoger el paquete, pagar el alquiler, llevar la bici a arreglar", "Tareas"], ["hoy sentado en el parque pensé en mi infancia", "Personal"]],
  it: [["latte, pane, uova e detersivo", "Spesa"], ["comprare una lampada nuova e due cuscini", "Spesa"], ["il cliente vuole il preventivo entro lunedì, accorciare la presentazione", "Lavoro"], ["deciso con il team: il lancio slitta a gennaio", "Lavoro"], ["magari un'app che ricorda di annaffiare le piante", "Idee"], ["si potrebbe fare un podcast sulle case antiche", "Idee"], ["ritirare il pacco, pagare l'affitto, portare la bici a riparare", "Da fare"], ["oggi seduto al parco ho ripensato alla mia infanzia", "Personale"]],
} as const;
const main = async (): Promise<void> => {
  const model = process.argv[2] ?? "gemma-4-E2B-it-Q4_0";
  await withServer(`.tmp-run/models/${model}.gguf`, async () => {
    for (const language of FOREIGN) {
      const folders = [...new Set(wordsOf(language).examples.filed.map(([, name]) => name))].map((name) => ({ id: name, name }));
      const sort = (text: string) => sortNote(askServer, { text, locale: language, now: new Date(2026, 11, 24, 10), timezone: "Europe/Berlin", source: "voice", folders });
      let right = 0;
      for (const [text, folder] of PLACED[language]) {
        const { title, folderId } = await sort(text);
        right += Number(folderId === folder);
        if (folderId !== folder) console.log(`${language} wrong folder: ${folderId ?? "-"}, not ${folder} | ${title} | ${text}`);
      }
      console.log(`${language} folders ${right} of ${PLACED[language].length}`);
      for (const text of NOTES[language]) {
        const { title, folderId } = await sort(text);
        console.log(`${language} ${title} [${folderId ?? "-"}] | ${text.slice(0, 70)}`);
      }
    }
  });
};
void main();

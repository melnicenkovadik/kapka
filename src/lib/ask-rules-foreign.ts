import type { Read } from "./ask-rules";
import type { Foreign } from "./languages/words";
import { parseDate } from "./parse-date";

/** ask-rules.ts for Italian, Spanish, French and German. The order of the words is the same in all four, so only the words stand here. Regular expressions without borders. */
type Lexicon = {
  remind: string; trash: string; bin: string; find: string; put: string; move: string; rename: string; tagIt: string;
  folder: string; note: string; tag: string; overdue: string; about: string;
  /** Before a folder, before a new day, before the day a plan is on now, before a new name, before a tag. */
  into: string; to: string; from: string; as: string; with: string;
  /** "A separate one", "called": beside the word "folder". */
  own: string; called: string;
  /** Words that ask for something and say nothing about the topic. */
  empty: string;
  /** What a verb leaves at the end: "wirf ... weg". */
  tail?: string;
};
const LEXICONS: Record<Foreign, Lexicon> = {
  it: {
    remind: "(?:ricorda|rammenta|avvisa)(?:mi|rmi)|fammi (?:ricordare|un promemoria)", trash: "elimina(?:re|mi)?|cancella(?:re|mi)?|butta(?:re)?(?: via)?|getta(?:re)?(?: via)?|rimuov(?:i|ere)|cestina(?:re)?", bin: "(?:nel|al|in) cestino",
    find: "trova(?:re|mi)?|cerca(?:re|mi)?|mostra(?:re|mi)?|fammi vedere|dove|cosa|che cosa|quando|qual|quale|quali|quant[oaie]|chi|c' è|c'è|ci sono|ho|avevo|elenca|dimmi", put: "mett(?:i|ere|ici|ile|ili|ilo|ila)|raccogli(?:ere)?|raggruppa(?:re)?|riunisci|sposta(?:re|le|li)?|crea(?:re)?|fai|aggiungi(?:le|li)?|inserisci|archivia|sistema|voglio|vorrei|porta",
    move: "sposta(?:re)?|rimanda(?:re)?|posticipa(?:re)?|rinvia(?:re)?|anticipa(?:re)?|trasferisci", rename: "rinomina(?:re)?|cambia(?:re)?(?: il)? nome (?:a|al|alla|della|del|dell')", tagIt: "tagga(?:re)?|etichetta(?:re)?|contrassegna|segna(?:re)?",
    folder: "cartell[ae]", note: "not[ae]|appunt[oi]", tag: "tag|etichett[ae]", overdue: "scadut[oaie]|in ritardo|arretrat[oaie]", about: "su|sul|sullo|sulla|sui|sugli|sulle|sull'|riguardo(?: a| al| alla)?|riguard(?:ante|anti|a|ano)|a proposito d[ei]l?l?a?|parl(?:a|ano) d(?:i|el|ella|ei|elle|ell')",
    into: "in|nel|nella|nell'|dentro|sotto", to: "a|al|allo|alla|all'|per|per il|fino a", from: "di|da|del|dal|della|dalla|per", as: "in|a|come", with: "con|come", own: "nuov[ao]|separat[ao]|apposit[ao]|propri[ao]|a parte|unic[ao]|divers[ao]", called: "chiamat[ao]|di nome|dal nome",
    empty: "il|lo|la|i|gli|le|l'|un|uno|una|un'|tutto|tutt[aie]|ogni|qualcosa|quello|quell[aie]|quei|che|ciò|di|del|dello|della|dei|degli|delle|dell'|d'|a|al|alla|alle|ai|agli|all'|da|con|per|in|nel|nella|e|ed|mi|mie[ei]?|mio|mia|ho|era|erano|c'|è|sono|siano|scritt[oaie]|dett[oaie]|parla(?:no|to|vo)?|not[ae]|appunt[oi]|promemoria|impegni|cose|roba|vecchi[eao]?|inutil[ei]|lì|là|dentro|questa|questo|per favore|favore|via|definitivamente|sempre|ci|si|avevo|qualche|alcun[ei]",
  },
  es: {
    remind: "recu[ée]rda(?:me|nos)|recordar?me|recu[ée]rdeme|av[ií]same|acu[ée]rdame", trash: "elim[ií]n(?:a|ar|e|ame|alas|alos)|b[oó]rr(?:a|ar|e|ame|alas|alos|alo|ala)|t[ií]r(?:a|ar|alas|alos)|quit(?:a|ar)|suprim(?:e|ir)|desecha", bin: "(?:a|en) la (?:papelera|basura)",
    find: "enc(?:ue|o)ntr(?:a|ar)|encu[ée]ntrame|b[uú]sc(?:a|ar|ame)|m(?:ue|o)str(?:a|ar)|mu[ée]strame|ens[eé][ñn]ame|d[oó]nde|qu[eé]|cu[aá]ndo|cu[aá]l(?:es)?|cu[aá]nt[oa]s?|hay|tengo|lista|dime|qui[eé]n|ver", put: "p[oó]n(?:er|las|los|lo|la)?|m[eé]t(?:e|er|elas|elos|elo)|junt(?:a|ar)|re[uú]n(?:e|ir)|agrupa(?:r)?|m[uo][eé]?v(?:e|er)|guarda(?:r)?|crea(?:r)?|haz|a[ñn]ad(?:e|ir)|agrega(?:r)?|coloca(?:r)?|pasa(?:r)?|quiero|organiza|recoge|recopila|archiva|manda(?:r)?",
    move: "m[uo]e?v(?:e|er)|pas(?:a|ar)|aplaz(?:a|ar)|posp(?:on|oner)|posterg(?:a|ar)|retras(?:a|ar)|cambi(?:a|ar)|traslad(?:a|ar)|adelant(?:a|ar)", rename: "renombr(?:a|ar)|(?:cambia|cambiar)(?: el| de)? nombre (?:de|del|a|al)", tagIt: "etiquet(?:a|ar)|marc(?:a|ar)",
    folder: "carpetas?", note: "notas?|apuntes?", tag: "etiquetas?|tags?", overdue: "vencid[oa]s?|atrasad[oa]s?|caducad[oa]s?|retrasad[oa]s?", about: "sobre|acerca del?|respecto al?|relacionad[oa]s? con|que hablan? del?|(?:que )?tienen? que ver con",
    into: "en|a|dentro de", to: "a|al|para|para el|hasta|hasta el", from: "de|del|desde|desde el|para el", as: "a|como|por|en", with: "con|como", own: "nuev[ao]|aparte|separad[ao]|propi[ao]|distint[ao]|sol[ao]|independiente", called: "llamad[ao]|de nombre|con el nombre(?: de)?|que se llame",
    empty: "el|la|los|las|lo|un|una|unos|unas|todo|toda|todos|todas|algo|cada|que|de|del|al|a|con|para|en|y|e|mi|mis|me|he|había|hay|era|estaba|está|están|sea|sean|son|es|escrit[oa]|escrib[ií]|apunt[eé]|dij[eo]|dicho|habla(?:n)?|notas?|apuntes?|recordatorios?|cosas?|planes|viej[oa]s?|antigu[oa]s?|inútiles|ahí|allí|dentro|esta|este|por|favor|para siempre|siempre|definitivamente|se|tengo|algun[oa]s?|algún|tema",
  },
  fr: {
    remind: "rappel(?:le|er|ez)[- ]?moi|me rappeler|pr[eé]viens[- ]moi", trash: "supprime[rz]?|efface[rz]?|jett?e[rz]?|enl[eèé]ve[rz]?|retire[rz]?|vire", bin: "(?:à|dans) la (?:corbeille|poubelle)",
    find: "(?:re)?trouve[rz]?(?:[- ]moi)?|(?:re)?cherche[rz]?(?:[- ]moi)?|montre[rz]?(?:[- ]moi)?|affiche[rz]?|o[uù]|quand|quel(?:le)?s?|qu'|que|quoi|combien|qui|est-ce|ai-je|y a-t-il|liste|dis[- ]moi|voir", put: "met(?:s|tre|tez)(?:[- ]les?)?|range[rz]?(?:[- ]les?)?|rassemble[rz]?|regroupe[rz]?|r[eé]uni(?:s|r)|d[eé]place[rz]?(?:[- ]les?)?|cr[eé]e[rz]?|fais|ajoute[rz]?(?:[- ]les?)?|classe[rz]?|place[rz]?|veux|voudrais",
    move: "d[eé]place[rz]?|d[eé]cale[rz]?|reporte[rz]?|repousse[rz]?|remet(?:s|tre)|avance[rz]?|passe[rz]?", rename: "renomme[rz]?|change[rz]? le nom (?:du|de|de la)", tagIt: "tague?(?:r|z)?|[eé]tiquet(?:te|er|ez)|marque[rz]?",
    folder: "dossiers?", note: "notes?", tag: "tags?|[eé]tiquettes?", overdue: "en retard|échue?s?|dépassée?s?|expirée?s?|périmée?s?", about: "sur|à propos (?:de la|de l'|du|des|de|d')|au sujet (?:de la|de l'|du|des|de|d')|concernant|(?:qui )?concerne(?:nt)?|qui parlent? (?:de la|de l'|du|des|de|d')",
    into: "dans|sous|en", to: "à|au|pour|jusqu'à|jusqu'au|vers", from: "de|du|d'|prévue?s?(?: pour)?", as: "en|comme|à", with: "avec|comme|en|par", own: "nouveau|nouvel|séparé|à part|propre|distinct|spécial|même", called: "appelé|nommé|intitulé|du nom de",
    empty: "le|la|les|l'|un|une|des|du|de|d'|tout|toute|tous|toutes|chaque|quelque|chose|ce|cette|ces|c'|qui|que|qu'|est|sont|était|étaient|à|a|au|aux|avec|pour|dans|en|et|mon|ma|mes|me|m'|j'|je|ai|avais|y|il|écrit|dit|not[eé]|parle(?:nt)?|notes?|rappels?|choses?|affaires?|trucs?|vieux|vieil(?:le)?s?|anciens?|anciennes?|inutiles?|là|dedans|s'|plaît|te|vous|définitivement|toujours|se|trouve(?:nt)?|soit|quelques|moi|mis|parlé",
  },
  de: {
    remind: "erinner[en]?(?: sie)? mich|erinnere(?: sie)? mich", trash: "l[oö]sch(?:e|en)?|entfern(?:e|en)?|wirf|schmei(?:ß|ss)e?", bin: "in den (?:papierkorb|müll|mülleimer)|in die tonne",
    find: "finde?|such(?:e|en)?|zeige?(?: mir)?|wo|was|wann|welche[rsnm]?|wie ?viele?|gibt es|habe ich|wer|liste|sag mir|steht|wie (?:ist|sind|heißt|war)", put: "leg(?:e|en)?|pack(?:e|en)?|samml?e?l?e?n?|verschieb(?:e|en)?|steck(?:e|en)?|erstell(?:e|en)?|mach(?:e|en)?|ordne|sortier(?:e|en)?|stell(?:e|en)?|tu|f[uü]ge?|will|möchte|fass(?:e)?|gib|räum(?:e|en)?|bring(?:e)?",
    move: "verschieb(?:e|en)?|verleg(?:e|en)?|schieb(?:e|en)?", rename: "benenne?n?|nenne?|umbenennen", tagIt: "tagg?en?|tagge|markier(?:e|en)?|kennzeichne|versieh",
    folder: "ordners?", note: "notiz(?:en)?", tag: "tags?|schlagw[oö]rte?r?|etiketts?|etikett", overdue: "überfällig(?:e[nrsm]?)?|verpasst(?:e[nrsm]?)?|abgelaufene?[nrsm]?", about: "über|zum thema|zu(?! tun)|zum|zur|rund ums?|betreffend|bezüglich|vom thema",
    into: "in|ins|im|unter", to: "auf|auf den|für|bis|zu|zum|nach", from: "von|vom|am|für", as: "in|auf|zu|nach|als", with: "mit|als", own: "neuen?|neuer|eigenen?|separaten?|extra|gesonderten?|einzelnen?", called: "namens|genannt|mit dem namen",
    empty: "der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|alle[nrsm]?|alles|jede[nrsm]?|etwas|was|von|vom|zu|zum|zur|mit|für|im|in|ins|am|an|auf|und|mein[e]?[nrsm]?|mich|mir|ich|habe|hatte|hab|war|waren|ist|sind|es|gibt|steht|stand|geschrieben|geschrieben|gesagt|notiert|notiz(?:en)?|erinnerung(?:en)?|sachen|dinge?|zeug|alte[nrsm]?|unnötige[nrsm]?|da|dort|dahin|hinein|rein|dieser?|diese[nsm]?|bitte|weg|endgültig|immer|für immer|hinzu|zusammen|an|um|ab|haben|einige|meine[nrsm]?|daran|daß|dass|tun|hat|irgendwo|nochmal|dazu",
    tail: "weg|hinzu|zusammen|rein|hinein|um|ab|an|ein",
  },
};

const L = "\\p{L}\\p{N}";
/** "Dell'affitto", "l'école": the article is a word of its own while the request is read. */
const split = (text: string): string => text.replace(/[’ʼ`]/g, "'").replace(/(?<=(?<!\p{L})(?:l|d|un|dell|all|dall|nell|sull|c|qu|j|m|t|s|n|jusqu))'(?=\p{L})/giu, "' ").replace(/\s+/g, " ").trim();
const joined = (text: string): string => text.replace(/(\p{L}') (?=\p{L})/gu, "$1");
const name = (text: string): string => joined(text).replace(/^["«“„\s]+|["»”“.!?,\s]+$/gu, "");
const rx = (source: string): RegExp => new RegExp(source, "iu");
const word = (source: string): string => `(?<![${L}])(?:${source})(?![${L}])`;

type Reader = (text: string, now: Date) => Read;
const readerOf = (language: Foreign): Reader => {
  const { remind, trash, bin, find, put, move, rename, tagIt, folder, note, tag, overdue, about, into, to, from, as, with: by, own, called, empty, tail } = LEXICONS[language];
  const idle = rx(`^(?:${[empty, put, move, trash, find, tagIt, note].join("|")})(?![${L}-])[\\s,.:;?!]*`);
  const idleEnd = rx(`(?:^|\\s)(?:${[empty, tail].filter((part) => part !== undefined).join("|")})$`);
  const strip = (text: string): string => {
    let rest = text.trim();
    for (let next = rest.replace(idle, ""); next !== rest && rest !== ""; next = rest.replace(idle, "")) rest = next.trim();
    rest = rest.replace(/[\s,.:;?!]+$/, "");
    for (let next = rest.replace(idleEnd, ""); next !== rest && rest !== ""; next = rest.replace(idleEnd, "")) rest = next.trim();
    return joined(rest);
  };
  const topicOf = (text: string): string => strip(rx(`^.*?${word(about)}\\s+(.+)$`).exec(text)?.[1] ?? text);
  const dateOf = (text: string, now: Date) => parseDate(joined(text), now, language);
  const quotes = "[\"«“„][^\"»”“]{1,40}[\"»”“]";
  const stop = word([about, by, into, to, empty, put].join("|"));
  const NAME = `(${quotes}|(?!${stop}|${word(own)})[${L}'-]+(?:\\s+(?!${stop})[${L}'-]+){0,2})`;
  const renamed = rx(`^(?:${rename})\\s+(?:(?:${empty})\\s+)*?(${folder}|${note})\\s+(.+?)\\s+(?:${as})\\s+(.+?)${tail === undefined ? "" : `(?:\\s+(?:${tail}))?`}$`);
  const inFolder = rx(`(?:${word(into)}\\s+)?(?:${word(`${own}|${empty}`)}\\s+)*${word(folder)}(?:\\s+(?:${own})(?![${L}]))?(?:\\s+(?:${called}))?(?:\\s*:?\\s+${NAME})?`);
  const tagged = rx(`^(?:${tagIt})\\s+(.+?)\\s+(?:${by})\\s+(?:(?:${empty})\\s+)*(?:(?:${tag})\\s+)?${NAME}(?:\\s+(?:${tail ?? "(?!)"}))?$`);

  const readDates = (text: string, now: Date): { rest: string; from: string; to: string } => {
    let rest = text;
    let day = "";
    // The first "to ..." after which there is nothing but a date, or else the last one with a date in it.
    const ends = [...text.matchAll(new RegExp(word(to), "giu"))].map(({ index }) => text.slice(index)).map((phrase) => [phrase, phrase.replace(rx(`^(?:${to})\\s+`), "")] as const);
    const isDate = (phrase: string): boolean => dateOf(phrase, now).dueAt !== null;
    const isBare = (phrase: string): boolean => isDate(phrase) && dateOf(phrase, now).rest === "";
    const end = ends.find((pair) => pair.some(isBare)) ?? [...ends].reverse().find((pair) => pair.some(isDate));
    if (end !== undefined) {
      day = joined(end.find(isBare) ?? end.find(isDate) ?? "");
      rest = text.slice(0, text.length - end[0].length);
    }
    for (const match of rest.matchAll(new RegExp(`${word(from)}\\s+([${L}']+)`, "giu"))) {
      if (!isDate(match[1] ?? "")) continue;
      return { rest: `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`, from: match[1] ?? "", to: day };
    }
    return { rest, from: "", to: day };
  };

  return (request, now) => {
    const text = split(request).replace(/^[¿¡\s]+|[.!?\s]+$/g, "");
    const starts = (source: string): boolean => rx(`^${word(source)}`).test(text);
    const [, what = "", old = "", fresh = ""] = renamed.exec(text) ?? [];
    if (fresh !== "") return rx(`^(?:${folder})$`).test(what) ? { do: "rename_folder", old: name(old), name: name(fresh) } : { do: "rename_note", about: topicOf(old), name: name(fresh) };
    if (starts(rename)) return {};
    if (starts(remind)) {
      const rest = text.replace(rx(`^(?:${remind})\\s*`), "");
      const { dueAt, rest: topic } = dateOf(rest, now);
      return dueAt === null ? { do: "remind" } : { do: "remind", about: topicOf(split(topic)), to: joined(rest) };
    }
    if (rx(word(trash)).test(text) || rx(word(bin)).test(text)) return { do: "trash", about: topicOf(text.replace(rx(word(bin)), " ").replace(rx(word(trash)), " ").trim()) };
    if (starts(find) && !starts(put)) return { do: "find", about: topicOf(text) };

    const verbal = tagged.exec(text);
    if (verbal !== null) return { do: "tag", about: topicOf(verbal[1] ?? ""), name: name(verbal[2] ?? "") };
    const isLate = rx(word(overdue)).test(text);
    const noun = rx(`${word(tag)}\\s+${NAME}`).exec(starts(tagIt) ? text.replace(rx(`^(?:${tagIt})`), (verb) => " ".repeat(verb.length)) : text);
    if (noun !== null) {
      const said = noun[1] ?? "";
      const tagName = rx(`^${quotes}`).test(said) ? said : said.split(" ")[0] ?? "";
      const at = noun.index + noun[0].length - said.length;
      return { do: "tag", name: name(tagName), about: topicOf(`${text.slice(0, noun.index)} ${text.slice(at + tagName.length)}`.replace(rx(word(overdue)), " ")), plans: isLate ? "overdue" : "none" };
    }
    if (starts(tagIt)) return { do: "tag", about: topicOf(text) };
    // "Put a tag on the recipes": it has no name, so it gets the one of the topic.
    if (starts(put) && !starts(move) && rx(word(tag)).test(text) && !rx(word(folder)).test(text)) return { do: "tag", about: topicOf(text.replace(rx(word(tag)), " ").replace(/\s+/g, " ")) };
    const place = inFolder.exec(text);
    if (place !== null && (rx(word(put)).test(text) || rx(word(move)).test(text))) {
      const folderName = name(place[1] ?? "");
      return { do: "folder", about: topicOf(`${text.slice(0, place.index)} ${text.slice(place.index + place[0].length)}`.trim()), ...(folderName === "" ? {} : { name: folderName }) };
    }
    if (starts(move) || isLate) {
      const { rest, from: day, to: when } = readDates(text.replace(rx(word(overdue)), " "), now);
      if (when !== "") return { do: "move_plans", to: when, from: day, about: strip(rest), plans: isLate ? "overdue" : day === "" ? "none" : "day" };
    }
    const shelf = starts(put) ? rx(`^(.+)\\s+(?:${into})\\s+(?:(?:${empty})\\s+)*${NAME}$`).exec(text) : null;
    return shelf === null ? {} : { do: "folder", about: topicOf(shelf[1] ?? ""), name: name(shelf[2] ?? "") };
  };
};
const READERS: Record<Foreign, Reader> = { it: readerOf("it"), es: readerOf("es"), fr: readerOf("fr"), de: readerOf("de") };
export const readForeign = (request: string, now: Date, language: Foreign): Read => READERS[language](request, now);

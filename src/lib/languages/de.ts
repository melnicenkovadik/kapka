import { counted, dictionary, lines, type Words } from "./words";

const ONES = "ein zwei drei vier fünf sechs sieben acht neun".split(" ");
const TENS = [["zwanzig", 20], ["dreißig", 30], ["dreissig", 30], ["vierzig", 40], ["fünfzig", 50]] as const;
/** "Fünfunddreißig": the ones stand first. */
const COMPOUND = Object.fromEntries(TENS.flatMap(([ten, value]) => [[ten, value], ...ONES.map((one, index): [string, number] => [`${one}und${ten}`, value + index + 1])]));
const FIRST = "erst zweit dritt viert fünft sechst siebt acht neunt zehnt elft zwölft dreizehnt vierzehnt fünfzehnt sechzehnt siebzehnt achtzehnt neunzehnt zwanzigst".split(" ");
/** "Am fünften", "der einunddreißigste". */
const ORDINALS = Object.fromEntries([...FIRST.map((stem, index): [string, number] => [stem, index + 1]), ...ONES.map((one, index): [string, number] => [`${one}undzwanzigst`, index + 21]), ["dreißigst", 30] as const, ["einunddreißigst", 31] as const]
  .flatMap(([stem, value]) => ["en", "er", "e", "em"].map((end): [string, number] => [stem + end, value])));

const PREFIX = "(?:ab|an|auf|aus|ein|mit|vor|zu|weg|raus|rein|heraus|hinaus|runter|rüber|hin|her|nach|zurück|um|unter|durch|heim|los|fest|bereit|fertig|sauber|kennen|vorbei|teil|statt|über|wieder|weiter|frei|be|ver|er|ent|zer)";
const STEM = "(?:kauf|ruf|hol|bring|geh|fahr|nehm|geb|mach|schreib|schick|send|zahl|such|stell|leg|räum|putz|wasch|koch|back|les|lern|üb|spiel|treff|seh|schau|red|sprech|sag|frag|antwort|buch|bestell|reservier|storniere?|kündig|melde?|prüf|check|kontrollier|reparier|druck|scann|unterschreib|füll|gieß|fütter|impf|schneid|bügel|saug|wisch|trag|zieh|häng|bau|mal|streich|sammel|sortier|organisier|plan|bereit|feier|gratulier|schenk|pack|tausch|wechsel|lad|tank|park|miet|leih|erledig|teil|besuch|begleit|treib|turn|jogg|schwimm|lauf|renn|wander|trainier|telefonier|wart|denk|erinner|vergess|öffn|schließ|schalt|dreh|setz|install|installier|aktualisier|änder|korrigier|übersetz|präsentier|abonnier|formulier|notier|ess|trink|schlaf|dusch|ruh|entspann|werf|schmeiß|liefer|sorg|küm+er|helf|einkauf|find|überweis|weis|leer|staub|mäh|pflanz|stopf|näh|kleb|google|recherchier|klär|besprech|stimm|sprech|zeig|führ|nutz|lös|heb|tu|komm|bleib|steh|wart|sing|tanz|zeichn)";
/** "Rausbringen", "rauszubringen", "zu kaufen". */
const VERBS = `(?:${PREFIX})*(?:zu)?${STEM}(?:e?n|ern|eln)|ab(?:zu)?geben|sein|tun`;

export const de: Words = {
  common: "die sie er es hat hatte hatten sind waren wie an ans nur aus durch über sehr schon sein seine neue neuer neues " +
    "des ins der das den dem ein eine einen einem einer und ist nicht ich du wir ihr mich mir uns mit für auf zu zum zur bei beim im vom von noch auch dann danach oder aber wenn dass daß morgen heute gestern übermorgen abend abends morgens nachmittag nachmittags mittag vormittag nacht nachts früh uhr halb viertel um " +
    "montag dienstag mittwoch donnerstag freitag samstag sonnabend sonntag montags dienstags mittwochs donnerstags freitags samstags sonntags januar jänner februar märz april mai juni juli august september oktober november dezember jeden jede jedes tag tage tagen woche wochen monat monate stunde stunden minuten " +
    "erinnere erinner vergiss vergessen muss müssen soll möchte habe haben nächsten nächste nächster kommenden kaufen anrufen holen abholen bringen gehen machen bezahlen kauf ruf termin treffen besprechung geburtstag arzt zahnarzt vorstellungsgespräch mama papa zwei drei vier fünf sechs sieben acht neun zehn elf zwölf nein doch warte entschuldigung lieber bis vor nach alle war montagabend freitagabend müll einkaufen essen",
  numbers: { ...counted("null ein/eins/eine/einen/einer/einem zwei/zwo drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn"), ...COMPOUND },
  ordinals: ORDINALS,
  weekdays: ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag|sonnabend"],
  months: ["januar|jänner", "februar|feber", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"],
  clock: "(\\d{1,2})[:.](\\d{2})(?:\\s*uhr)?|({H})\\s*uhr\\s+({MM})(?!\\p{L}|\\s+minuten)|(drei\\s?viertel)\\s+({H})|(mitternacht)|(mittag)|(?:(?:(viertel)|({MM})(?:\\s+minuten)?)\\s+(nach|vor)\\s+)?(halb\\s+)?({H})(?:\\s*uhr)?",
  // "Halb acht" is half past seven, "fünf vor halb acht" is 7:25.
  readClock: ([, hour, minute, hourUhr, minuteUhr, three, next, isMidnight, isNoon, quarter, count, side, half, named], number) => {
    if (isMidnight !== undefined || isNoon !== undefined) return { hour: isNoon === undefined ? 0 : 12, minute: 0 };
    const back = (value: number): number => (value > 12 ? value - 1 : (value + 11) % 12 || 12);
    if (three !== undefined) return { hour: back(number(next ?? "")), minute: 45 };
    if (hour !== undefined) return { hour: Number(hour), minute: Number(minute) };
    if (hourUhr !== undefined) return { hour: number(hourUhr), minute: number(minuteUhr ?? "") };
    const said = number(named ?? "");
    const [base, start] = half === undefined ? [said, 0] : [back(said), 30];
    const shift = side === undefined ? 0 : (quarter !== undefined ? 15 : number(count ?? "")) * (side.toLowerCase() === "vor" ? -1 : 1);
    return start + shift < 0 ? { hour: back(base), minute: 60 + shift } : { hour: base, minute: start + shift };
  },
  clockAlone: "(?:(?:viertel|{MM})\\s+(?:nach|vor)\\s+)?halb\\s+{H}(?:\\s*uhr)?|(?:viertel|(?:{MM})(?:\\s+minuten)?)\\s+(?:nach|vor)\\s+{H}(?:\\s*uhr)?|drei\\s?viertel\\s+{H}|{H}\\s*uhr(?:\\s+(?:{MM})(?!\\p{L}))?|\\d{1,2}:\\d{2}(?:\\s*uhr)?|\\d{1,2}\\.\\d{2}\\s*uhr",
  parts: [["morgens|in der früh|früh|am morgen|vormittags|am vormittag|in der frühe", "morning"], ["nachmittags|am nachmittag|mittags", "afternoon"], ["abends|am abend", "evening"], ["nachts|in der nacht", "night"]],
  partOf: [["(?:am )?abend des", "evening"], ["(?:am )?(?:morgen|vormittag) des", "morning"], ["(?:am )?nachmittag des", "afternoon"]],
  after: "(?<!(?:viertel|{MM}|minuten)\\s)nach(?=\\s+(?:{H}\\s*uhr|\\d{1,2}:\\d))|ab(?=\\s+{H}\\s*uhr)",
  at: "(?:von|vor)(?=\\s*\\d{1,2}:\\d{2})|um|gegen|so gegen|so um|ab|kurz vor(?=\\s+{CLOCK})",
  by: "bis spätestens|spätestens bis|spätestens am|spätestens um|spätestens|bis zum|bis um|bis|vor(?=\\s+{WD})|vor(?=\\s+{H}\\s*uhr)", until: "bis einschließlich", from: "von|vom|ab|zwischen", to: "bis zum|bis|auf|und(?=\\s+{H}\\s*uhr)", and: "und",
  on: "am|an dem|den|dem|der|vom|zum|für|auf", of: "des", theDay: "am|den|zum",
  counted: "karten|kinder|personen|leute|freunde|kollegen",
  every: "jeden|jede|jedes|alle", next: "nächst(?:en|er|e)|kommend(?:en|er|e)", thisOne: "diesen|dieser", nextWeek: "(?:in der |der )?(?:nächste[nr]?|kommende[nr]?) woche",
  in: "in", for: "für|dauert|dauer", before: "vorher|davor|zuvor|früher|vor(?=\\s+(?:dem|der|beginn|meinem|unserem))", lasting: "lang|lange",
  units: { minute: "minuten?|min", hour: "stunden?|std", day: "tag(?:en|e)?", week: "wochen?", month: "monat(?:en|e|s)?", year: "jahr(?:en|e|es)?" },
  half: "halbe?", halfHour: "(?:einer |eine |ner |ne )?halben? stunde", hourAndHalf: "anderthalb stunden|eineinhalb stunden|einer? stunde und einer? halben?",
  glued: [["morgen|früh|vormittag", "morning"], ["mittag(?!\\s+(?:um|gegen|ab)\\s)", "at 12:00"], ["nachmittag|mittag", "afternoon"], ["abend|nacht", "evening"]],
  first: [...lines(`
    (?:es regnet|regnet es|es wird regnen|wird es regnen|regen)(?: den ganzen tag)? => rain
    (?:es schneit|schneit es|es wird schneien|wird es schneien)(?: den ganzen tag)? => snow
    (?:es wird|wird es|es ist) (?:sehr )?(?:kalt|warm|heiß|sonnig) => cold
    (?:ich|wir) (?:muss|müssen|soll|sollen)(?=[^.,;!?\\n]*\\snicht mehr(?!\\p{L})) => i don't have to
    (?:sag|gib)(?: mir| uns)(?=[^.!?\\n]*\\sbescheid) => remind me
    bescheid(?=\\s*(?:$|[.!?])) => 
    mir ist eingefallen,? dass|ich habe mich erinnert,? dass => i remembered that
    (?:eine )?viertelstunde (?:vorher|vor(?=\\s+(?:dem|der))) => 15 minutes before
    (?<=erinner(?:e|t)? (?:mich|uns)[^.!?\\n]*\\s)(?:daran|dran)(?:,? dass (?:ich|wir))?|(?<=erinner(?:e|t)? (?:mich|uns)[^.!?\\n]*\\s),?dass (?:ich|wir) => to 
    (?<=(?:{WD})\\s)in (?:einer|1) woche => after next
    (?<=(?:wurde|ist|habe|haben|hat)(?!\\p{L})[^.!?\\n]*\\s)(?:verschoben|verlegt) => moved
    (?:bitte )?(?:nicht vergessen|vergiss nicht|vergesst nicht|denke? (?:bitte )?(?:daran|dran)|nicht zu vergessen)(?=[,:]?\\s+\\S)(?:[,:]? (?:dass ich|dass wir|dass))?,? => don't forget to 
    ,? ?(?:bitte )?nicht vergessen(?=\\s*(?:$|[.!?])) => 
    (?:bitte )?(?:kannst du |könntest du )?(?:erinner[en]?|erinnert)(?: du)? (?:mich|uns)(?: bitte)?(?: daran| dran),? (?:dass ich|dass wir|dass) => remind me to 
    (?:bitte )?(?:kannst du |könntest du )?(?:erinner[en]?|erinnert)(?: du)? (?:mich|uns)(?: bitte)?(?: daran| dran),? => remind me to 
    (?:bitte )?(?:kannst du |könntest du )?(?:erinner[en]?|erinnert)(?: du)? (?:mich|uns)(?: bitte)? an (?:das |den |die |meinen |meine |mein )? => remind me about the 
    (?:bitte )?(?:kannst du |könntest du )?(?:erinner[en]?|erinnert|warn[en]?)(?: du)? (?:mich|uns)(?: bitte)?|(?:kannst|könntest) du mich => remind me
    (?<=erinner(?:e|t)? (?:mich|uns)[^.!?\\n]*\\s)an (?:das|den|die|meinen|meine|mein) => to the
    (?:erstell[en]?|mach|stell|setz)(?: mir)? (?:eine |einen )?(?:erinnerung|wecker)(?: für| an)? => set a reminder to
    (?<=(?:vergiss|erinner|dass)[^.!?\\n]*\\s)(?:muss|müssen|soll)(?=\\s*(?:$|[.!?])) => 
    (?:nein,? )?(?:warte(?: mal)?|moment(?: mal)?|entschuldigung|sorry|stopp|quatsch|ups) => wait
    ich meine|ich meinte|besser gesagt|vielmehr|beziehungsweise|genauer gesagt|korrektur|doch lieber|lieber doch => i mean
    vergiss es|egal|lass (?:es|mal)|doch nicht => never mind
    (?:ist|sind|wurde|wurden|wird|fällt|fallen) (?=[^.!?\\n]*(?:abgesagt|gestrichen|storniert|aus(?=\\s*(?:$|[.!?,])))) => is
    abgesagt|gestrichen|storniert|fällt aus|ausgefallen|(?<=(?:fällt|fallen)[^.!?\\n]*\\s)aus(?=\\s*(?:$|[.!?,])) => cancelled
    (?:(?:ich|wir) (?:gehe|gehen|komme|kommen|kann|können|fahre|fahren)|(?:gehe|gehen|komme|kommen|kann|können|fahre|fahren) (?:ich|wir)) (?=[^.!?\\n]*nicht) => i'm not going 
    (?:gibt es|es gibt|ich habe|habe ich|wir haben|haben wir) (?=(?:\\p{L}+ ){0,2}kein) => there is 
    keine?[nrm]? => no
    (?:muss|brauche|müssen|brauchen) (?:ich |wir )?(?:nicht|nichts)(?: mehr)? => i don't need
    (?<=(?:hab|habe|haben|hat|ist|sind|hatte|hatten|wurde|bin|war)(?!\\p{L})[^.!?\\n]*\\s)(?:gebucht|vereinbart|reserviert|ausgemacht|abgemacht|eingeladen|geplant|versprochen|gesagt|bestätigt|organisiert|gebeten|angesetzt) => i booked
    (?<=(?:hab|habe|haben|hat|ist|sind|hatte|hatten|wurde|bin|war)(?!\\p{L})[^.!?\\n]*\\s)(?!gern|genug|getrennt|geburt|gericht|geschenkt?(?!\\p{L}))(?:${PREFIX}?ge\\p{L}{2,}(?:t|en)|(?:be|ver|er|ent|zer|über|unter)\\p{L}{2,}t|\\p{L}+iert|bekommen|vergessen|verloren|unterschrieben|verstanden|begonnen) => i went
    war|waren|hatte|hatten => was
    (?:ich|wir|er|sie) (?:ging|gingen|kam|kamen|rief|riefen|sagte|kaufte|kauften|traf|trafen|fuhr|fuhren|sah|sahen|machte|machten) => i went
    jeden zweiten tag|alle zwei tage => every other day
    unter der woche|an wochentagen|an werktagen|werktags|jeden werktag|jeden arbeitstag|wochentags => every weekday
    zweimal (?:am|pro) tag|zwei mal am tag|zweimal täglich => twice a day
    dreimal (?:am|pro) tag|dreimal täglich => three times a day
    einmal (?:am|pro) tag => once a day
    (?:einmal|zweimal|dreimal) (?:die|pro|in der) woche => twice a week
    (?:einmal|zweimal|dreimal) (?:im|pro) monat => twice a month
    (?:am |jeden )?(?:ersten|1\\.) (?:des monats|jedes monats|jeden monats|im monat|eines jeden monats)|jeden (?:ersten|1\\.) des monats|immer am (?:ersten|1\\.) => on the 1st of every month
    (?:jedes|an jedem) wochenende|am wochenende immer => every weekend
    jeden morgen|allmorgendlich => every morning
    jeden abend => every evening
    jede nacht => every night
    täglich|jeden tag|tagtäglich => every day
    wöchentlich => every week
    monatlich => every month
    jährlich => every year
    sonntags => every sunday
    montags => every monday
    dienstags => every tuesday
    mittwochs => every wednesday
    donnerstags => every thursday
    freitags => every friday
    samstags|sonnabends => every saturday
    (?:letzte|vorige|vergangene) woche => last week
    (?:letzten|vorigen) monat => last month
    (?:letztes|voriges) jahr => last year
    (?:am )?(?:letzten|vorigen|vergangenen) (?:{WD}) => last week
    vor (?:{N}|ein paar|einigen) (?:tag(?:en)?|wochen?|monat(?:en)?|jahr(?:en)?|stunden?|minuten?) => 2 weeks ago
    vorgestern|gestern(?: abend| morgen| früh| nachmittag)? => yesterday
    in einer viertelstunde|in einer viertel stunde => in 15 minutes
    in einer dreiviertelstunde => in 45 minutes
    in zweieinhalb stunden => in 150 minutes
    zweieinhalb stunden(?: lang)? => for 150 minutes
    heute in einer woche => in 7 days
    heute in vierzehn tagen|heute in zwei wochen => in 14 days
    bald|demnächst|in ein paar tagen => soon
    guten (?:morgen|tag|abend) => hello
    (?:muss|müssen|soll|sollte|sollten) (?:ich|wir)|(?:ich|wir) (?:muss|müssen|soll|sollte|sollten|brauche|brauchen) => i need to
    (?:möchte|will|wollen|möchten) (?:ich|wir)|(?:ich|wir) (?:möchte|will|wollen|möchten|würde gern|würde gerne) => i want to
    (?:ich habe|habe ich|ich hab|hab ich|wir haben|haben wir)(?=[^.,;!?]*\\s(?:abendessen|party|feier)) => a
    (?:ich habe|habe ich|ich hab|hab ich|wir haben|haben wir) (?:einen |eine |ein |den |die |das )(?=\\p{L}) => there is a
    ich habe|habe ich|ich hab|hab ich|wir haben|haben wir => there is
    nein|nee|ne(?=\\s*[,.]) => no
  `)],
  rules: [...lines(`
    übermorgen => day after tomorrow
    morgen (?:früh|vormittag|in der früh) => tomorrow morning
    morgen mittag(?!\\s+(?:um|gegen|ab)\\s) => tomorrow at 12:00
    heute mittag(?!\\s+(?:um|gegen|ab)\\s) => today at 12:00
    morgen (?:nachmittag|mittag) => tomorrow afternoon
    morgen abend|morgen nacht => tomorrow evening
    heute (?:früh|morgen|vormittag) => this morning
    heute (?:nachmittag|mittag) => this afternoon
    heute (?:abend|nacht) => tonight
    (?:am|jeden) morgen|morgens|am vormittag|vormittags|in der früh|frühmorgens|früh am morgen => in the morning
    am nachmittag|nachmittags|am mittag|mittags => in the afternoon
    am abend|abends|gegen abend => in the evening
    in der nacht|nachts|vor dem schlafen(?:gehen)? => at night
    (?<={DONE}\\s*)(?:früh|vormittag) => morning
    (?<={DONE}\\s*)(?:nachmittag|mittag) => afternoon
    (?<={DONE}\\s*)(?:abend|nacht) => evening
    guten morgen => hello
    (?:für |bis |ab )?morgen => tomorrow
    (?:für |bis )?heute(?: noch)? => today
    (?:am|dieses|übers|fürs|nächstes|am kommenden) wochenende => this weekend
    (?:im )?nächste[nr] monat => next month
    (?:am |zum |bis zum )?(?:monatsende|ende des monats|letzten tag des monats)|ende (?:des )?monats? => on the last day of the month
    vielleicht|eventuell => maybe
    will|möchte|muss|kann|soll|wollen|können|sollte|braucht|darf|werden => he wants to
    ist|sind|wird|gibt es|es gibt => is
    also|na ja|okay|so => so
    und dann|und danach|danach|dann|anschließend|später noch|außerdem => and then
    (?:an|ab|auf|aus|ein|mit|vor|zu|nach|bei)(?=\\s*(?:$|[.,;!?])) => qoff
    zu(?=\\s+(?:{VERB})(?!\\p{L}))|um zu => to
    zu abend (?:essen|zu essen)|zu abend => go dine
    (?:abendessen|essen) mit => dinner with
    mittagessen mit => lunch with
    (?:telefonat|anruf|telefontermin|videocall) mit => call with
    flug nach => flight to
    zug nach => train to
    (?:abend)?essen gehen|zu abend essen => go dine
    aufstehen|aufwachen|wecken|wecker => wake up
    hat geöffnet|hat offen|geöffnet|ist offen => is open
    es regnet|regnet|regnen|regen => rain
    schnee|schneit|schneien => snow
    freier tag|feiertag|frei haben => day off
    schulung|elternabend => meeting
  `), dictionary(`
    mit=with und=and oder=or aber|sondern=but auch|noch=also nicht=not wenn|falls=if dass|daß=that weil|denn=because
    der|die|das|den|dem=the ein|eine|einen|einem|einer=a am|an=at auf=on im|in=in zum|zur|zu=to_the nach=to bei|beim=at von|vom=from für=for aus=from
    mein|meine|meinen|meinem|meiner=my unser|unsere|unseren=our bis=until vor=before während=during bitte=please
    treffen|besprechung|sitzung|teammeeting|konferenz|versammlung=meeting termin|untersuchung|kontrolltermin|arzttermin|zahnarzttermin|vorsorge|physiotherapie=appointment vorstellungsgespräch|bewerbungsgespräch|gespräch=interview geburtstag|geburtstagsfeier=birthday feier|fest=party konzert=concert abendessen=dinner mittagessen=lunch frühstück=breakfast flug|flieger=flight zug=train
    hochzeit=wedding beerdigung=funeral hochzeitstag|jubiläum=anniversary training|fitnessstudio|sport|schwimmkurs|schwimmtraining=workout yoga|pilates=yoga prüfung|klausur=exam arzt|ärztin|hausarzt|kinderarzt|frauenarzt|augenarzt|tierarzt|hautarzt=doctor zahnarzt|zahnärztin=dentist friseur|frisör|friseurtermin=haircut kino|film=movie
    theater|vorstellung=concert anruf|telefonat=call einkauf=grocery mama|mutter=mom papa|vater=dad arbeit=work kunde|kunden=client idee=idea milch=milk brot=bread geschenk=gift
  `)],
  verbs: `${VERBS}|kauf|ruf|hol|bring|zahl|bezahl|schick|schreib|buch|bestell|putz|wasch|nimm|gieß|fütter|druck|unterschreib|reservier|pack|geh|fahr|\\p{L}{3,}(?:en|ern|eln)(?=\\s*(?:$|[.,;!?]|(?:und|oder|aber)\\s|{DONE}))`,
  notVerbs: "sieben|morgen|gegen|neben|wegen|zwischen|oben|unten|hinten|drinnen|draußen|innen|außen|eben|zusammen|gestern|extern|intern|modern|besten|meisten|allen|jeden|einen|keinen|meinen|deinen|seinen|ihren|unseren|ihnen|denen|beiden|anderen|nächsten|ersten|letzten|sondern|fern|gern|selten|offen|trocken|eigen|willkommen|verboten|geschlossen|müssen|sollen|wollen|können|möchten|haben|waren|hatten|werden|wurden|laden|kuchen|wagen|garten|leben|besuchen?s|regen|segen|plan|bau|bad|kosten|karten|unterlagen|zeichnungen|planen?s|laufen?d|weisen",
  isThing: (word) => /^\p{Lu}\p{L}*(?:en|ern|eln|un)$/u.test(word) && !/^(?:einkaufen|aufräumen|putzen|tanken|joggen|schwimmen|laufen|anrufen|kaufen|bezahlen|staubsaugen)$/i.test(word),
  filler: "äh+m*|ähm+|öhm*|hm+|mmm+|halt,|naja|sozusagen",
  spelled: { at: "um", minutes: "für $1 Minuten" },
  folders: { shopping: ["einkaufen", "einkauf", "einkäufe", "shopping"], work: ["arbeit", "büro", "job"], ideas: ["ideen", "idee"], todo: ["aufgaben", "zu erledigen", "to-do", "erledigungen"], personal: ["persönlich", "persönliches", "privat", "leben"] },
  polish: (title) => title.replace(new RegExp(`(?<!\\p{L})(${PREFIX}+)zu(${STEM}(?:e?n|ern|eln))$`, "iu"), "$1$2").replace(new RegExp(`\\s+zu\\s+(${STEM}(?:e?n|ern|eln))$`, "iu"), " $1"),
  examples: {
    noFolder: "Kein Ordner",
    plans: [
      { text: "morgen um neun die Bank anrufen am Mittwoch Termin beim Anwalt um 16 Uhr und Druckerpapier kaufen", plans: [
        { quote: "morgen um neun die Bank anrufen", title: "Bank anrufen", kind: "reminder", day: "morgen", time: "um neun" },
        { quote: "am Mittwoch Termin beim Anwalt um 16 Uhr", title: "Termin beim Anwalt", kind: "event", day: "am mittwoch", time: "um 16 uhr" },
        { quote: "Druckerpapier kaufen", title: "Druckerpapier kaufen", kind: "task", day: "none", time: "none" }] },
      { text: "gestern sind wir am Fluss spazieren gegangen und es war wunderschön das Licht war so weich", plans: [] },
      { text: "vielleicht sollte der Laden eine kleine Leseecke mit Tee haben", plans: [] },
    ],
    filed: [["Das Hotel am Meer war günstig, das Frühstück gut, nur das WLAN ging kaum", "Persönlich", "Hotel am Meer", ["Reisen", "Hotel"]], ["Papa hat erzählt, wie er auf der alten Straße Rad fahren gelernt hat", "Persönlich", "Wie Papa Rad fahren lernte", ["Familie", "Erinnerungen"]], ["Morgen die Stromrechnung bezahlen, am Donnerstag um neun Zahnarzt und am Samstag das Paket abholen", "Aufgaben", "Stromrechnung, Zahnarzt und Paket", ["Rechnungen", "Gesundheit"]], ["Tomaten, Käse, Shampoo", "Einkaufen", "Tomaten, Käse, Shampoo", ["Lebensmittel"]], ["Was wäre, wenn der Laden eine kleine Leseecke hätte", "Ideen", "Leseecke im Laden", ["Laden", "Bücher"]], ["Morgen um drei Besprechung mit dem Designer wegen des Logos", "Arbeit", "Besprechung zum Logo", ["Design", "Logo"]], ["Der Code für die Haustür ist 2580", "Persönlich", "Code für die Haustür", ["Codes"]], ["Das Ei sieben Minuten kochen, dann kaltes Wasser", "Kein Ordner", "Wie man ein Ei kocht", ["Rezepte"]]],
    shelves: [["Aufgaben", ["Stromrechnung bezahlen", "Paket zurückschicken"]], ["Arbeit", ["Besprechung zum Logo", "Texte für die Website"]], ["Katze Luna", ["Was Luna frisst", "Neue Transportbox"]], ["Chor", ["Lieder für den Frühling", "Probenraum"]], ["Persönlich", ["Meine erste Schule", "Ein Brief an Oma"]]],
    shelved: [["Impfung\nDie Praxis hat bis sechs geöffnet, ihren Impfpass mitnehmen", "Katze Luna", ["Impfung"]], ["Tomaten, Käse, Shampoo", "Kein Ordner", ["Lebensmittel"]], ["Rechnung vom Übersetzer\nDie zweite Seite der Website ergänzen", "Arbeit", ["Rechnungen"]], ["Zweite Stimme\nLeiser in der letzten Strophe", "Chor", ["Musik"]], ["Wechselkurs\nEuro kaufen, wenn er fällt", "Kein Ordner", ["Geld"]], ["Wie ich schwimmen lernte\nPapa hielt meine Hand", "Persönlich", ["Kindheit"]]],
    fixed: [
      ["zum Glück hat der Regen aufgehört aber aber ehrlich gesagt war uns kalt die Jacken lagen zu Hause\nSocken\nTee", "Zum Glück hat der Regen aufgehört, aber, ehrlich gesagt, war uns kalt. Die Jacken lagen zu Hause.\nSocken\nTee"],
      ["das Hotel ist am Bahnhof kein Balkon aber das Zimmer ist ruhig das Fenster geht auf einen Park und die Fahrräder sind wie es scheint kostenlos", "Das Hotel ist am Bahnhof, kein Balkon, aber das Zimmer ist ruhig. Das Fenster geht auf einen Park, und die Fahrräder sind, wie es scheint, kostenlos."],
    ],
  },
};

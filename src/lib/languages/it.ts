import { counted, dictionary, lines, romanceClock, type Words } from "./words";

const TENS: [string, number][] = [["venti", 20], ["trenta", 30], ["quaranta", 40], ["cinquanta", 50]];
const ONES = "uno due tre quattro cinque sei sette otto nove".split(" ");
/** "Ventuno", "ventotto": the ten loses its last letter before a vowel. */
const COMPOUND = Object.fromEntries(TENS.flatMap(([ten, value]) => ONES.map((one, index): [string, number] => [(/^[uo]/.test(one) ? ten.slice(0, -1) : ten) + one, value + index + 1])));

export const it: Words = {
  common: "ha hanno era erano aveva avevano ne come già molto troppo durante detto loro suo sua tutto nuovo nuova " +
    "la le un e i si il gli lo una uno di della dello degli delle dei del dell' dal dalla dall' dalle dagli nel nella nell' nello sul sulla sull' al alla all' alle agli allo un' l' che è sono ho hai abbiamo devo dobbiamo devi non per con più anche poi dopo ma mi ci si domani " +
    "dopodomani oggi ieri stasera stamattina stanotte domattina ogni tutti tutte lunedì martedì mercoledì giovedì venerdì sabato domenica lunedi martedi mercoledi giovedi venerdi gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre " +
    "mattina pomeriggio sera notte ore ora mezza mezzo minuti giorni settimana settimane mese mesi anno tra fra prima ricordami ricordarmi mio mia miei mie questo questa prossimo prossima entro fino comprare chiamare portare andare prendere pagare fare compra chiama porta prendi riunione appuntamento cena pranzo compleanno colloquio dentista mamma papà casa lavoro spesa c'è due tre quattro cinque sei sette otto nove dieci undici dodici mezzogiorno mezzanotte anzi scusa aspetta perché quando se spazzatura bolletta",
  numbers: { ...counted("zero uno/una/un/un' due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove"), ...Object.fromEntries(TENS), ...COMPOUND },
  ordinals: { primo: 1, "1º": 1, "1°": 1 },
  weekdays: ["domenic(?:a|he)", "luned[ìi]", "marted[ìi]", "mercoled[ìi]", "gioved[ìi]", "venerd[ìi]", "sabat[oi]"],
  months: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
  ...romanceClock({ oclock: "in punto|ore", and: "e", minus: "meno", half: "mezza|mezzo", quarter: "un quarto|quarto", threeQuarters: "tre quarti", noon: "mezzogiorno", midnight: "mezzanotte" }),
  clockAlone: "\\d{1,2}:\\d{2}|mezzogiorno(?: e (?:mezza|mezzo|un quarto))?|mezzanotte(?: e (?:mezza|mezzo|un quarto))?",
  parts: [["di mattina|del mattino|della mattina|di mattino|mattina", "morning"], ["del pomeriggio|di pomeriggio", "afternoon"], ["di sera|della sera", "evening"], ["di notte|della notte", "night"]],
  partOf: [["(?:la )?sera del", "evening"], ["(?:la )?mattina del|(?:il )?mattino del", "morning"], ["(?:il )?pomeriggio del", "afternoon"]],
  after: "dopo le|dopo l'(?=una)",
  at: "alle ore|alle|all'|dalle ore|dalle|dall'(?=una)|ore|verso le|verso l'(?=una)|verso(?= mezz)|intorno alle|attorno alle|a(?= mezz(?:ogiorno|anotte))|per le(?=\\s*\\d{1,2}:\\d{2})|per le(?=\\s+{CLOCK}\\s*(?:$|[,.;!?]|{DONE}))",
  by: "entro le|entro l'(?=una)|entro|prima delle|prima di(?= (?:mezz|{WD}))|prima del", until: "fino alle|fino all'(?=una)|fino a|fino al|sino alle", from: "dalle|dall'(?=una)|da|dal|dalla", to: "alle|all'(?=una)|a|al|alla|fino alle|fino al|fino a", and: "e|ed",
  on: "il giorno|giorno|il|la|di|del|della|per il|per|nel|lo", of: "di|del", theDay: "il giorno|giorno|il|per il",
  counted: "persone|bambine|ragazze|amiche|signore|colleghe|sorelle|nonne|zie|cugine|maestre|clienti",
  every: "ogni|tutti i|tutte le|tutti|ciascun", next: "prossim[oa]|che viene", thisOne: "quest[oa]", nextWeek: "(?:(?:del)?la )?(?:prossima settimana|settimana prossima)|(?:del)?la settimana che viene",
  in: "tra|fra", for: "per|della durata di|dura", before: "prima", lasting: "di durata",
  units: { minute: "minut[oi]|min", hour: "or[ae]", day: "giorn[oi]", week: "settiman[ae]", month: "mes[ei]", year: "ann[oi]" },
  habit: "il|la(?= domenica)",
  half: "mezza|mezzo", halfHour: "mezz'? ?ora|mezza ora", hourAndHalf: "un'ora e mezz[ao]|un ora e mezz[ao]|un'oretta e mezza",
  first: lines(`
    (?:piover[àa]|piove|pioggia)(?: tutto il giorno| tutta la giornata)? => rain
    (?:nevicher[àa]|nevica|neve)(?: tutto il giorno)? => snow
    (?:c'è |ci sar[àa] )(?:il )?sole => sunny
    (?:fa|far[àa]) (?:molto )?(?:freddo|caldo) => cold
    (?:tra|fra) tre quarti d'ora => in 45 minutes
    per tre quarti d'ora => for 45 minutes
    mi sono ricordat[oa] (?:che|di)|mi [èe] venuto in mente (?:che|di) => i remembered that
    (?:un )?quarto d'ora prima => 15 minutes before
    (?:è stat[oa]|sono stat[ei]|ho|abbiamo|hanno|ha|è) (?:spostat[oaei]|rimandat[oaei]) => moved
    (?<=ricord(?:ami|armi)[^.!?\\n]*\\s)di non (?:dimenticare|scordare)(?: di)? => to
    (?:non|e non) dimenticare di|non dimenticarti di|non dimenticare|non scordare di|non scordarti di => don't forget to
    (?:mi )?(?:puoi |potresti )?ricord(?:a|ami|armi) (?:che devo|che dobbiamo|di) => remind me to
    (?:mi )?(?:puoi |potresti )?ricord(?:ami|armi) che => remind me that
    ricordamelo|avvisami|avvertimi|ricordami|ricordarmi|fammi un promemoria => remind me
    (?:crea|metti|aggiungi|imposta|fai)(?:mi)? (?:un )?promemoria(?: per| di)? => set a reminder to
    (?:no,? )?aspetta(?: un attimo)?|scusa(?:mi)?|scusate|un attimo => wait
    anzi(?: no)?|volevo dire|intendevo|meglio dire|o meglio|mi correggo => i mean
    cioè => actually
    lascia (?:perdere|stare)|come non detto => never mind
    (?:è stat[oa]|sono stat[ei]|è|sono|hanno|ha) (?:annullat[oaei]|cancellat[oaei]|disdett[oaei])|salta|è saltat[oa] => is cancelled
    annullat[oaei]|disdett[oaei] => cancelled
    non (?:vado|andrò|andiamo|vengo|verrò|veniamo|posso venire|posso andare|ci vado|ci sarò|ci sono)(?: più)? => i'm not going
    non c'è(?: più)?|non ci sarà|non si fa(?: più)? => is not happening
    non ho(?: più)? => i don't have
    non (?:devo|serve|bisogna|dobbiamo)(?: più)? => i don't need to
    (?:ho|abbiamo|ha|hanno|avevo|avevamo) (?:già )?(?:prenotato|fissato|organizzato|confermato|invitato|programmato|concordato|promesso|comprato i biglietti|preso i biglietti) => i booked
    mi (?:ha|hanno|aveva) (?:detto|chiesto|promesso|confermato)|(?:ha|hanno) (?:detto|chiesto|promesso) => he said
    (?:non )?(?:sono|siamo|è|erano|eravamo|ero) (?:già |appena |poi )?(?:andat|stat|tornat|uscit|arrivat|venut|partit|rimast|cadut|mort|nat|passat|salit|sces|entrat)[oaie] => i went
    (?:non )?(?:mi|ci|si) (?:sono|siamo|è) (?:già |appena )?\\p{L}+[aiu]t[oaie] => i went
    (?:non )?(?:l'ho|l'abbiamo|ho|hai|abbiamo|ha|hanno|avevo|avevamo) (?:già |appena |poi |anche |tutti |tutto )?(?:\\p{L}+(?:at|ut|it)|vist|fatt|dett|pres|mess|scritt|lett|pers|chius|apert|rott|cors|spes|vint|mors|res|pers|mangiat|decis|rispost|scelt|trascors)[oaie] => i went
    c'era(?:no)?|era(?:no)?|ero|eravamo|aveva(?:mo|no)?|avevo|faceva => was
    un giorno sì e (?:un giorno |uno )?no|a giorni alterni|ogni due giorni => every other day
    (?:dal lunedì al venerdì)? ?(?:ogni giorno feriale|nei giorni feriali|tutti i giorni feriali|nei giorni lavorativi|ogni giorno lavorativo|nei feriali|in settimana) => every weekday
    due volte al giorno => twice a day
    tre volte al giorno => three times a day
    una volta al giorno => once a day
    (?:una volta|due volte|tre volte) (?:a|alla) settimana => twice a week
    (?:una volta|due volte|tre volte) al mese => twice a month
    (?:il primo|il 1|il primo giorno) (?:di ogni mese|del mese)|ogni primo del mese|ogni primo giorno del mese => on the 1st of every month
    tutti i fine settimana|ogni fine settimana|ogni weekend => every weekend
    ogni mattina|tutte le mattine => every morning
    ogni sera|tutte le sere => every evening
    ogni notte|tutte le notti => every night
    ogni (?:tanto|volta) => sometimes
    la settimana scorsa|la scorsa settimana => last week
    (?:il )?mese scorso|lo scorso mese => last month
    l'anno scorso => last year
    (?:{WD}) scors[oa]|(?:lo |la )?scors[oa] (?:{WD}) => last week
    {N} (?:giorni|settimane|mesi|anni) fa|(?:un|una) (?:giorno|settimana|mese|anno) fa => 2 weeks ago
    (?:l'altro ieri|ieri)(?: mattina| sera| pomeriggio| notte)? => yesterday
    (?:tra|fra) (?:una )?mezz'?ora|(?:tra|fra) mezza ora => in 30 minutes
    tra poco|fra poco => soon
    (?:tra|fra) qualche (?:giorno|ora|settimana) => soon
    (?:ho|abbiamo) (?:la |una )(?=(?:cena|festa)(?!\\p{L})) => a
    ho (?:il |la |lo |l')(?=\\p{L}) => there is a
    ho (?:un |una |uno |un')(?=\\p{L}) => there is a
    abbiamo (?:il |la |lo |l'|un |una |uno |un')(?=\\p{L}) => there is a
    ho|abbiamo => there is
  `),
  rules: [...lines(`
    domani mattina|domattina => tomorrow morning
    domani pomeriggio => tomorrow afternoon
    domani sera|domani notte => tomorrow evening
    dopodomani|dopo domani => day after tomorrow
    (?:per |entro |di |da )?domani => tomorrow
    stamattina|stamani|questa mattina => this morning
    oggi pomeriggio|questo pomeriggio|nel pomeriggio di oggi => this afternoon
    stasera|questa sera|oggi sera|per stasera => tonight
    stanotte|questa notte => today at night
    (?:per |entro |di )?oggi|in giornata => today
    (?<={DONE}\\s*)mattina => morning
    (?<={DONE}\\s*)pomeriggio => afternoon
    (?<={DONE}\\s*)(?:sera|notte) => evening
    in mattinata|di mattina|la mattina|al mattino|di prima mattina|nella mattinata => in the morning
    nel pomeriggio|di pomeriggio|il pomeriggio|al pomeriggio => in the afternoon
    in serata|di sera|la sera|alla sera => in the evening
    di notte|la notte|prima di dormire|prima di andare a letto => at night
    (?:nel|questo|il|per il|nel prossimo)? ?(?:fine settimana|weekend|week end) => this weekend
    (?:il )?mese prossimo|(?:il )?prossimo mese => next month
    (?:a|alla) fine (?:del )?mese|(?:l'ultimo|ultimo) giorno del mese => on the last day of the month
    a pranzo => for lunch
    (?:devo|dobbiamo|dovrei|dovremmo|bisogna|bisognerebbe|occorre|mi serve|è ora di|c'è da) => i need to
    (?:voglio|vorrei|vogliamo) => i want to
    (?:vuole|vorrebbe|vogliono|può|possono|deve|devono|dovrebbe) => he wants to
    forse|magari|può darsi => maybe
    sarò|saremo|ci sarà|sarà|ci saranno|c'è|ci sono => there is
    tra le altre cose|comunque|allora|quindi => so
    e poi|poi|dopodiché|dopo di che => and then
    (?:di|a|da|ad|per)(?=\\s+(?!{NOTVERB}(?!\\p{L}))(?:{VERB})(?!\\p{L})) => to
    d'(?=\\p{L}) => of
    l' => the
    un' => a
    (?:all'|dall'|nell'|sull') => at the
    dell' => of the
    (?:andare a|uscire a|vado a|andiamo a) cena => go dine
    a cena (?:con|da) => dinner with
    cena (?:con|da) => dinner with
    pranzo con => lunch with
    chiamata con|telefonata con => call with
    volo (?:per|da|di) => flight to
    treno (?:per|da|delle) => train to
    cenare|ceniamo|ceno => go dine
    svegliarsi|svegliarmi|svegliami|alzarsi|alzarmi|sveglia => wake up
    è apert[oa]|sono aperti|apert[oa] => is open
    pioverà|piove|pioggia => rain
    nevicherà|nevica|neve => snow
    farà (?:freddo|caldo) => cold
    giorno (?:libero|di ferie|festivo) => day off
    ricordati di|ricordarsi di => remember to
    visita medica|visita dal medico|visita oculistica|visita => appointment
    lezione di (?:yoga|pilates|nuoto) => yoga
    taglio (?:di |dei )?capelli => haircut
  `), dictionary(`
    con|col=with e|ed=and o|oppure=or ma|però=but anche=also non=not no=no se=if che=that quando=when perché=because poiché=because
    il|la|lo|i|gli|le=the un|una|uno=a al|alla|allo|ai|agli|alle=to_the a|ad=to dal|dalla|dallo|dai|dagli=to_the da=from in|nel|nella|nello|nei|nelle=in sul|sulla|sullo|su=on
    di|del|della|dello|dei|degli|delle=of per=for mio|mia|miei|mie=my nostro|nostra=our verso|vicino=near dopo=after prima=before durante=during ogni=every vado|andiamo=i_go
    riunione|riunioni=meeting appuntamento=appointment colloquio=interview compleanno=birthday festa=party concerto=concert cena=dinner pranzo=lunch colazione=breakfast volo|aereo=flight treno=train
    matrimonio=wedding funerale=funeral anniversario=anniversary allenamento|palestra=workout esame=exam medico|dottore|dottoressa|pediatra=doctor dentista=dentist parrucchiere|parrucchiera=haircut cinema|film=movie incontro=meeting
    teatro|spettacolo=concert chiamata|telefonata=call spesa=grocery mamma|madre=mom papà|padre=dad lavoro=work cliente=client idea=idea latte=milk pane=bread regalo=gift
  `)],
  verbs: "\\p{L}{2,}(?:are|ere|ire|urre|orre)|\\p{L}{2,}(?:ar|er|ir)(?:e|lo|la|li|le|mi|ti|ci|si|vi|gli|ne|glielo|gliela|melo|sela)|compra|chiama|prendi|porta|paga|manda|invia|scrivi|prenota|telefona|vai|fai|controlla|ritira|stampa|pulisci|annaffia|butta|leggi|cerca|cucina|firma|spedisci|restituisci|ordina|rispondi|lava|passa a",
  notVerbs: "mare|altare|cellulare|familiare|militare|popolare|regolare|solare|scolare|dollar[ei]|\\p{L}+iere|genere|cenere|potere|dovere|piacere|sapere|essere|avere|barbiere|oculare|particolare|singolare|lunare|benessere|malessere|martire|affare|bipolare|elementare|titolare|barlo|carlo|parla|perla|perle|merlo|orle|circolare|alimentare|polare",
  filler: "ehm+|eh+|uhm+|mmm+|allora,|diciamo|tipo,|insomma",
  spelled: { at: "alle", minutes: "per $1 minuti" },
  folders: { shopping: ["spesa", "acquisti", "shopping"], work: ["lavoro", "ufficio"], ideas: ["idee", "idea"], todo: ["da fare", "attività", "compiti", "cose da fare"], personal: ["personale", "vita", "privato"] },
  examples: {
    noFolder: "Nessuna cartella",
    plans: [
      { text: "domani alle nove chiamare la banca mercoledì appuntamento con l'avvocato alle 16 e comprare la carta per la stampante", plans: [
        { quote: "domani alle nove chiamare la banca", title: "Chiamare la banca", kind: "reminder", day: "domani", time: "alle nove" },
        { quote: "mercoledì appuntamento con l'avvocato alle 16", title: "Appuntamento con l'avvocato", kind: "event", day: "mercoledì", time: "alle 16" },
        { quote: "comprare la carta per la stampante", title: "Comprare la carta per la stampante", kind: "task", day: "none", time: "none" }] },
      { text: "ieri abbiamo camminato lungo il fiume ed era bellissimo con quella luce morbida", plans: [] },
      { text: "forse nel negozio ci vorrebbe un angolo per leggere con il tè", plans: [] },
    ],
    filed: [["L'albergo sul mare costava poco, buona la colazione, ma il wifi andava a malapena", "Personale", "L'albergo sul mare", ["viaggi", "albergo"]], ["Papà ha raccontato come ha imparato ad andare in bici sulla strada vecchia", "Personale", "Come papà imparò ad andare in bici", ["famiglia", "ricordi"]], ["Domani pagare la bolletta della luce, giovedì alle nove il dentista e sabato ritirare il pacco", "Da fare", "Bolletta della luce, dentista e pacco", ["bollette", "salute"]], ["Pomodori, formaggio, shampoo", "Spesa", "Pomodori, formaggio, shampoo", ["alimentari"]], ["E se nel negozio ci fosse un angolo per leggere", "Idee", "Angolo lettura nel negozio", ["negozio", "libri"]], ["Domani alle tre riunione con il grafico per il logo", "Lavoro", "Riunione per il logo", ["grafica", "logo"]], ["Il codice del portone è 2580", "Personale", "Codice del portone", ["codici"]], ["Cuocere l'uovo sette minuti, poi acqua fredda", "Nessuna cartella", "Come cuocere un uovo", ["ricette"]]],
    shelves: [["Da fare", ["Pagare la bolletta della luce", "Restituire il pacco"]], ["Lavoro", ["Riunione per il logo", "Testi per il sito"]], ["La gatta Luna", ["Che cosa mangia Luna", "Trasportino nuovo"]], ["Coro", ["Canti per la primavera", "Sala prove"]], ["Personale", ["La mia prima scuola", "Lettera alla nonna"]]],
    shelved: [["Vaccino\nLa clinica è aperta fino alle sei, portare il suo libretto", "La gatta Luna", ["vaccino"]], ["Pomodori, formaggio, shampoo", "Nessuna cartella", ["alimentari"]], ["Fattura del traduttore\nAggiungere la seconda pagina del sito", "Lavoro", ["fatture"]], ["Seconda voce\nPiù piano nell'ultima strofa", "Coro", ["musica"]], ["Cambio\nComprare euro quando scende", "Nessuna cartella", ["soldi"]], ["Come ho imparato a nuotare\nPapà mi teneva la mano", "Personale", ["infanzia"]]],
    fixed: [
      ["per fortuna la pioggia è finita ma ma a dire il vero abbiamo preso freddo le giacche sono rimaste a casa\ncalzini\ntè", "Per fortuna la pioggia è finita, ma, a dire il vero, abbiamo preso freddo. Le giacche sono rimaste a casa.\nCalzini\nTè"],
      ["l'albergo è vicino alla stazione niente balcone ma la camera è tranquilla la finestra dà su un parco e le bici a quanto pare sono gratis", "L'albergo è vicino alla stazione, niente balcone, ma la camera è tranquilla. La finestra dà su un parco e le bici, a quanto pare, sono gratis."],
    ],
  },
};

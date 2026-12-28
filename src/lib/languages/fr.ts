import { counted, dictionary, lines, romanceClock, type Words } from "./words";

const ONES = "un deux trois quatre cinq six sept huit neuf".split(" ");
/** "Vingt et un", "trente-deux". */
const COMPOUND = Object.fromEntries(([["vingt", 20], ["trente", 30], ["quarante", 40], ["cinquante", 50]] as const).flatMap(([ten, value]) => [[ten, value], [`${ten} et une`, value + 1], ...ONES.map((one, index): [string, number] => [`${ten}${index === 0 ? " et " : "-"}${one}`, value + index + 1])]));
/** An hour is always said with its word here: "à deux" is "the two of us". */
const HOUR = "(?=\\s*(?:\\d{1,2}\\s*(?:h(?!\\p{L})|h\\d|:\\d|heures?)|{H}\\s+heures?|midi|minuit))";

export const fr: Words = {
  common: "eu ont nouveau nouvelle étaient avait avaient elle ils on y leur son sa ses sur très trop pendant comme déjà dit " +
    "un le les une des du au aux avec pour dans chez et est sont je tu il nous vous j' l' d' qu' c' n' s' que qui ne pas moi mes ma mon ce cet cette demain aujourd'hui hier après-demain après avant puis ensuite soir matin après-midi midi minuit chaque tous toutes lundi mardi mercredi jeudi vendredi samedi dimanche lundis mardis samedis dimanches " +
    "janvier février mars avril mai juin juillet août septembre octobre novembre décembre fevrier aout decembre heure heures h demie quart minutes jours jour semaine semaines mois ans rappelle rappelle-moi rappeler prochain prochaine jusqu' jusqu'à acheter appeler aller faire prendre payer chercher envoyer achète appelle " +
    "réunion rendez-vous rdv dîner déjeuner anniversaire entretien dentiste médecin maman papa maison travail courses deux trois quatre cinq six sept huit neuf dix onze douze non pardon attends plutôt mais où parce quand à de la dois faut poubelle poubelles était",
  numbers: { ...counted("zéro un/une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf"), ...COMPOUND },
  ordinals: { premier: 1, "1er": 1 },
  weekdays: ["dimanches?", "lundis?", "mardis?", "mercredis?", "jeudis?", "vendredis?", "samedis?"],
  months: ["janvier", "f[ée]vrier", "mars", "avril", "mai", "juin", "juillet", "ao[ûu]t", "septembre", "octobre", "novembre", "d[ée]cembre"],
  ...romanceClock({ oclock: "heures?|h|pile", and: "et", minus: "moins", half: "demie?", quarter: "(?:le |un )?quart", threeQuarters: "trois quarts", noon: "(?<!-)midi", midnight: "minuit" }),
  clockAlone: "(?<!(?:de|d'|environ|fait|dure) )(?:\\d{1,2}\\s*h(?:\\s*\\d{2})?|\\d{1,2}:\\d{2}|(?<!-)midi(?: et (?:demie?|quart))?|minuit(?: et (?:demie?|quart))?)",
  parts: [["du matin|du mat", "morning"], ["de l'apr[èe]s-midi|de l'apr[èe]s midi|de l'aprem", "afternoon"], ["du soir", "evening"], ["de la nuit", "night"]],
  partOf: [["(?:le |au )?soir du", "evening"], ["(?:le |au )?matin du", "morning"], ["(?:l'|dans l')?apr[èe]s-midi du", "afternoon"]],
  after: "apr[èe]s(?=\\s+(?:(?:{H})\\s*h(?:eures?)?(?!\\p{L})|midi|minuit))|à partir de(?=\\s+(?:{H})\\s*h)",
  at: `(?:à|vers|dès|à partir de|aux alentours de|pour|sur les|ce)${HOUR}|de(?=\\s*\\d{1,2}:\\d{2})|après(?=\\s*\\d{1,2}(?:\\s*h\\s*|:)\\d{2})`,
  by: "avant le|avant|d'ici le|d'ici|au plus tard le|au plus tard|pour le|pour(?= {WD})", until: "jusqu'à|jusqu'au|jusqu'en", from: "de|du|dès|à partir du|à partir de|depuis", to: "à|au|jusqu'à|jusqu'au", and: "et",
  on: "le|du|de|pour le|au|ce", of: "de", theDay: "le",
  counted: "personnes|enfants",
  every: "chaque|tous les|toutes les|les(?=\\s+{WD})", next: "prochaine?|qui vient", thisOne: "ce", nextWeek: "(?:de )?la semaine prochaine",
  in: "dans|d'ici", for: "pendant|pour|durant|qui dure|dure|d'une dur[ée]e de", before: "avant|à l'avance|plus t[ôo]t|en avance", lasting: "de dur[ée]e",
  units: { minute: "minutes?|mn|min", hour: "heures?|h", day: "jours?", week: "semaines?", month: "mois", year: "ans?|ann[ée]es?" },
  half: "demie?", halfHour: "(?:une )?demie?[ -]heure", hourAndHalf: "(?:une|1) ?(?:heure|h) et demie?",
  habit: "le",
  first: lines(`
    (?:il )?(?:va pleuvoir|pleuvra|pleut)(?: toute la journ[ée]e)? => rain
    (?:il )?(?:va neiger|neigera|neige)(?: toute la journ[ée]e)? => snow
    il (?:fait|fera|va faire) (?:tr[èe]s )?(?:froid|chaud|beau) => cold
    dans trois quarts d'heure => in 45 minutes
    pendant trois quarts d'heure => for 45 minutes
    je me suis (?:rappel[ée]e?|souvenue?) (?:que |de |qu')|(?:[çc]a|il) m'est revenu que => i remembered that 
    (?:un )?quart d'heure avant => 15 minutes before
    (?:a [ée]t[ée]|est|j'ai|on a|ils ont|a) (?:déplac[ée]e?|décal[ée]e?|report[ée]e?) => moved
    (?<=rappelle-moi[^.!?\\n]*\\s)de ne pas oublier(?: de| d')? => to
    demain apr[èe]s[- ]midi|demain aprem => tomorrow afternoon
    cet(?:te)? apr[èe]s[- ]midi|cet(?:te)? aprem => this afternoon
    n'oublie(?:z)? pas (?:de |d'|que )?|ne pas oublier (?:de |d')?|pense(?:r|z)? (?:à |a )|il faut (?:que je |pas que j')?(?:pense|n'oublie pas|oublie) (?:à |de |d') => don't forget to 
    (?:tu peux |peux-tu |pourrais-tu )?(?:me rappeler|rappelle[sz]?[- ]moi|rappelez[- ]moi|rappelle[- ]nous|fais[- ]moi penser) (?:que je dois |qu'il faut (?:que je |que j')?|de |d'|à ) => remind me to 
    (?:tu peux |peux-tu |pourrais-tu )?(?:me rappeler|rappelle[sz]?[- ]moi|rappelez[- ]moi|rappelle[- ]nous|pr[ée]viens[- ]moi|avertis[- ]moi|fais[- ]moi penser|rappelle[- ]le[- ]moi) => remind me
    (?:cr[ée]e|mets|ajoute|fais)(?:[- ]moi)? (?:un |une )?(?:rappel|alarme)(?: pour| de)? => set a reminder to
    (?:euh |ah |oh )?(?:non,? )?(?:attends|attendez|pardon|d[ée]sol[ée]e?|oups|excuse[- ]moi) => wait
    je veux dire|je voulais dire|enfin|plut[ôo]t|ou plut[ôo]t|non plut[ôo]t|je corrige => i mean
    en fait => actually
    laisse tomber|oublie [çc]a|annule [çc]a => never mind
    (?:est|sont|a [ée]t[ée]|ont [ée]t[ée]|c'est) (?:annul[ée]e?s?|report[ée]e?s? sine die) => is cancelled
    annul[ée]e?s? => cancelled
    (?:je n'irai|je ne vais|je n'y vais|on ne va|on n'ira|nous n'irons|je ne viens|je ne viendrai|je ne peux|je n'y serai|on n'y va)(?: pas| plus)(?: y aller| aller| venir)? => i'm not going
    (?:il )?(?:n'y a|y a|n'y aura) (?:pas|plus) (?:de |d')?|n'a pas lieu|n'aura pas lieu => there is no 
    (?:je n'ai|on n'a|nous n'avons|pas besoin)(?: pas| plus)? (?:besoin )?(?:de |d')? => i don't need 
    (?:j'ai|on a|nous avons|il a|elle a|ils ont) (?:déjà )?(?:réservé|fixé|organisé|confirmé|invité|prévu|promis|convenu|demandé|dit|pris rendez-vous) => i booked
    (?:m'a|m'ont|nous a|lui a) (?:déjà )?\\p{L}+ => he said
    (?:je suis|on est|nous sommes|il est|elle est|ils sont|elles sont|est|sommes|sont) (?:déjà |bien )?(?:all|arriv|rest|tomb|rentr|entr|mont|pass|retourn|n)[ée]e?s?(?!\\p{L}) => i went
    (?:je suis|on est|nous sommes|il est|elle est|ils sont|elles sont) (?:déjà )?(?:venue?s?|parti?e?s?|sortie?s?|morte?s?|descendue?s?|revenue?s?) => i went
    (?:je me suis|on s'est|nous nous sommes|il s'est|elle s'est|ils se sont) \\p{L}+ => i went
    (?:j'ai|on a|nous avons|il a|elle a|ils ont|elles ont|tu as|vous avez|j'avais|on avait|nous avions) (?:déjà |bien |tout |beaucoup |enfin |aussi )?(?:(?!cin[ée] |karat[ée] |caf[ée] |th[ée] )\\p{L}{2,}ée?s?|vu|lu|eu|pris|mis|fait|dit|écrit|reçu|bu|dû|pu|voulu|perdu|vendu|rendu|fini|choisi|dormi|ouvert|couru|appris|compris|attendu|entendu|répondu|servi|été)(?!\\p{L}) => i went
    c'[ée]tait|il y avait|[ée]tait|[ée]taient|[ée]tions|avait|avions => was
    un jour sur deux|tous les deux jours => every other day
    en semaine|les jours de semaine|chaque jour de semaine|tous les jours ouvr[ée]s|les jours ouvrables|tous les jours de la semaine => every weekday
    deux fois par jour => twice a day
    trois fois par jour => three times a day
    une fois par jour => once a day
    (?:une|deux|trois) fois par semaine => twice a week
    (?:une|deux|trois) fois par mois => twice a month
    (?:le premier|le 1er|le premier jour) (?:de chaque mois|du mois)|tous les premiers du mois => on the 1st of every month
    (?:tous )?les week-?ends|chaque week-?end => every weekend
    tous les matins|chaque matin|le matin tous les jours => every morning
    tous les soirs|chaque soir => every evening
    toutes les nuits|chaque nuit => every night
    la semaine derni[èe]re|la semaine pass[ée]e => last week
    le mois dernier => last month
    l'ann[ée]e derni[èe]re|l'an dernier => last year
    (?:{WD}) dernier => last week
    il y a (?:{N}|quelques) (?:jours?|semaines?|mois|ans?|heures?|minutes?) => 2 weeks ago
    avant-hier|hier(?: matin| soir| apr[èe]s-midi)? => yesterday
    dans un quart d'heure => in 15 minutes
    dans pas longtemps|bient[ôo]t|dans quelques jours => soon
    ({WD}) en quinze => soon
    en huit => after next
    (?:j'ai|on a|nous avons) (?:un |une |le |la )(?=(?:d[îi]ner|soir[ée]e|f[êe]te)(?!\\p{L})) => a
    j'ai (?:un |une |le |la |l') => there is a
    (?:on a|nous avons) (?:un |une |le |la |l') => there is a
    (?:il )?faut (?:que je |que j'|que tu |qu'on )|(?:il )?faut|je dois|on doit|nous devons|je devrais|j'ai besoin (?:de |d')|il faudrait(?: que je| que j')? => i need to 
    je veux|je voudrais|j'aimerais|on veut => i want to
    j'ai|on a|nous avons => there is
  `),
  rules: [...lines(`
    apr[èe]s-demain|apr[èe]s demain => day after tomorrow
    demain matin => tomorrow morning
    demain soir => tomorrow evening
    (?:pour |d'ici |avant )?demain => tomorrow
    ce matin => this morning
    cet(?:te)? apr[èe]s-midi|cet(?:te)? aprem => this afternoon
    ce soir => tonight
    cette nuit => today at night
    (?:pour )?aujourd'hui => today
    (?<={DONE}\\s*)matin|dans la matin[ée]e|le matin|au matin|de bon matin => in the morning
    (?<={DONE}\\s*)apr[èe]s-midi|l'apr[èe]s-midi|dans l'apr[èe]s-midi|en d[ée]but d'apr[èe]s-midi => in the afternoon
    (?<={DONE}\\s*)soir|le soir|en soir[ée]e|dans la soir[ée]e|au soir => in the evening
    la nuit|avant de dormir|avant de me coucher => at night
    (?:ce|le|pour le) week-?end|week-?end => this weekend
    (?:le )?mois prochain => next month
    (?:à|pour) la fin du mois|fin du mois|en fin de mois|le dernier jour du mois => on the last day of the month
    peut-[êe]tre => maybe
    veut|veulent|voudrait|peut|peuvent|doit|doivent|va|vont => he wants to
    il y a|il y aura|ce sera|sera|c'est|est|sont|aura => there is
    bon|alors|donc|voil[àa]|du coup => so
    et puis|et ensuite|et apr[èe]s|puis|ensuite => and then
    (?:de|à)(?=\\s+(?!{NOTVERB}(?!\\p{L}))(?:{VERB})(?!\\p{L}))|d'(?=(?:{VERB})(?!\\p{L})) => to
    d' => of
    l' => the
    qu' => that
    (?:aller|sortir|va|allons) d[îi]ner => go dine
    d[îi]ner avec => dinner with
    d[ée]jeuner avec => lunch with
    (?:appel|visio|coup de fil) avec => call with
    vol (?:pour|vers|de) => flight to
    train (?:pour|vers|de) => train to
    d[îi]ner(?= (?:chez|au restaurant|dehors)) => go dine
    me r[ée]veiller|se r[ée]veiller|r[ée]veille[- ]moi|me lever|r[ée]veil => wake up
    est ouverte?|sont ouverte?s|ouvre|ouverte? => is open
    il va pleuvoir|il pleut|pleuvra|pluie => rain
    il va neiger|neige => snow
    il fera (?:froid|chaud) => cold
    jour de cong[ée]|jour f[ée]ri[ée]|cong[ée] => day off
    cours de (?:yoga|pilates|natation) => yoga
    coupe de cheveux => haircut
  `), dictionary(`
    avec=with et=and ou=or mais=but aussi=also pas=not non=no si=if que|qui=that quand=when car=because
    le|la|les=the un|une|des=a au|aux=to_the à=to en|dans=in pour=for de=of du=of_the chez=at depuis=from sur=on
    mon|ma|mes=my notre|nos=our avant=before pendant=during chaque=every
    réunion|reunion|réunions=meeting rendez-vous|rdv|consultation=appointment entretien=interview anniversaire=birthday fête|soirée=party concert=concert dîner|diner=dinner déjeuner|dejeuner=lunch petit-déjeuner=breakfast vol|avion=flight train=train
    mariage=wedding enterrement|obsèques=funeral entraînement|gym|sport|muscu=workout examen|partiel=exam médecin|docteur|pédiatre|toubib=doctor dentiste=dentist coiffeur|coiffeuse=haircut cinéma|ciné|film=movie
    théâtre|spectacle=concert appel=call courses=grocery maman|mère=mom papa|père=dad travail=work client=client idée=idea lait=milk pain=bread cadeau=gift
  `)],
  verbs: "(?:(?:me |se |m'|s')?(?:\\p{L}{2,}(?:er|ir|oir)|aller|faire|refaire|prendre|reprendre|apprendre|rendre|mettre|remettre|r[ée]pondre|vendre|attendre|[ée]crire|lire|relire|boire|descendre|inscrire|conduire|construire|suivre|perdre|[ée]teindre|peindre|repeindre|traduire|dire|cuire|joindre|rejoindre|coudre|promettre|transmettre|souscrire))|ach[èe]te|appelle|prends|paie|paye|envoie|[ée]cris|r[ée]serve|imprime|nettoie|range|sors|arrose|signe|commande|r[ée]cup[èe]re|v[ée]rifie|pr[ée]pare|apporte|emm[èe]ne|d[ée]pose|passe",
  notVerbs: "mer|hier|d[îi]ner|d[ée]jeuner|petit-d[ée]jeuner|go[ûu]ter|papier|cahier|quartier|atelier|f[ée]vrier|janvier|dernier|premier|boulanger|danger|fer|hiver|m[ée]tier|courrier|escalier|pompier|banquier|cuisinier|loyer|foyer|soir|noir|miroir|devoir|couloir|plaisir|avenir|d[ée]sir|souvenir|cher|fier|amer|cancer|leader|panier|\\p{L}{3,}ier|berger|messager|passager|[ée]tranger|l[ée]ger|b[ée]b[ée]|oliver|roger|xavier|olivier|didier|espoir|trottoir|tiroir|pouvoir|savoir|avoir|cuir|elixir|clair|air|week-?end|super|hamster|poster|master|passe-partout|cuiller",
  filler: "euh+|heu+|hum+|mmm+|ben|bah|genre,",
  spelled: { at: "à", minutes: "pendant $1 minutes" },
  folders: { shopping: ["courses", "achats", "shopping"], work: ["travail", "boulot", "bureau"], ideas: ["idées", "idée", "idees"], todo: ["à faire", "tâches", "choses à faire"], personal: ["personnel", "perso", "vie", "privé"] },
  examples: {
    noFolder: "Aucun dossier",
    plans: [
      { text: "demain à neuf heures appeler la banque mercredi rendez-vous avec l'avocat à 16 h et acheter du papier pour l'imprimante", plans: [
        { quote: "demain à neuf heures appeler la banque", title: "Appeler la banque", kind: "reminder", day: "demain", time: "à neuf heures" },
        { quote: "mercredi rendez-vous avec l'avocat à 16 h", title: "Rendez-vous avec l'avocat", kind: "event", day: "mercredi", time: "à 16 h" },
        { quote: "acheter du papier pour l'imprimante", title: "Acheter du papier pour l'imprimante", kind: "task", day: "none", time: "none" }] },
      { text: "hier on s'est promenés le long de la rivière et c'était magnifique avec cette lumière si douce", plans: [] },
      { text: "peut-être que la boutique devrait avoir un coin lecture avec du thé", plans: [] },
    ],
    filed: [["L'hôtel au bord de la mer n'était pas cher, bon petit-déjeuner, mais le wifi marchait à peine", "Personnel", "L'hôtel au bord de la mer", ["voyages", "hôtel"]], ["Papa a raconté comment il a appris à faire du vélo sur la vieille route", "Personnel", "Comment papa a appris le vélo", ["famille", "souvenirs"]], ["Demain payer la facture d'électricité, jeudi à neuf heures le dentiste et samedi récupérer le colis", "À faire", "Facture d'électricité, dentiste et colis", ["factures", "santé"]], ["Tomates, fromage, shampoing", "Courses", "Tomates, fromage, shampoing", ["alimentation"]], ["Et si la boutique avait un coin lecture", "Idées", "Coin lecture dans la boutique", ["boutique", "livres"]], ["Demain à quinze heures réunion avec le graphiste pour le logo", "Travail", "Réunion pour le logo", ["graphisme", "logo"]], ["Le code de la porte d'entrée est 2580", "Personnel", "Code de la porte d'entrée", ["codes"]], ["Cuire l'œuf sept minutes, puis eau froide", "Aucun dossier", "Comment cuire un œuf", ["recettes"]]],
    shelves: [["À faire", ["Payer la facture d'électricité", "Rendre le colis"]], ["Travail", ["Réunion pour le logo", "Textes pour le site"]], ["La chatte Luna", ["Ce que mange Luna", "Nouvelle caisse de transport"]], ["Chorale", ["Chants pour le printemps", "Salle de répétition"]], ["Personnel", ["Ma première école", "Lettre à mamie"]]],
    shelved: [["Vaccin\nLa clinique est ouverte jusqu'à dix-huit heures, prendre son carnet", "La chatte Luna", ["vaccin"]], ["Tomates, fromage, shampoing", "Aucun dossier", ["alimentation"]], ["Facture du traducteur\nAjouter la deuxième page du site", "Travail", ["factures"]], ["Deuxième voix\nPlus doux au dernier couplet", "Chorale", ["musique"]], ["Taux de change\nAcheter des euros quand ça baisse", "Aucun dossier", ["argent"]], ["Comment j'ai appris à nager\nPapa me tenait la main", "Personnel", ["enfance"]]],
    fixed: [
      ["heureusement la pluie s'est arrêtée mais mais à vrai dire on a eu froid les vestes sont restées à la maison\nchaussettes\nthé", "Heureusement, la pluie s'est arrêtée, mais, à vrai dire, on a eu froid. Les vestes sont restées à la maison.\nChaussettes\nThé"],
      ["l'hôtel est près de la gare pas de balcon mais la chambre est calme la fenêtre donne sur un parc et les vélos paraît-il sont gratuits", "L'hôtel est près de la gare, pas de balcon, mais la chambre est calme. La fenêtre donne sur un parc et les vélos, paraît-il, sont gratuits."],
    ],
  },
};

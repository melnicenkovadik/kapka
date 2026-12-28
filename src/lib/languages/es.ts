import { counted, dictionary, lines, romanceClock, type Words } from "./words";

const ONES = "uno dos tres cuatro cinco seis siete ocho nueve".split(" ");
/** "Treinta y cinco". The twenties are one word. */
const COMPOUND = Object.fromEntries(([["treinta", 30], ["cuarenta", 40], ["cincuenta", 50]] as const).flatMap(([ten, value]) => [[ten, value], ...ONES.map((one, index): [string, number] => [`${ten} y ${one}`, value + index + 1])]));

export const es: Words = {
  common: "era eran había fue han tiene tienen ya sin me te su sus sobre durante cómo más todo dijo nuevo nueva " +
    "un el los las una unos unas del al con para por que y muy está estoy están hay tengo tenemos hemos ha tenía mañana hoy ayer pasado noche tarde cada todos todas lunes martes miércoles jueves viernes sábado sábados domingo domingos miercoles sabado enero febrero marzo abril mayo junio julio agosto " +
    "septiembre setiembre octubre noviembre diciembre horas hora media cuarto menos minutos días dias día dia semana semanas mes meses año años dentro antes después luego también recuérdame recuerdame recuérdanos mi mis próximo próxima viene hasta desde comprar llamar llevar ir hacer pagar recoger compra llama lleva paga " +
    "reunión reunion cita cena comida almuerzo cumpleaños entrevista dentista médico mamá papá casa trabajo dos tres cuatro cinco seis siete ocho nueve diez doce mediodía medianoche perdón espera digo mejor cuando porque pero basura fuimos fui esta este nos se lo le en de la ",
  numbers: { ...counted("cero un/una/uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis/dieciseis diecisiete dieciocho diecinueve veinte veintiuna/veintiuno/veintiún veintidós/veintidos veintitrés/veintitres veinticuatro veinticinco veintiséis/veintiseis veintisiete veintiocho veintinueve"), ...COMPOUND },
  ordinals: { primero: 1, "1º": 1, "1°": 1 },
  weekdays: ["domingos?", "lunes", "martes", "mi[ée]rcoles", "jueves", "viernes", "s[áa]bados?"],
  months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "sep?tiembre", "octubre", "noviembre", "diciembre"],
  ...romanceClock({ oclock: "en punto|horas|hrs|h", and: "y", minus: "menos", half: "media", quarter: "cuarto", threeQuarters: "tres cuartos", noon: "mediod[íi]a", midnight: "medianoche" }),
  clockAlone: "\\d{1,2}:\\d{2}|\\d{1,2}[.:]\\d{2}\\s*h(?:oras)?",
  parts: [["de la mañana|de la madrugada|por la mañana", "morning"], ["de la tarde|por la tarde|del mediod[íi]a", "afternoon"], ["de la noche|por la noche", "night"]],
  partOf: [["(?:la |por la )?noche del", "evening"], ["(?:la |por la )?mañana del", "morning"], ["(?:la |por la )?tarde del", "afternoon"]],
  after: "después de las|despues de las|después de la(?=\\s+una)|a partir de las|pasadas las",
  at: "a las|a la(?=\\s+una)|sobre las|sobre la(?=\\s+una)|hacia las|desde las|a eso de las|a(?= (?:mediod|medianoche))|al(?= mediod)|(?:para |(?<!de ))las(?=\\s*\\d{1,2}:\\d{2})|para las(?=\\s+{CLOCK}\\s*(?:$|[,.;!?]|{DONE}))",
  by: "antes de las|antes del|antes de|para el|para(?= {WD})|a más tardar el", until: "hasta las|hasta la(?=\\s+una)|hasta el|hasta", from: "desde las|desde la(?=\\s+una)|desde el|desde|de las|de la(?=\\s+una)|del|de", to: "a las|a la(?=\\s+una)|hasta las|hasta el|hasta|al|a", and: "y|e",
  on: "el d[íi]a|d[íi]a|el|del|de|al|la", of: "de|del", theDay: "el d[íi]a|d[íi]a|el|del d[íi]a",
  counted: "\\p{L}{3,}as|personas|mujeres|clientes",
  every: "cada|todos los|todas las|los(?=\\s+{WD})", next: "pr[óo]ximo|que viene|siguiente", thisOne: "este", nextWeek: "(?:de )?la (?:pr[óo]xima semana|semana que viene|semana pr[óo]xima)",
  in: "en|dentro de", for: "durante|por|de duraci[óo]n de|dura", before: "antes", lasting: "de duraci[óo]n",
  units: { minute: "minutos?|min", hour: "horas?", day: "d[íi]as?", week: "semanas?", month: "mes(?:es)?", year: "años?" },
  half: "media", halfHour: "media hora", hourAndHalf: "(?:una )?hora y media",
  first: lines(`
    (?:va a llover|llover[áa]|llueve|lluvia)(?: todo el d[íi]a)? => rain
    (?:va a nevar|nevar[áa]|nieva|nieve)(?: todo el d[íi]a)? => snow
    (?:hace|har[áa]) (?:mucho )?(?:sol|fr[íi]o|calor) => cold
    (?:en|dentro de) tres cuartos de hora => in 45 minutes
    durante tres cuartos de hora => for 45 minutes
    ya no (?:tengo|tenemos) que => i don't have to
    (?:me he acordado|me acord[ée]) de (?:que )?|he recordado que => i remembered that
    (?:un )?cuarto de hora antes => 15 minutes before
    (?:se )?(?:ha|han|he|hemos|ha sido) (?:movido|aplazado|cambiado)|movimos|movieron|aplazaron => moved
    (?<=recu[ée]rdame[^.!?\\n]*\\s)(?:que )?no (?:se me )?olvid(?:e|ar|arme)(?: de)? => to
    (?:que )?no (?:se me )?(?:olvides?|olvidar|olvide)(?: de)?|no te olvides(?: de)?|que no se me olvide|acu[ée]rdate de|recuerda(?=\\s+{VERB}) => don't forget to
    (?:me )?(?:puedes |podr[íi]as )?(?:recu[ée]rda(?:me|nos)|recordarme|hazme recordar|av[íi]same) (?:de que|que|de) (?:tengo que|debo|tenemos que|hay que) => remind me to
    (?:me )?(?:puedes |podr[íi]as )?(?:recu[ée]rda(?:me|nos)|recordarme|hazme acordar|hazme recordar|av[íi]same)(?: de que| de| que)?(?=\\s+{VERB}) => remind me to
    recu[ée]rda(?:me|nos)(?: que)?|recordarme|av[íi]same|recu[ée]rdamelo|recu[ée]rdalo => remind me
    (?:crea|pon|a[ñn]ade|haz|ponme|cr[ée]ame)(?: un| otro)? (?:recordatorio|aviso)(?: para| de)? => set a reminder to
    (?:no,? )?espera(?: un momento)?|perd[óo]n(?:a)?|disculpa|lo siento => wait
    mejor dicho|quiero decir|quer[íi]a decir|digo(?=\\s*[,.]|\\s+(?:el |la |a las |mañana|hoy|{WD}))|o mejor|m[áa]s bien|corrijo => i mean
    d[ée]jalo|olv[íi]dalo|nada nada => never mind
    (?:se ha |se |ha sido |est[áa] |han |fue |he )?(?:cancelad[oa]s?|anulad[oa]s?|suspendid[oa]s?|cancel[óo]|suspendi[óo]) => is cancelled
    no (?:voy a ir|voy|vamos|ir[ée]|iremos|puedo ir|vengo|vendr[ée])(?: a ir)? => i'm not going
    (?:ya )?no hay|no habr[áa] => there is no
    no (?:tengo|tenemos|hace falta|hay)(?: que)? => i don't have
    (?:he|hemos) quedado|quedamos|qued[ée]|quedar => party
    (?:ya )?(?:he|hemos|ha|han) (?:reservado|fijado|organizado|confirmado|invitado|programado|prometido|pedido|dicho)|reserv[ée]|reservamos|me (?:dijo|pidi[óo]|prometi[óo]|dijeron)|(?:dijo|pidi[óo]|dijeron|prometi[óo]) => i booked
    (?:ya |no )?(?:me |nos |se |lo |la )?(?:he|hemos|ha|han|hab[íi]a|hab[íi]amos) (?:ya )?(?:\\p{L}+(?:ad|id)o|visto|hecho|dicho|puesto|escrito|abierto|roto|vuelto|muerto|cubierto) => i went
    fui|fuimos|fue|fueron|estuve|estuvimos|estuvo|tuve|tuvimos|tuvo|hice|hicimos|hizo|vi|vimos|vino|vinieron|dije|puse|pude|traje|le[íi]|com[íi]|comimos|sal[íi]|salimos|viv[íi]|dorm[íi]|corr[íi]|perd[íi]|escrib[íi] => i went
    (?!(?:\\p{L}+(?:ar|er|ir)é|café|porqué|bebé|qué|josé|andré|sé|té|chalé|paté|comité|puré)(?!\\p{L}))\\p{L}{3,}é|\\p{L}{2,}(?:ó|aron|ieron) => i went
    era|eran|estaba|estaban|est[áa]bamos|hab[íi]a|hab[íi]an|ten[íi]a|ten[íi]amos|iba => was
    un d[íi]a s[íi] y (?:un d[íi]a |otro )?no|d[íi]a por medio|cada dos d[íi]as|cada tercer d[íi]a => every other day
    todos los d[íi]as laborables|los d[íi]as laborables|cada d[íi]a laborable|entre semana|de lunes a viernes cada d[íi]a|los d[íi]as de semana|todos los d[íi]as h[áa]biles => every weekday
    dos veces al d[íi]a => twice a day
    tres veces al d[íi]a => three times a day
    una vez al d[íi]a => once a day
    (?:una vez|dos veces|tres veces) (?:a la|por) semana => twice a week
    (?:una vez|dos veces|tres veces) al mes => twice a month
    (?:el d[íi]a uno|el primer d[íi]a|el d[íi]a 1|el primero|el uno|el 1) de cada mes => on the 1st of every month
    (?:todos )?los fines de semana|cada fin de semana => every weekend
    todas las mañanas|cada mañana|por las mañanas => every morning
    todas las noches|cada noche|por las noches => every night
    todas las tardes|cada tarde|por las tardes => every evening
    la semana pasada => last week
    el mes pasado => last month
    el año pasado => last year
    (?:el )?(?:{WD}) pasado|(?:el )?pasado (?:{WD}) => last week
    hace (?:{N}|unos|unas|varios|varias) (?:d[íi]as?|semanas?|mes(?:es)?|años?|horas?|minutos?) => 2 weeks ago
    antes de ayer|anteayer|antier|anoche|ayer(?: por la (?:mañana|tarde|noche))? => yesterday
    (?:en|dentro de) un cuarto de hora => in 15 minutes
    dentro de poco|en breve|dentro de unos d[íi]as => soon
    (?:tengo|hay|tenemos)(?: un| una| el| la)?(?=\\s+(?:cena|fiesta)) => a
    (?:tengo|hay)(?: un| una| el| la)(?=\\s+\\p{L}) => there is a
    (?:tenemos)(?: un| una| el| la)(?=\\s+\\p{L}) => there is a
    tengo que|tenemos que|hay que|debo|debemos|necesito|necesitamos|deber[íi]a|me toca|hace falta => i need to
    quiero|queremos|me gustar[íi]a|quisiera => i want to
    tengo|tenemos => there is
    no(?=\\s+(?:mañana|hoy|el|este|a las|{WD})[^.!?]*\\s(?:sino|pero)\\s) => not
    no(?=\\s*(?:$|[,.;!?])|\\s+(?:mejor|el|la|a las|mañana|hoy|pasado|{WD}|perd[óo]n|espera)(?!\\p{L})) => no
  `),
  rules: [...lines(`
    pasado mañana => day after tomorrow
    mañana por la mañana|mañana temprano|mañana a primera hora => tomorrow morning
    mañana por la tarde|mañana en la tarde => tomorrow afternoon
    mañana por la noche|mañana en la noche => tomorrow evening
    esta mañana|hoy por la mañana => this morning
    esta tarde|hoy por la tarde => this afternoon
    esta noche|hoy por la noche => tonight
    por la mañana|en la mañana|por las mañanas|de la mañana => in the morning
    por la tarde|en la tarde|de la tarde => in the afternoon
    por la noche|en la noche|de la noche => in the evening
    (?:para |antes de )?mañana => tomorrow
    (?:para )?hoy|hoy mismo => today
    antes de dormir|antes de acostarme => at night
    (?:el|este|el pr[óo]ximo|para el)? ?fin de semana => this weekend
    (?:el )?(?:mes que viene|pr[óo]ximo mes) => next month
    (?:a|para) fin(?:ales)? de mes|a final de mes|el [úu]ltimo d[íi]a del mes => on the last day of the month
    puede que|quiz[áa]s?|a lo mejor|tal vez => maybe
    quiere|quieren|puede|pueden|debe|deben|tiene que|tienen que|va a|van a => he wants to
    ser[áa]|seremos|estar[ée]|habr[áa]|hay|es|est[áa]|son => there is
    bueno|pues|entonces|vale|as[íi] que => so
    y luego|y despu[ée]s|luego|despu[ée]s(?! de) => and then
    (?:a|de|para|que)(?=\\s+(?!{NOTVERB}(?!\\p{L}))(?:{VERB})(?!\\p{L})) => to
    cena con => dinner with
    (?:comida|almuerzo) con => lunch with
    (?:llamada|videollamada) con => call with
    vuelo (?:a|para|de) => flight to
    tren (?:a|para|de) => train to
    ir a cenar|salir a cenar|cenar => go dine
    despertarme|despertar(?:me)?|levantarme|despi[ée]rtame => wake up
    est[áa] abiert[oa]|est[áa]n abiert[oa]s|abren?|abiert[oa] => is open
    va a llover|llover[áa]|llueve|lluvia => rain
    nevar[áa]|nieve => snow
    har[áa] (?:fr[íi]o|calor) => cold
    d[íi]a libre|d[íi]a festivo|festivo => day off
    cita (?:con el m[ée]dico|m[ée]dica) => doctor appointment
    corte de pelo => haircut
    clase de (?:yoga|pilates|nataci[óo]n) => yoga
  `), dictionary(`
    con=with y|e=and o|u=or pero|sino=but también|tambien=also no=not si=if que=that cuando=when porque=because
    el|la|los|las|lo=the un|una|unos|unas=a al=to_the a=to en=in por|para=for de=of del=of_the desde=from hasta=until
    mi|mis=my nuestro|nuestra=our antes=before durante=during cada=every voy|vamos=i_go
    reunión|reunion|reuniones|junta=meeting cita=appointment entrevista=interview cumpleaños|cumple=birthday fiesta=party concierto=concert cena=dinner almuerzo=lunch desayuno=breakfast vuelo|avión=flight tren=train
    boda=wedding funeral|entierro=funeral aniversario=anniversary entrenamiento|gimnasio|gym=workout examen=exam médico|medico|doctor|doctora|pediatra=doctor dentista=dentist peluquería|peluquero=haircut cine|película=movie
    teatro|espectáculo=concert llamada=call compras=grocery mamá|madre=mom papá|padre=dad trabajo=work cliente=client idea=idea leche=milk pan=bread regalo=gift
  `)],
  verbs: "\\p{L}{2,}(?:ar|er|ir|ír)(?:me|te|se|le|les|lo|la|los|las|nos|melo|selo|sela)?|ir|irme|ver|dar|compra|llama|lleva|recoge|paga|manda|env[íi]a|escribe|reserva|pide|saca|limpia|riega|busca|firma|devuelve|imprime|prepara|revisa|llame|compre|lleve|recoja|pague|saque|vaya|haga|env[íi]e|mande|escriba|tome|pase|haz|toma",
  notVerbs: "mujer|ayer|lugar|bar|mar|az[úu]car|hogar|d[óo]lar|celular|familiar|escolar|alfiler|taller|chofer|l[íi]der|c[áa]ncer|primer|tercer|cualquier|popular|par|collar|pilar|solar|altar|militar|peter|carla|marlo|javier|oscar|[óo]scar|h[ée]ctor|pilares|poder|p[óo]ster|m[áa]ster|bienestar|malestar|similar|particular|bachiller|cu[áa]nto|parla|perla|perlas|orla|charla|merlo|birla|m[íi]ster|ester|v[íi]ctor|parte|carta|cartas|puerta|puertas|suerte|verte",
  filler: "ehm+|eh+|em+|mmm+|este,|o sea,?",
  spelled: { at: "a las", minutes: "durante $1 minutos" },
  folders: { shopping: ["compras", "la compra", "compra"], work: ["trabajo", "oficina"], ideas: ["ideas", "idea"], todo: ["tareas", "pendientes", "por hacer", "cosas que hacer"], personal: ["personal", "vida", "privado"] },
  examples: {
    noFolder: "Sin carpeta",
    plans: [
      { text: "mañana a las nueve llamar al banco el miércoles cita con el abogado a las 16 y comprar papel para la impresora", plans: [
        { quote: "mañana a las nueve llamar al banco", title: "Llamar al banco", kind: "reminder", day: "mañana", time: "a las nueve" },
        { quote: "el miércoles cita con el abogado a las 16", title: "Cita con el abogado", kind: "event", day: "el miércoles", time: "a las 16" },
        { quote: "comprar papel para la impresora", title: "Comprar papel para la impresora", kind: "task", day: "none", time: "none" }] },
      { text: "ayer paseamos junto al río y fue precioso con esa luz tan suave", plans: [] },
      { text: "quizás la tienda debería tener un rincón para leer con té", plans: [] },
    ],
    filed: [["El hotel junto al mar era barato, buen desayuno, pero el wifi casi no iba", "Personal", "El hotel junto al mar", ["viajes", "hotel"]], ["Papá contó cómo aprendió a montar en bici en la carretera vieja", "Personal", "Cómo papá aprendió a ir en bici", ["familia", "recuerdos"]], ["Mañana pagar la factura de la luz, el jueves a las nueve el dentista y el sábado recoger el paquete", "Tareas", "Factura de la luz, dentista y paquete", ["facturas", "salud"]], ["Tomates, queso, champú", "Compras", "Tomates, queso, champú", ["alimentos"]], ["Y si la tienda tuviera un rincón para leer", "Ideas", "Rincón de lectura en la tienda", ["tienda", "libros"]], ["Mañana a las tres reunión con el diseñador por el logo", "Trabajo", "Reunión por el logo", ["diseño", "logo"]], ["El código del portal es 2580", "Personal", "Código del portal", ["códigos"]], ["Cocer el huevo siete minutos, luego agua fría", "Sin carpeta", "Cómo cocer un huevo", ["recetas"]]],
    shelves: [["Tareas", ["Pagar la factura de la luz", "Devolver el paquete"]], ["Trabajo", ["Reunión por el logo", "Textos para la web"]], ["La gata Luna", ["Qué come Luna", "Transportín nuevo"]], ["Coro", ["Canciones para la primavera", "Sala de ensayo"]], ["Personal", ["Mi primera escuela", "Carta a la abuela"]]],
    shelved: [["Vacuna\nLa clínica abre hasta las seis, llevar su cartilla", "La gata Luna", ["vacuna"]], ["Tomates, queso, champú", "Sin carpeta", ["alimentos"]], ["Factura del traductor\nAñadir la segunda página de la web", "Trabajo", ["facturas"]], ["Segunda voz\nMás suave en la última estrofa", "Coro", ["música"]], ["Tipo de cambio\nComprar euros cuando baje", "Sin carpeta", ["dinero"]], ["Cómo aprendí a nadar\nPapá me daba la mano", "Personal", ["infancia"]]],
    fixed: [
      ["por suerte dejó de llover pero pero la verdad pasamos frío las chaquetas se quedaron en casa\ncalcetines\nté", "Por suerte dejó de llover, pero, la verdad, pasamos frío. Las chaquetas se quedaron en casa.\nCalcetines\nTé"],
      ["el hotel está junto a la estación sin balcón pero la habitación es tranquila la ventana da a un parque y las bicis al parecer son gratis", "El hotel está junto a la estación, sin balcón, pero la habitación es tranquila. La ventana da a un parque y las bicis, al parecer, son gratis."],
    ],
  },
};

import { FOLDERS, LOOSE, type Text } from "../src/qa/film-notes";

/** What "Tidy up" is checked on: folders with the notes in them, and notes without a folder with the folder each belongs to. */
export type TidySet = { name: string; folders: { name: Text; notes: Text[] }[]; loose: { note: Text; to: Text }[] };
const join = (title: Text, body: Text): Text => [`${title[0]}\n${body[0]}`, `${title[1]}\n${body[1]}`];

const HEALTH: Text = ["Здоров’я", "Health"], FLAT: Text = ["Нова квартира", "New flat"], WORK: Text = ["Робота", "Work"], IDEAS: Text = ["Ідеї", "Ideas"];
const FILM: TidySet = {
  name: "ролик",
  folders: FOLDERS.map(({ name, notes }) => ({ name, notes: notes.map(([title, body]) => join(title, body)) })),
  loose: LOOSE.map(([title, body], index) => ({ note: join(title, body), to: [HEALTH, HEALTH, HEALTH, FLAT, FLAT, FLAT, WORK, IDEAS][index] ?? WORK })),
};

/** Written before the first change of the question; its words were then chosen on this set and on the one of the film. */
const DACHA: Text = ["Дача", "Summer house"], BIKE: Text = ["Мотоцикл", "Motorbike"], STUDY: Text = ["Навчання", "Study"], TRAVEL: Text = ["Подорожі", "Travel"];
const OTHER: TidySet = {
  name: "інший",
  folders: [
    { name: WORK, notes: [["План на квартал\nТри головні напрямки, решту відкладаємо.", "Plan for the quarter\nThree main directions, the rest can wait."], ["Співбесіда з аналітиком\nСильний у таблицях, слабший у розмові.", "Interview with an analyst\nStrong with tables, weaker in talking."], ["Нові правила відпусток\nПопереджати керівника за два тижні.", "New rules for days off\nTell the manager two weeks ahead."], ["Скарга клієнта\nПосилка прийшла без інструкції.", "Client complaint\nThe parcel came without instructions."]] },
    { name: ["Особисте", "Personal"], notes: [["Лист від Ірини\nВона переїхала до моря й кличе в гості.", "Letter from Iryna\nShe moved to the sea and invites us."], ["Як минув рік\nМенше поспіху, більше книжок.", "How the year went\nLess hurry, more books."], ["Кличка для собаки\nБублик або Рижик.", "A name for the dog\nBagel or Ginger."]] },
    { name: ["Справи", "To-do"], notes: [["Забрати пальто з хімчистки\nКвитанція в гаманці.", "Pick up the coat from the cleaners\nThe ticket is in the wallet."], ["Поміняти батарейку в годиннику\nМайстерня біля метро.", "Change the watch battery\nThe workshop near the station."], ["Відповісти орендарю\nПитає про гараж.", "Reply to the tenant\nHe asks about the garage."]] },
    { name: DACHA, notes: [["Теплиця\nНовий дах із полікарбонату.", "Greenhouse\nA new polycarbonate roof."], ["Яблуні\nОбрізати старі гілки до весни.", "Apple trees\nCut the old branches before spring."], ["Колодязь\nНасос гуде, викликати майстра.", "Well\nThe pump hums, call a repairman."], ["Компостна яма\nЛистя й трава, без гілок.", "Compost\nLeaves and grass, no branches."]] },
    { name: BIKE, notes: [["Тиск у шинах\nСпереду 2,2, ззаду 2,5.", "Tyre pressure\n2.2 in front, 2.5 at the back."], ["Ланцюг\nЧистити гасом, потім мастило.", "Chain\nClean with kerosene, then oil it."], ["Шолом\nПотрібен розмір L, візор прозорий.", "Helmet\nSize L, a clear visor."]] },
    { name: STUDY, notes: [["Іспанська, урок 4\nЧисла й кольори.", "Spanish, lesson 4\nNumbers and colours."], ["Конспект зі статистики\nМедіана стійка до викидів.", "Statistics notes\nThe median does not mind outliers."], ["Курс із фотографії\nДомашнє завдання: п'ять портретів.", "Photography course\nHomework: five portraits."]] },
  ],
  loose: [
    { note: ["Паркан\nДві дошки біля хвіртки згнили, замінити до снігу", "Fence\nTwo boards by the gate are rotten, replace them before the snow"], to: DACHA },
    { note: ["Насіння\nКабачки, кріп і морква, сіяти в теплиці", "Seeds\nCourgettes, dill and carrots, sow them in the greenhouse"], to: DACHA },
    { note: ["Заміна мастила\nКожні шість тисяч кілометрів, фільтр разом", "Oil change\nEvery six thousand kilometres, the filter as well"], to: BIKE },
    { note: ["Неправильні дієслова\nПовторити таблицю й скласти десять речень іспанською", "Irregular verbs\nGo over the table and write ten sentences in Spanish"], to: STUDY },
    { note: ["Звіт про продажі\nКерівник просить графік і короткий висновок", "Sales report\nThe manager wants a chart and a short conclusion"], to: WORK },
    { note: ["Лісабон\nТрамвай 28, оглядовий майданчик, тістечка в Белені", "Lisbon\nTram 28, the viewpoint, pastries in Belem"], to: TRAVEL },
    { note: ["Що взяти в літак\nПодушка, навушники, паспорт, зарядка", "What to take on the plane\nPillow, headphones, passport, charger"], to: TRAVEL },
    { note: ["Готель у Порту\nБіля річки, сніданок до десятої, тихі номери у двір", "Hotel in Porto\nBy the river, breakfast until ten, quiet rooms at the back"], to: TRAVEL },
  ],
};
/** Kept shut while the words were chosen; it then showed that "Personal" takes everything. */
const CAFE: Text = ["Кав'ярня", "Coffee shop"], KIDS: Text = ["Школа Марка", "Mark's school"], SHOP: Text = ["Покупки", "Shopping"];
const LAST: TidySet = {
  name: "третій",
  folders: [
    { name: CAFE, notes: [["Меню на осінь\nГарбузове лате, какао з сіллю.", "Autumn menu\nPumpkin latte, cocoa with salt."], ["Бариста на вихідні\nДвоє студентів, пробна зміна.", "Weekend barista\nTwo students, a trial shift."], ["Вивіска\nТеплі літери, без миготіння.", "Shop sign\nWarm letters, no blinking."]] },
    { name: KIDS, notes: [["Розклад уроків\nПлавання у вівторок.", "Timetable\nSwimming on Tuesday."], ["Батьківські збори\nГоворили про новий кабінет хімії.", "Parents' evening\nThey spoke about the new chemistry room."], ["Проєкт про вулкани\nМакет із глини й соди.", "Volcano project\nA model of clay and soda."]] },
    { name: SHOP, notes: [["На борщ\nБуряк, капуста, сметана.", "For the soup\nBeets, cabbage, sour cream."], ["Для ванної\nМило, губки, зубна паста.", "For the bathroom\nSoap, sponges, toothpaste."]] },
    { name: IDEAS, notes: [["Назва для подкасту\nЩось про тишу.", "Name for a podcast\nSomething about silence."], ["Мапа міських дворів\nКожен додає свій двір.", "Map of city courtyards\nEveryone adds their own."]] },
    { name: ["Особисте", "Personal"], notes: [["Дідусева історія\nЯк він їхав потягом три дні.", "Grandpa's story\nHow he rode a train for three days."], ["Лист самому собі\nВідкрити через п'ять років.", "Letter to myself\nOpen it in five years."]] },
  ],
  loose: [
    { note: ["Зерна з Ефіопії\nПостачальник дає знижку від десяти кілограмів", "Beans from Ethiopia\nThe supplier gives a discount from ten kilos"], to: CAFE },
    { note: ["Кавомашина протікає\nМайстер просить фото прокладки", "Espresso machine leaks\nThe repairman asks for a photo of the seal"], to: CAFE },
    { note: ["Диктант\nМарко плутає апостроф, повторити правило", "Spelling test\nMark mixes up double letters, go over the rule"], to: KIDS },
    { note: ["На сніданки\nЯйця, вівсянка, банани, йогурт", "For breakfasts\nEggs, oats, bananas, yoghurt"], to: SHOP },
    { note: ["А якби лавки світилися\nВдень набирають сонце, вночі показують дорогу", "What if benches could glow\nThey take the sun by day and show the way at night"], to: IDEAS },
    { note: ["Тиск зранку\n128 на 82, після прогулянки нижчий", "Blood pressure in the morning\n128 over 82, lower after a walk"], to: HEALTH },
    { note: ["Алергія\nЛікарка радить прибрати горіхи й вести щоденник", "Allergy\nThe doctor says no nuts and to keep a diary"], to: HEALTH },
    { note: ["Окуляри\nЛіве око мінус два, праве мінус півтора", "Glasses\nLeft eye minus two, right eye minus one and a half"], to: HEALTH },
  ],
};
/** Written after the last change of the code and the words: only these numbers say what a new person may expect. */
const FISH: Text = ["Риболовля", "Fishing"], BAND: Text = ["Гурт", "Band"], THESIS: Text = ["Диплом", "Thesis"], MONEY: Text = ["Гроші", "Money"];
const NEW: TidySet = {
  name: "відкладений",
  folders: [
    { name: ["Справи", "To-do"], notes: [["Віддати ножі на заточку\nКіоск біля ринку.", "Sharpen the knives\nThe booth by the market."], ["Написати сусідам\nПро шум після десятої.", "Write to the neighbours\nAbout the noise after ten."]] },
    { name: WORK, notes: [["Перший день\nПропуск, пошта, знайомство.", "First day\nPass, mail, introductions."], ["Помилки в накладних\nДвічі переплутали адресу складу.", "Mistakes in delivery notes\nThe warehouse address was wrong twice."], ["Навчання для касирів\nПовернення товару без чека.", "Training for cashiers\nReturns without a receipt."]] },
    { name: FISH, notes: [["Озеро за лісом\nКлює зранку, глибина три метри.", "Lake behind the forest\nThey bite early, three metres deep."], ["Нова котушка\nПлавний хід, волосінь 0,2.", "New reel\nRuns smoothly, 0.2 line."]] },
    { name: BAND, notes: [["Список пісень\nПочати з швидкої, баладу в кінець.", "Set list\nStart with a fast one, the ballad last."], ["Назва альбому\n«Тихі вікна» або «Північ».", "Album title\n'Quiet windows' or 'North'."]] },
    { name: THESIS, notes: [["Вступ\nСкоротити до двох сторінок.", "Introduction\nCut it to two pages."], ["Зауваження керівниці\nБракує джерел після 2020 року.", "Supervisor's remarks\nNot enough sources after 2020."]] },
    { name: ["Особисте", "Personal"], notes: [["Мій дідусь-годинникар\nЙого лупа досі в шухляді.", "My grandfather the watchmaker\nHis loupe is still in the drawer."], ["За що дякую цьому літу\nЗа теплі вечори на балконі.", "Thankful for this summer\nFor warm evenings on the balcony."]] },
  ],
  loose: [
    { note: ["Наживка на коропа\nКукурудза з ванілі, проварити пів години", "Bait for carp\nCorn with vanilla, boil for half an hour"], to: FISH },
    { note: ["Гачки\nНомер шість затупились, узяти восьмий", "Hooks\nNumber six went dull, take number eight"], to: FISH },
    { note: ["Приспів\nБарабани заходять на другому такті", "Chorus\nThe drums come in on the second bar"], to: BAND },
    { note: ["Список літератури\nОформити за новим стандартом, додати три статті", "Bibliography\nUse the new standard, add three papers"], to: THESIS },
    { note: ["Графік змін\nДвоє хворіють, попросити склад допомогти", "Shift plan\nTwo people are ill, ask the warehouse to help"], to: WORK },
    { note: ["Вклад у банку\nЧотири відсотки, забрати без втрат можна за рік", "Bank deposit\nFour percent, can be taken out after a year"], to: MONEY },
    { note: ["Скільки пішло за місяць\nКомуналка 3200, їжа 9000, таксі 1100", "What a month cost\nBills 320, food 900, taxis 110"], to: MONEY },
    { note: ["Відкладати на ноутбук\nПо дві тисячі щомісяця, до літа вистачить", "Saving for a laptop\nTwo hundred a month, enough by summer"], to: MONEY },
  ],
};
/** Long notes from the voice, Ukrainian and Russian in one breath, with the wrong endings of a recogniser and no full stops. All made up. */
const CAR: Text = ["Машина", "Car"], RENOVATION: Text = ["Ремонт", "Renovation"];
const LONG: TidySet = {
  name: "довгі двомовні",
  folders: [
    { name: WORK, notes: [["Презентація для клієнта після нового року\nКороче треба переробити третій слайд", "Presentation for the client after New Year\nThe third slide has to be redone"], ["Созвон з командою по релізу\nПеренесли на четвер", "Call with the team about the release\nMoved to Thursday"]] },
    { name: CAR, notes: [["Страховка на машину закінчується в березні\nПодзвонити агенту", "Car insurance ends in March\nCall the agent"], ["Стук у передній підвісці\nНа холодну чути сильніше", "Knocking in the front suspension\nLouder when it is cold"]] },
    { name: RENOVATION, notes: [["Плитка у ванну, сіра матова\nДванадцять метрів із запасом", "Bathroom tiles, matt grey\nTwelve metres with a reserve"], ["Електрик приходив, розетки на кухні\nШість штук над стільницею", "The electrician came, kitchen sockets\nSix above the worktop"]] },
    { name: ["Особисте", "Personal"], notes: [["Думки після розмови з братом\nДавно так не говорили", "Thoughts after a talk with my brother\nWe had not talked like that for long"], ["Сон про море\nДивний і спокійний", "A dream about the sea\nStrange and calm"]] },
  ],
  loose: [
    { note: ["Замеры для кухні\nкороче сьогодні приходив майстер по кухні померил всё ще раз і каже що стіна крива на два сантиметра тому шкафчики будуть стояти не впритык треба або выравнивать штукатуркой або ставити планку я думаю что планка дешевле но это будет видно зі сторони вікна ще він сказав що розетку под вытяжку треба перенести выше сантиметрів на двадцать до того як привезуть фасады а привезуть їх десь через три тижні так що надо звонить електрику вже зараз і спитать чи він може", "Kitchen measurements\nso today the kitchen fitter came and measured everything once more and he says the wall is off by two centimetres so the cabinets will not stand close to it we either level it with plaster or put a filler strip I think the strip is cheaper but you will see it from the window side and he also said the socket for the hood has to go up by twenty centimetres before the fronts arrive and they arrive in about three weeks so I have to call the electrician now and ask if he can"], to: RENOVATION },
    { note: ["Після сто\nну от забрал машину с сервиса поміняли масло і передние колодки задние ще походять тысяч десять майстер показав що пыльник на правом шрусе порваний і якщо не поменять то зимой туди набьётся соль і тоді вже міняти весь вузол а це дорого він порахував приблизно чотири тисячі с работой ще шини треба балансировать бо на сотне руль трохи б'є і антифриз долив але каже подивитись через тиждень чи не пішов рівень вниз", "After the garage\nso I picked up the car from the service they changed the oil and the front brake pads the rear ones will do another ten thousand the mechanic showed me that the boot on the right joint is torn and if I do not change it the salt gets in over the winter and then the whole unit has to go and that is expensive he counted about four hundred with labour the wheels need balancing because the steering shakes a bit at a hundred and he topped up the coolant but says to look in a week if the level went down"], to: CAR },
    { note: ["Разговор с заказчиком\nзначить поговорили з замовником вони хочуть щоб перша версія була готова до кінця января але без оплаты картой оплату можна зробити потім головне щоб працював каталог і корзина дизайнер каже що макети будуть у пятницю тоді нам на верстку лишається две недели це мало я запропонував урезать фильтры і вони наче согласились треба написати їм письмо де все це зафіксовать щоб потом не було что мы так не договаривались і поставить задачі команді", "Talk with the customer\nso we talked to the customer and they want the first version by the end of January but without card payments the payments can come later what matters is that the catalogue and the basket work the designer says the mockups will be there on Friday so that leaves two weeks for the front end and that is not much I offered to cut the filters and they seemed to agree I have to write them a letter that says all of this so that nobody says later we never agreed on it and give the tasks to the team"], to: WORK },
    { note: ["Аналізи й тиск\nбула сьогодні в лікаря вона подивилась анализы і каже що железо низкое треба пити препарат три місяці утром на голодный желудок і не запивать чаем потом пересдать кровь ще давление скачет ввечері буває сто сорок на девяносто вона сказала записувати щодня утром і вечером две недели в блокнот і прийти з цими записями а если голова будет болеть сильно то сразу звонить і ще менше солі і хоч полчаса ходити пешком", "Blood tests and pressure\nI was at the doctor's today she looked at the blood tests and says the iron is low I have to take the pills for three months in the morning on an empty stomach and not with tea and then do the blood test again and the pressure jumps in the evening it can be one forty over ninety she told me to write it down every day morning and evening for two weeks and come with these notes and if I get a bad headache to call at once and less salt and walk at least half an hour"], to: HEALTH },
  ],
};
/** Six more like them, written after the last change of the words. */
const LONG_NEW: TidySet = {
  name: "довгі двомовні, нові",
  folders: LONG.folders,
  loose: [
    { note: ["Фарба для спальні\nбыли сегодня в магазине дивились фарбу для спальні белая слишком холодная взяли пробник теплой сірої треба покрасить квадрат на стене біля вікна і подивитись утром и вечером бо свет разный ще продавець сказав що перед покраской обязательно грунтовать два рази бо шпаклёвка вбирає і тоді хватит двух банок на всю комнату а плинтус ставить вже после", "Paint for the bedroom\nwe were in the shop today looking at paint for the bedroom white is too cold we took a sample of a warm grey we have to paint a square on the wall by the window and look at it in the morning and in the evening because the light is different and the shop man said to prime it twice because the filler soaks it up and then two cans are enough for the room and the skirting goes on after that"], to: RENOVATION },
    { note: ["Зимова гума\nнадо поменять резину бо вже мінус ночью а я на летней їжджу позвонив на шиномонтаж там очередь на неделю вперед записали на четвер утром гума лежить в гаражі треба її загрузить з вечора один диск гнутий після ями на окружной вони кажуть прокатать можна але якщо трещина то только новый и ще перевірить тиск в запаске", "Winter tyres\nI have to change the tyres because it freezes at night and I still drive on the summer ones I called the tyre shop they have a queue for a week they put me down for Thursday morning the tyres are in the garage I have to load them the evening before one rim is bent after a pothole they say it can be rolled out but if it is cracked only a new one will do and check the pressure in the spare"], to: CAR },
    { note: ["Після ретро\nпровели ретро по спринту всі кажуть що слишком много созвонів і мало времени писать код домовились що до обеда никаких встреч тестувальник просить щоб задачі приходили не в последний день а хотя бы за два дні до кінця спринту ще аналітик переписує вимоги після старта і це ломает оценки я обещал поговорить з ним окремо і подготовить короткий документ з правилами", "After the retro\nwe had the sprint retro everyone says there are too many calls and too little time to write code we agreed on no meetings before lunch the tester asks for tasks to come at least two days before the end of the sprint and not on the last day and the analyst rewrites the requirements after the start and that breaks the estimates I promised to talk to him and to prepare a short document with the rules"], to: WORK },
    { note: ["Про тата\nсьогодні згадував як ми з папой ездили на рибалку мне было лет восемь и мы ничего не поймали але він смеялся всю дорогу і співав і я тогда думал что так будет всегда а тепер я сам старший ніж він був тоді і дивно що я пам'ятаю запах термоса с чаем лучше чем его голос хочу колись записати це все поки не забув", "About dad\ntoday I remembered how dad and I went fishing I was about eight and we caught nothing but he laughed all the way and sang and I thought it would always be like that and now I am older than he was then and it is strange that I remember the smell of the tea flask better than his voice I want to write all of this down one day before I forget"], to: ["Особисте", "Personal"] },
    { note: ["Сантехнік у ванній\nприходил сантехник посмотрел трубы в ванной каже стояк старий чавунний и лучше менять зараз поки плитку не поклали бо потом придется ломать договориться с соседями сверху и снизу щоб перекрить воду на пів дня він візьме за роботу с материалами приблизно дванадцять тисяч ще інсталяцію під унітаз треба купити до суботи бо потом он уезжает на две недели", "The plumber in the bathroom\nthe plumber came and looked at the pipes in the bathroom he says the riser is old cast iron and it is better to change it now before the tiles go on or we will have to break them later agree with the neighbours above and below to shut the water for half a day he will take about twelve hundred with materials and the frame for the toilet has to be bought by Saturday because then he leaves for two weeks"], to: RENOVATION },
    { note: ["Нова людина в команді\nсо следующей недели выходит новый разработчик надо подготовить доступы до репозиторію і до таск трекера ноутбук ще не приїхав айтішники обіцяють до середи первую неделю пусть почитает документацию і візьме щось маленьке я буду його ментором тому треба поставить созвон на каждый день по пятнадцать минут і сказати команді щоб отвечали на вопросы а не отсылали в вики", "A new person in the team\na new developer starts next week I have to prepare access to the repository and to the task tracker the laptop is not here yet the IT people promise it by Wednesday the first week he should read the documentation and take something small I will be his mentor so I need a call every day for fifteen minutes and to tell the team to answer his questions and not to send him to the wiki"], to: WORK },
  ],
};
export const TIDY_SETS = [FILM, OTHER, LAST, LONG, LONG_NEW];
export const HELD_OUT = [NEW];

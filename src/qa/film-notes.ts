/** Made-up notes for the App Store video, see Video/STORE-PREVIEW.md. Only what goes in is written here: "Tidy up" has to find the rest itself. */
export type Text = readonly [uk: string, en: string];
export type FilmNote = readonly [title: Text, body: Text, tag: Text | null];

const FAMILY: Text = ["родина", "family"], RECIPES: Text = ["рецепти", "recipes"], BUDGET: Text = ["бюджет", "budget"], BOOKS: Text = ["книжки", "books"], REPAIR: Text = ["ремонт", "renovation"];
const TEAM: Text = ["команда", "team"], WALKS: Text = ["прогулянки", "walks"], HOME: Text = ["дім", "home"], GIFTS: Text = ["подарунки", "gifts"];

/** Without a folder and tags: the work for "Tidy up". */
export const LOOSE: FilmNote[] = [
  [["Вітамін D і аналіз крові", "Vitamin D and blood test"], ["Здати кров натще, спитати лікарку про дозу", "Go before breakfast, ask the doctor about the dose"], null],
  [["Стоматолог", "Dentist"], ["Зробити знімок зуба й узяти старі результати", "Get the X-ray and bring the old results"], null],
  [["Вправи для спини", "Back exercises"], ["Кішка, планка, розтяжка, десять хвилин зранку", "Cat pose, plank, stretching, ten minutes each morning"], null],
  [["План для коридору", "Hallway plan"], ["У новій квартирі сіра фарба й вузька шафа", "Gray paint and a narrow wardrobe for the new flat"], null],
  [["Чек із будівельного", "Hardware store receipt"], ["Фарба, дві щітки, стрічка для ремонту квартири", "Paint, two brushes and tape for the flat"], null],
  [["Драбина в Тараса", "Ladder from Taras"], ["Позичити, щоб пофарбувати стелю в новій квартирі", "Borrow it to paint the ceiling in the new flat"], null],
  [["Бюджет для Марії", "Budget for Maria"], ["Звести витрати команди в одну таблицю для роботи", "Put the team costs into one sheet for work"], null],
  [["Ідеї подарунка для Олени", "Gift ideas for Olena"], ["Гончарний урок, синій шарф, книжка", "Pottery class, a blue scarf, a book"], null],
];
export const FOLDERS: { name: Text; icon: string; color: string; notes: FilmNote[] }[] = [
  { name: ["Особисте", "Personal"], icon: "person", color: "accent", notes: [
    [["Рецепт сирного пирога", "Cheesecake recipe"], ["Сир, три яйця, пів склянки цукру, ваніль. Пекти сорок хвилин.", "Cream cheese, three eggs, half a cup of sugar, vanilla. Bake for forty minutes."], RECIPES],
    [["Борщ за бабусиним рецептом", "Grandma's borscht"], ["Буряк окремо, часник наприкінці.", "Cook the beets apart, garlic at the very end."], RECIPES],
    [["Тісто для вареників", "Dumpling dough"], ["Окріп, борошно, ложка олії.", "Boiling water, flour, a spoon of oil."], RECIPES],
    [["Історії тата про море", "Dad's stories about the sea"], ["Як вони плавали до маяка.", "How they sailed to the lighthouse."], FAMILY],
    [["Розмова з мамою", "Talk with mom"], ["Мама хоче пересадити троянди.", "Mom wants to move the roses."], FAMILY],
    [["Перші слова Соні", "Sonia's first words"], ["Кіт, дай, місяць.", "Cat, give, moon."], FAMILY],
    [["Сімейні фото", "Family photos"], ["Вибрати десять для альбому.", "Choose ten for the album."], FAMILY],
    [["Що любить Андрій", "What Andriy likes"], ["Настільні ігри, чорний чай, гори.", "Board games, black tea, mountains."], FAMILY],
    [["Маршрут уздовж річки", "Route along the river"], ["Від мосту до старого млина, сім кілометрів.", "From the bridge to the old mill, seven kilometers."], WALKS],
    [["Ліс за містом", "Forest outside the city"], ["Стежка починається за озером.", "The path begins behind the lake."], WALKS],
    [["Сон про літаючий трамвай", "Dream about a flying tram"], ["Трамвай повернув над дахами, і було тихо.", "The tram turned above the roofs, and it was quiet."], FAMILY],
  ] },
  { name: ["Робота", "Work"], icon: "work", color: "text", notes: [
    [["Підсумок зустрічі з дизайном", "Design meeting recap"], ["Лишаємо один головний екран. Марія малює іконки.", "We keep one main screen. Maria draws the icons."], TEAM],
    [["Питання до замовника", "Questions for the client"], ["Хто погоджує тексти? Де взяти логотип?", "Who approves the texts? Where is the logo?"], TEAM],
    [["Витрати на запуск", "Launch costs"], ["Сервер, шрифти, переклад.", "Server, fonts, translation."], BUDGET],
    [["Рахунки підрядників", "Contractor invoices"], ["Зібрати в одну папку для бухгалтерії.", "Collect them in one place for accounting."], BUDGET],
    [["Витрати на рекламу", "Advertising costs"], ["Порівняти два канали.", "Compare two channels."], BUDGET],
    [["Відгуки користувачів", "User feedback"], ["Просять більший шрифт і темну тему.", "They ask for larger text and a dark theme."], TEAM],
    [["Структура презентації", "Presentation outline"], ["Проблема, рішення, команда, числа.", "Problem, solution, team, numbers."], TEAM],
    [["Новий колега", "New colleague"], ["Показати репозиторій і познайомити з командою.", "Show the repository and introduce the team."], TEAM],
    [["Помилка у формі входу", "Bug in the sign-in form"], ["Кнопка не реагує на другий дотик.", "The button ignores the second tap."], TEAM],
    [["Правила для листів клієнтам", "Rules for client emails"], ["Одна думка, одне прохання, без вкладень.", "One thought, one request, no attachments."], TEAM],
  ] },
  { name: ["Ідеї", "Ideas"], icon: "bulb", color: "accent2", notes: [
    [["Що почитати", "Books to read"], ["Піранезі, Тигролови, Тінь вітру.", "Piranesi, Tiger Trappers, The Shadow of the Wind."], BOOKS],
    [["Цитата про терпіння", "Quote about patience"], ["З книжки про сад: дерево не поспішає.", "From a book about gardens: a tree is in no hurry."], BOOKS],
    [["Книжковий клуб удома", "Book club at home"], ["Раз на сезон, по черзі в кожного.", "Once a season, each time at another home."], BOOKS],
    [["Книжки про дизайн", "Books about design"], ["Шрифти, колір, сітка.", "Type, color, grid."], BOOKS],
    [["Подкаст про ремесла", "Podcast about crafts"], ["Гончар, пекар, годинникар.", "A potter, a baker, a watchmaker."], GIFTS],
    [["Листівки власноруч", "Handmade cards"], ["Штамп із картоплі й синя фарба.", "A potato stamp and blue paint."], FAMILY],
    [["Настільна гра про місто", "Board game about a city"], ["Кожен будує одну вулицю.", "Everyone builds one street."], FAMILY],
  ] },
  { name: ["Покупки", "Shopping"], icon: "cart", color: "success", notes: [
    [["Продукти на тиждень", "Groceries for the week"], ["Молоко, хліб, яблука, крупа.", "Milk, bread, apples, grains."], HOME],
    [["Спеції для супу", "Soup spices"], ["Лавровий лист, перець, коріандр.", "Bay leaf, pepper, coriander."], RECIPES],
    [["Для пирога", "For the pie"], ["Борошно, масло, кориця.", "Flour, butter, cinnamon."], RECIPES],
    [["Корм і наповнювач", "Cat food and litter"], ["Той самий, що минулого разу.", "The same as last time."], HOME],
    [["Лампочки", "Light bulbs"], ["Теплі, малий цоколь, чотири штуки.", "Warm, small base, four of them."], HOME],
    [["Скільки йде на їжу", "What we spend on food"], ["Записувати чеки до кінця сезону.", "Keep the receipts until the season ends."], BUDGET],
  ] },
  { name: ["Справи", "To-do"], icon: "list", color: "warning", notes: [
    [["Розібрати шухляду", "Sort the drawer"], ["Батарейки окремо, кабелі окремо.", "Batteries apart, cables apart."], HOME],
    [["Полагодити велосипед", "Fix the bike"], ["Заднє гальмо і ланцюг.", "The rear brake and the chain."], HOME],
    [["Повернути книжки сусідці", "Return the books to the neighbor"], ["Дві верхні на полиці.", "The top two on the shelf."], HOME],
    [["Перевірити підписки", "Check subscriptions"], ["Залишити лише ті, якими користуємося.", "Keep only those we use."], BUDGET],
  ] },
  { name: ["Нова квартира", "New flat"], icon: "home", color: "warning", notes: [
    [["Кухня в новій квартирі", "Kitchen in the new flat"], ["Світлі фасади, дерев'яна стільниця.", "Light fronts, a wooden worktop."], REPAIR],
    [["Плитка для ванної", "Bathroom tiles"], ["Маленька, біла, матова.", "Small, white, matte."], REPAIR],
    [["Майстер із підлоги", "Floor fitter"], ["Радить дуб, кладе за два дні.", "Suggests oak, needs two days."], REPAIR],
    [["Ключі від під'їзду", "Front door keys"], ["Один комплект у консьєржки.", "One set is with the concierge."], HOME],
  ] },
];

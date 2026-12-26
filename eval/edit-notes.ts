/**
 * Dictated notes for "Clean up" with the right answer written into them: "|" a mark must stand here, "^" one that ends a sentence (in English a comma between two sentences is an error), "~" it may, "{word}" a word said twice that may go.
 * Everywhere else a mark is an error. The last nine of each language are held out: the question to the model was not fitted to them.
 */
export const NOTE: Record<"uk" | "en", string> = {
  uk: "отже| квартира на третьому поверсі| ліфта немає| але| чесно кажучи| світла дуже багато| вікна у двір| кухня маленька| {але} але нам вистачить",
  en: "so~ the flat is on the third floor| no lift| but~ honestly~ the light is great^ the windows face the yard^ the kitchen is small| {but} but it is enough for us",
};
export const OTHERS: Record<"uk" | "en", string[]> = {
  uk: [
    "зустріч пройшла добре| Марія надішле макети до четверга| а я підготую кошторис| який ми обговорили",
    "якщо завтра буде дощ| поїдемо не в гори| а в музей| діти давно хотіли",
    "купити молоко| хліб| сир і яблука~ і не забути| що кавова машина чекає на нові фільтри",
    "на жаль| майстер не приїхав| сказав| що буде в понеділок о десятій",
    "ідея для магазину| маленький куточок| де можна почитати| випити чаю і нікуди не поспішати",
    "лікарка сказала| що все добре| але треба більше ходити| менше сидіти і пити воду",
    "Тарас віддав драбину| тож у суботу фарбуємо стелю| здається| фарби вистачить",
    "поїзд о сьомій двадцять| вагон п'ятий| Олена зустріне нас на пероні| бо знає місто",
    // Written before the question was changed, looked at once after it.
    "по-перше| треба купити ґрунт| а по-друге| горщики| бо старі тріснули",
    "мабуть| ми запізнимося| тому починайте без нас",
    "сусід каже| що воду вимкнуть у середу| отже| треба набрати відра",
    "фільм довгий| але| як на мене| дуже добрий| музика теж сподобалась",
    "Іра захворіла| тож завтра працюю з дому| звіт надішлю до обіду",
    "подзвонив у банк| картку перевипустять| чекати п'ять днів",
  ],
  en: [
    "the meeting went well^ Maria will send the mockups by Thursday| and I will prepare the budget~ that we discussed",
    "if it rains tomorrow| we will go to the museum| not to the mountains^ the kids have wanted it for ages",
    "buy milk| bread| cheese~ and apples| and don't forget that the coffee machine needs new filters",
    "unfortunately| the plumber did not come^ he said~ he would be here on Monday at ten",
    "an idea for the shop| a small corner where you can read| drink tea~ and not hurry anywhere",
    "the doctor said~ that everything is fine| but I should walk more| sit less~ and drink water",
    "Taras returned the ladder| so~ we are painting the ceiling on Saturday| I think~ there is enough paint",
    "the train is at seven twenty| car five^ Olena will meet us on the platform~ because she knows the city",
    "first| we need soil| and second| new pots~ because the old ones cracked",
    "we will probably be late| so~ start without us",
    "the neighbour says~ the water will be off on Wednesday| so~ we have to fill the buckets",
    "the film is long| but~ in my opinion~ very good^ I liked the music too",
    "Ira is ill| so~ I am working from home tomorrow^ I will send the report before lunch",
    "I called the bank^ they will replace the card^ it takes five days",
  ],
};

/** Notes of several lines: every line must stay a line. */
export const LINES: Record<"uk" | "en", string[]> = {
  uk: ["купити на свято\n- [ ] торт\n- [x] свічки\n- [ ] сік апельсиновий", "завтра зустріч о 10:30\n\nвзяти паспорт і довідку\nhttps://example.com/a?b=1", "молоко\nяйця\nхліб", "ідеї для вечері\nсуп із гарбуза бо він ще лишився\nпаста з грибами"],
  en: ["milk\neggs\nbread", "to pack\n- [ ] passport\n- [x] charger", "call the bank about the card\n\nask Maria when she is free\nhttps://example.com/a?b=1", "dinner ideas\npumpkin soup because we still have one\npasta with mushrooms"],
};

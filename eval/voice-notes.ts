/**
 * What a person says when they want by voice what the buttons do (SPEC 24.18 a). Written by hand before any engine was run on it.
 * It is Thursday, 24 December 2026, 10:00 in Kyiv. Texts look as a recogniser writes them.
 *
 * `plans`: as in corpus.ts, "25T09:00 weekly", "-" has no date. `lead` and `minutes` in minutes, `place` in the words of the text.
 * `folder`: the name of a folder that is there, `newFolder`: one to be made, `tags`: all of them have to be on the note.
 * `list`: how many boxes. `gone`: words to Kapka that must not stay in the text. `kept`: words of the note that must stay.
 * `none`: a folder is only talked about, so none is made.
 */
export type Said = {
  lang: "uk" | "mix" | "en"; text: string;
  plans?: { title: RegExp; when: string; kind?: "event"; minutes?: number; place?: RegExp; lead?: number }[];
  folder?: string; newFolder?: RegExp; tags?: string[]; list?: number; gone?: RegExp; kept?: RegExp; none?: true;
};
export const FOLDERS = { uk: ["Покупки", "Робота", "Ідеї", "Справи", "Особисте", "Дача"], en: ["Shopping", "Work", "Ideas", "To-do", "Personal", "Cottage"] };

export const SAID: Said[] = [
  // Tasks and reminders
  { lang: "uk", text: "додай справу полагодити замок на балконі", plans: [{ title: /замок/i, when: "-" }], gone: /додай справу/i },
  { lang: "uk", text: "нагадай завтра о дев'ятій ранку забрати костюм з хімчистки", plans: [{ title: /костюм/i, when: "25T09:00" }] },
  { lang: "uk", text: "нагадай через сорок хвилин вийняти пиріг", plans: [{ title: /пиріг/i, when: "24T10:40" }] },
  { lang: "uk", text: "нагадуй щодня о двадцять першій пити таблетки", plans: [{ title: /таблет/i, when: "24T21:00 daily" }] },
  { lang: "uk", text: "кожного понеділка о восьмій тридцять планірка", plans: [{ title: /планірк/i, when: "28T08:30 weekly" }] },
  { lang: "uk", text: "п'ятого числа кожного місяця оплатити оренду", plans: [{ title: /оренд/i, when: "01-05 monthly" }] },
  { lang: "uk", text: "по буднях о сьомій нуль нуль ставити будильник доньці", plans: [{ title: /будильник/i, when: "25T07:00 weekdays" }] },
  { lang: "mix", text: "напомни завтра в десять утра позвонить в банк", plans: [{ title: /банк/i, when: "25T10:00" }] },
  { lang: "mix", text: "нагадай в п'ятницю після обіду скинути Андрію документи по квартирі", plans: [{ title: /документ/i, when: "25/25T14:00/25T15:00/25T13:00" }] },
  { lang: "mix", text: "каждый вторник в семь вечера вынести мусор", plans: [{ title: /мусор/i, when: "29T19:00 weekly" }] },
  { lang: "en", text: "add a task fix the balcony lock", plans: [{ title: /lock/i, when: "-" }], gone: /add a task/i },
  { lang: "en", text: "remind me tomorrow at nine am to pick up the suit", plans: [{ title: /suit/i, when: "25T09:00" }] },
  { lang: "en", text: "every weekday at seven am walk the dog", plans: [{ title: /dog/i, when: "25T07:00 weekdays" }] },
  { lang: "en", text: "remind me every year on march fifth about our anniversary", plans: [{ title: /anniversary/i, when: "03-05 yearly" }] },
  // An alert ahead of time
  { lang: "uk", text: "завтра об одинадцятій прийом у стоматолога нагадай за годину", plans: [{ title: /стоматолог/i, when: "25T11:00", lead: 60 }] },
  { lang: "uk", text: "у суботу о п'ятнадцятій день народження Марка нагадай за день", plans: [{ title: /марк/i, when: "26T15:00", lead: 1440 }] },
  { lang: "uk", text: "нагадай за пів години до зустрічі з юристом завтра о чотирнадцятій", plans: [{ title: /юрист/i, when: "25T14:00", lead: 30 }] },
  { lang: "mix", text: "завтра в 12 созвон с заказчиком напомни за 15 минут", plans: [{ title: /созвон|заказчик/i, when: "25T12:00", lead: 15 }] },
  { lang: "en", text: "dentist tomorrow at eleven remind me an hour before", plans: [{ title: /dentist/i, when: "25T11:00", lead: 60 }] },
  { lang: "en", text: "flight on monday at six am alert me three hours ahead", plans: [{ title: /flight/i, when: "28T06:00", lead: 180 }] },
  // Events with a length and a place
  { lang: "uk", text: "зустріч з Оленою завтра о третій на півтори години в кафе Львівські круасани", plans: [{ title: /олен/i, when: "25T15:00", kind: "event", minutes: 90, place: /круасан/i }] },
  { lang: "uk", text: "у неділю з десятої до дванадцятої майстер-клас з кераміки на Подолі", plans: [{ title: /керамі|майстер/i, when: "27T10:00", kind: "event", minutes: 120, place: /подол/i }] },
  { lang: "uk", text: "двадцять восьмого о вісімнадцятій концерт у Палаці спорту дві години", plans: [{ title: /концерт/i, when: "28T18:00", kind: "event", minutes: 120, place: /палац/i }] },
  { lang: "mix", text: "завтра в 16 встреча в офисе на Печерске минут на сорок", plans: [{ title: /встреч/i, when: "25T16:00", kind: "event", minutes: 40, place: /офис|печерск/i }] },
  { lang: "en", text: "lunch with Sam on friday at one for an hour at Blue Bottle", plans: [{ title: /lunch|sam/i, when: "25T13:00", kind: "event", minutes: 60, place: /blue bottle/i }] },
  { lang: "en", text: "yoga class sunday from ten to eleven thirty at the community center", plans: [{ title: /yoga/i, when: "27T10:00", kind: "event", minutes: 90, place: /community/i }] },
  { lang: "en", text: "team offsite monday nine am to five pm in Brooklyn", plans: [{ title: /offsite/i, when: "28T09:00", kind: "event", minutes: 480, place: /brooklyn/i }] },
  // Lists
  { lang: "uk", text: "список покупок молоко хліб сир помідори", list: 4 },
  { lang: "uk", text: "зроби список взяти в дорогу паспорт зарядку навушники аптечку", list: 4, gone: /зроби список/i, kept: /паспорт/i },
  { lang: "uk", text: "чекліст на переїзд запакувати книжки зняти штори викликати вантажників", list: 3, kept: /штор/i },
  { lang: "mix", text: "составь список купить лампочки батарейки и изоленту", list: 3, gone: /составь список/i },
  { lang: "en", text: "make a checklist passport charger headphones sunscreen", list: 4, gone: /make a checklist/i },
  { lang: "en", text: "shopping list milk bread cheese and tomatoes", list: 4 },
  // Into a folder that is there
  { lang: "uk", text: "поклади в папку Робота Ігор просить перенести демо на січень", folder: "Робота", gone: /поклади|папк/i, kept: /демо/i },
  { lang: "uk", text: "треба пофарбувати паркан навесні збережи це в Дачу", folder: "Дача", gone: /збережи/i, kept: /паркан/i },
  { lang: "uk", text: "запиши в ідеї застосунок який рахує скільки я сиджу", folder: "Ідеї", gone: /запиши в ідеї/i, kept: /сиджу/i },
  { lang: "uk", text: "у папку Особисте сьогодні вперше пробіг п'ять кілометрів", folder: "Особисте", gone: /папк/i, kept: /кілометр/i },
  { lang: "mix", text: "закинь в роботу Максим сказав що апі буде готове в середу", folder: "Робота", gone: /закинь/i, kept: /апі|api/i },
  { lang: "mix", text: "положи в папку дача семена купить у той бабушки на рынке", folder: "Дача", gone: /положи|папк/i, kept: /семена/i },
  { lang: "en", text: "put this in Work Igor wants to move the demo to January", folder: "Work", gone: /put this in/i, kept: /demo/i },
  { lang: "en", text: "the fence needs paint in spring save it to the Cottage folder", folder: "Cottage", gone: /save it|folder/i, kept: /fence/i },
  { lang: "en", text: "file under Ideas an app that counts how long I sit", folder: "Ideas", gone: /file under/i, kept: /sit/i },
  // A new folder
  { lang: "uk", text: "створи папку Подорожі і поклади туди в лютому хочемо у Лісабон на тиждень", newFolder: /^подорожі$/i, gone: /створи|поклади/i, kept: /лісабон/i },
  { lang: "uk", text: "нова папка Ремонт плитку беремо сіру затирку світлу", newFolder: /^ремонт$/i, gone: /нова папка/i, kept: /затирк/i },
  { lang: "uk", text: "зроби папку Книжки", newFolder: /^книжки$/i },
  { lang: "mix", text: "создай папку Машина и запиши туда замена масла на ста двадцати тысячах", newFolder: /^машина$/i, gone: /создай|запиши туда/i, kept: /масл/i },
  { lang: "mix", text: "створи папку Йога та кинь туди що по средам занятия с Леной", newFolder: /^йога$/i, gone: /створи|кинь/i, kept: /лен/i },
  { lang: "en", text: "create a folder Travel and put it there we want a week in Lisbon in February", newFolder: /^travel$/i, gone: /create a folder|put it there/i, kept: /lisbon/i },
  { lang: "en", text: "new folder Renovation grey tiles and light grout", newFolder: /^renovation$/i, gone: /new folder/i, kept: /grout/i },
  { lang: "en", text: "make a folder called Books", newFolder: /^books$/i },
  // Tags
  { lang: "uk", text: "постав тег бюджет на січень закладаємо сорок тисяч", tags: ["бюджет"], gone: /постав тег/i, kept: /сорок/i },
  { lang: "uk", text: "Марта порадила фільм Ідеальні дні теги кіно і порада", tags: ["кіно", "порада"], gone: /теги/i, kept: /ідеальні/i },
  { lang: "mix", text: "добавь тег здоровье сдал анализы железо низкое", tags: ["здоровье"], gone: /добавь тег/i, kept: /желез/i },
  { lang: "en", text: "tag it budget we set aside four thousand for January", tags: ["budget"], gone: /tag it/i, kept: /four thousand/i },
  { lang: "en", text: "Marta recommended the film Perfect Days tags movies and advice", tags: ["movies", "advice"], gone: /tags/i, kept: /perfect/i },
  // Several at once
  { lang: "uk", text: "у папку Робота завтра о десятій дзвінок з Ігорем на пів години нагадай за десять хвилин", folder: "Робота", gone: /папк/i, plans: [{ title: /дзвін|ігор/i, when: "25T10:00", kind: "event", minutes: 30, lead: 10 }] },
  { lang: "uk", text: "створи папку Весілля нагадай у суботу подзвонити флористу тег підготовка", newFolder: /^весілля$/i, tags: ["підготовка"], gone: /створи|тег/i, plans: [{ title: /флорист/i, when: "26" }] },
  { lang: "mix", text: "кинь в Покупки список лампочки скотч и нагадай завтра о шостій вечора заехать", folder: "Покупки", gone: /кинь/i, plans: [{ title: /заех|лампоч/i, when: "25T18:00" }] },
  { lang: "en", text: "put it in Work call with Igor tomorrow at ten for thirty minutes remind me ten minutes before", folder: "Work", gone: /put it in/i, plans: [{ title: /call|igor/i, when: "25T10:00", kind: "event", minutes: 30, lead: 10 }] },
  { lang: "en", text: "create a folder Wedding remind me on saturday to call the florist tag preparation", newFolder: /^wedding$/i, tags: ["preparation"], gone: /create a folder|tag/i, plans: [{ title: /florist/i, when: "26" }] },
  // Folders that are only talked about
  { lang: "uk", text: "поклав договір у синю папку на верхній полиці", none: true, kept: /синю папку/i },
  { lang: "uk", text: "Ірина створила папку на сервері і всі макети тепер там", none: true, kept: /папку на сервері/i },
  { lang: "mix", text: "спросить у Лены где папка с чеками за ноябрь", none: true, kept: /папка с чеками/i },
  { lang: "en", text: "I put the contract in the blue folder on the top shelf", none: true, kept: /blue folder/i },
  { lang: "en", text: "Anna created a new folder on the server and all the mockups are there", none: true, kept: /new folder on the server/i },
];

import { describe, expect, it } from "vitest";
import { structureText } from "./heuristic";
import { parseDate } from "./parse-date";
import { asSaid, joinSpeech, withApostrophesOf } from "./speech-text";

// Thursday, 24 December 2026, 10:00. Texts exactly as a recogniser writes them: no full stops, numbers as words or digits.
const NOW = new Date(2026, 11, 24, 10, 0);
const plans = (text: string): string[] =>
  structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items
    .map(({ title, dueAt, allDay, repeat }) => `${title} | ${dueAt === null ? "-" : dueAt.slice(5, allDay ? 10 : 16)}${repeat === null ? "" : ` ${repeat}`}`);

describe("what people really dictate", () => {
  it.each<[string, string[]]>([
    // The two texts from the phone
    ["Сьогодні ввечері нагадай мені закачати фільм месники завтра ввечері нагадай мені помити лоток коту а через 3 дні створи нагадування про те що треба випустити застосунок у App Store а через 5 днів або навіть 25-го додай ще 1 нагадування купити торт на день народження",
      ["Закачати фільм месники | 12-24T19:00", "Помити лоток коту | 12-25T19:00", "Випустити застосунок у App Store | 12-27", "Купити торт на день народження | 12-25"]],
    ["о сімнадцятій 0 0 лягти спати", ["Лягти спати | 12-24T17:00"]],
    ["Зроби мені нотатку для тестування цього додатку щоб я не забув його затестувати", []],
    // The phrase of the film in the App Store
    ["Завтра привітати Олену з днем народження, післязавтра купити корм коту, а через три дні о десятій співбесіда",
      ["Привітати Олену з днем народження | 12-25", "Купити корм коту | 12-26", "Співбесіда | 12-27T10:00"]],
    ["Завтра день народження Олени, післязавтра купити корм коту, а через чотири дні о десятій співбесіда",
      ["День народження Олени | 12-25", "Купити корм коту | 12-26", "Співбесіда | 12-28T10:00"]],
    ["поздравить Сашу с днём рождения послезавтра", ["Поздравить Сашу с днём рождения | 12-26"]],
    // Ukrainian
    ["завтра о сімнадцятій нуль нуль забрати посилку", ["Забрати посилку | 12-25T17:00"]],
    ["о двадцять першій тридцять подивитися футбол", ["Подивитися футбол | 12-24T21:30"]],
    ["завтра о пів на восьму ранку здати кров", ["Здати кров | 12-25T07:30"]],
    ["зранку полити квіти", ["Полити квіти | 12-25T09:00"]],
    ["нагадай мені в суботу зателефонувати бабусі", ["Зателефонувати бабусі | 12-26"]],
    ["через рік поміняти паспорт", ["Поміняти паспорт | 12-24"]],
    ["25 січня нагадай привітати Олега", ["Привітати Олега | 01-25"]],
    ["двадцять п'ятого січня о десятій нуль нуль записатися до лікаря", ["Записатися до лікаря | 01-25T10:00"]],
    ["через двадцять п'ять хвилин вимкнути духовку", ["Вимкнути духовку | 12-24T10:25"]],
    ["купити корм коту завтра о дев'ятій подзвонити мамі в неділю о шостій вечора", ["Купити корм коту | 12-25T09:00", "Подзвонити мамі | 12-27T18:00"]],
    ["завтра о 9 купити молоко і хліб о 18 зателефонувати лікарю", ["Купити молоко і хліб | 12-25T09:00", "Зателефонувати лікарю | 12-25T18:00"]],
    ["lunch with Kate on Sunday at one then movie at four", ["Lunch with Kate | 12-27T13:00", "Movie | 12-27T16:00"]],
    ["купити батарейки лампочку і зарядку а завтра о 12 заїхати в майстерню", ["Купити батарейки лампочку і зарядку | -", "Заїхати в майстерню | 12-25T12:00"]],
    ["завтра купити квитки а не бронювати готель", ["Купити квитки а не бронювати готель | 12-25"]],
    ["нагадай купити хліб нагадай забрати дитину о 17 00", ["Купити хліб | -", "Забрати дитину | 12-24T17:00"]],
    ["у п'ятницю зустріч з Марією о третій а в понеділок здати звіт", ["Зустріч з Марією | 12-25T15:00", "Здати звіт | 12-28"]],
    ["не забудь завтра ввечері винести сміття", ["Винести сміття | 12-25T19:00"]],
    ["щодня о восьмій ранку пити воду", ["Пити воду | 12-25T08:00 daily"]],
    ["за п'ятнадцять сьома вийти з дому", ["Вийти з дому | 12-24T18:45"]],
    ["об одинадцятій ночі вимкнути обігрівач", ["Вимкнути обігрівач | 12-24T23:00"]],
    // A mix of Ukrainian and Russian
    ["завтра вечером нагадай мені помити посуду", ["Помити посуду | 12-25T19:00"]],
    ["в субботу поїхати на ринок", ["Поїхати на ринок | 12-26"]],
    ["через 5 дней зробити презентацію а в воскресенье подзвонити тату", ["Зробити презентацію | 12-29", "Подзвонити тату | 12-27"]],
    ["напомни мені завтра в сім вечора забрати куртку", ["Забрати куртку | 12-25T19:00"]],
    // Russian
    ["напомни мне 25 января поздравить маму", ["Поздравить маму | 01-25"]],
    ["завтра утром купить хлеб послезавтра позвонить врачу", ["Купить хлеб | 12-25T09:00", "Позвонить врачу | 12-26"]],
    ["в семь тридцать вечера забрать ребенка", ["Забрать ребенка | 12-24T19:30"]],
    ["через полчаса выключить плиту", ["Выключить плиту | 12-24T10:30"]],
    ["в следующую пятницу сдать отчет", ["Сдать отчет | 01-01"]],
    ["каждый день в 9 утра пить таблетки", ["Пить таблетки | 12-25T09:00 daily"]],
    ["надо купить кофе завтра напомни отправить письмо", ["Купить кофе | 12-25", "Отправить письмо | -"]],
    ["в половине седьмого встретить Аню", ["Встретить Аню | 12-24T18:30"]],
    // English
    ["remind me tomorrow at seven thirty to call the bank", ["Call the bank | 12-25T07:30"]],
    ["tonight remind me to take out the trash tomorrow evening remind me to water the plants and in three days submit the report", ["Take out the trash | 12-24T19:00", "Water the plants | 12-25T19:00", "Submit the report | 12-27"]],
    ["on Friday at half past five pick up the car on Sunday call grandma", ["Pick up the car | 12-25T17:30", "Call grandma | 12-27"]],
    ["set a reminder for tomorrow at 8 am to take the pills", ["Take the pills | 12-25T08:00"]],
    // Not plans
    ["вчора ходили в кіно і було дуже весело", []],
    ["у мене болить голова вже два дні", []],
    ["в три раза дешевле чем в магазине", []],
    ["мені подобається його новий автор", []],
    ["a dentist appointment tomorrow at ten", ["Dentist appointment | 12-25T10:00"]],
    ["the dentist on Monday at nine", ["Dentist | 12-28T09:00"]],
    ["tomorrow buy a book", ["Buy a book | 12-25"]],
    ["Tomorrow standup at nine call with the client at eleven and review at three", ["Standup | 12-25T09:00", "Call with the client | 12-25T11:00", "Review | 12-25T15:00"]],
    ["завтра стендап о дев'ятій кол з клієнтом об одинадцятій і рев'ю о третій", ["Стендап | 12-25T09:00", "Кол з клієнтом | 12-25T11:00", "Рев'ю | 12-25T15:00"]],
    ["завтра стендап о дев'ятій кол з клієнтом об одинадцятій та рев'ю о третій", ["Стендап | 12-25T09:00", "Кол з клієнтом | 12-25T11:00", "Рев'ю | 12-25T15:00"]],
    ["завтра стендап в девять созвон с клиентом в одиннадцать и ревью в три", ["Стендап | 12-25T09:00", "Созвон с клиентом | 12-25T11:00", "Ревью | 12-25T15:00"]],
    ["tomorrow standup at nine and an interview at eleven", ["Standup | 12-25T09:00", "Interview | 12-25T11:00"]],
    ["і завтра купити хліб і молоко", ["Купити хліб і молоко | 12-25"]],
  ])("%s", (text, expected) => expect(plans(text)).toEqual(expected));

  // The phrase of the film and of the store pictures, as it is written there and as a recogniser hears it.
  it.each([22, 23, 24].flatMap((day) => [
    "Завтра купити корм коту, у п'ятницю о шостій подзвонити мамі, а в понеділок о десятій співбесіда",
    "Завтра купити корм коту у п'ятницю о шостій подзвонити мамі а в понеділок о десятій співбесіда",
    "Tomorrow buy cat food, on Friday at six call mom, and on Monday at ten an interview",
    "Tomorrow buy cat food on Friday at six call mom and on Monday at ten an interview",
  ].map((text) => [day, text] as const)))("December %i, 9:41: %s", (day, text) => {
    const { items } = structureText({ text, locale: "uk-UA", now: new Date(2026, 11, day, 9, 41), timezone: "Europe/Kyiv", source: "voice", folders: [] });
    const [food, mom, interview] = text.startsWith("T") ? ["Buy cat food", "Call mom", "Interview"] : ["Купити корм коту", "Подзвонити мамі", "Співбесіда"];
    expect(items.map(({ kind, title, dueAt, allDay }) => [kind, title, dueAt?.slice(5, 16), allDay])).toEqual([
      ["task", food, expect.stringContaining(`12-${day + 1}`), true], ["reminder", mom, "12-25T18:00", false], ["event", interview, "12-28T10:00", false],
    ]);
  });

  it("tags words, not their beginnings", () => {
    const tags = (text: string) => structureText({ text, locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).tags;
    expect(tags("Зроби мені нотатку для тестування цього додатку щоб я не забув його затестувати")).toEqual([]);
    expect(tags("Його новий автор живе в синьому домі, цей момент важливий завтра вечером")).toEqual([]);
    expect(tags("Записатися на йогу")).toEqual(["спорт"]);
  });
});

describe("pieces of one dictation", () => {
  it.each<[string, string, string]>([
    ["Підказувати тобі бізнес ідеї опираючись на твоєму досвіді", "Підказувати тобі бізнес ідеї опираючись на твоєму досвіді", "Підказувати тобі бізнес ідеї опираючись на твоєму досвіді"],
    ["Нагадай мені Купити торт на день народження", "Купити торт на день народження.", "Нагадай мені купити торт на день народження"],
    ["Створи нагадування Про Те що треба випустити застосунок у App Store", "А через 5 днів купити торт", "Створи нагадування про те що треба випустити застосунок у App Store а через 5 днів купити торт"],
    ["Завтра купити торт", "Завтра купити торт на день народження", "Завтра купити торт на день народження"],
    ["Привіт. Нагадай купити торт на свято", "купити торт на свято і свічки", "Привіт. Нагадай купити торт на свято і свічки"],
    ["Подзвонити", "Марії в Київ", "Подзвонити Марії в Київ"],
    ["Я прийду завтра.", "Тоді й поговоримо", "Я прийду завтра. Тоді й поговоримо"],
    ["", "Для Цього додатку", "Для цього додатку"],
    ["Молоко", "", "Молоко"],
  ])("%s + %s", (said, next, expected) => expect(joinSpeech(said, next)).toBe(expected));
});

describe("apostrophes", () => {
  const now = new Date(2026, 11, 24, 10, 0);
  const said = ["у п'ятницю о шостій подзвонити мамі", "завтра о дев'ятій стендап", "в пятницу в девять к врачу", "за п'ятнадцять сьома вийти з дому", "tomorrow is Helen's birthday"];
  it("speech gets the typographic one, and dates are read with both", () => {
    expect(joinSpeech("Завтра о дев'ятій", "у п'ятницю кіно")).toBe("Завтра о дев’ятій у п’ятницю кіно");
    for (const text of said) {
      const curly = joinSpeech(text, "");
      expect(curly).not.toContain("'");
      const [a, b] = [parseDate(text, now), parseDate(curly, now)];
      expect([b.dueAt, b.allDay, b.repeat]).toEqual([a.dueAt, a.allDay, a.repeat]);
      expect(b.rest).not.toContain("'");
      expect(b.rest.replace(/’/g, "'")).toBe(a.rest);
    }
  });
  it("a typed straight one stays", () => {
    expect(withApostrophesOf("у п'ятницю кіно", "Кіно з Дем'яном")).toBe("Кіно з Дем'яном");
    expect(withApostrophesOf("у п’ятницю кіно", "Кіно з Дем'яном")).toBe("Кіно з Дем’яном");
  });
});

describe("an hour is kept as it was said", () => {
  it.each([
    ["завтра в 06:00 помыть полы", "завтра в 6 помыть полы"], ["о 06:30 вечеря", "о 6:30 вечеря"], ["в 06:00 утра зал", "в 6 утра зал"], ["At 6:00 play Dota", "At 6 play Dota"],
    ["alle 11:00 riunione", "alle 11 riunione"], ["с 09:00 до 18:00 работа", "с 09:00 до 18:00 работа"],
    ["о 6:00 (?) зустріч", "о 6:00 (?) зустріч"], ["в 18:00 и в 12:00", "в 18:00 и в 12:00"], ["в 16:00", "в 16:00"], ["рейс 06:00", "рейс 06:00"], ["at 10:00-11:00", "at 10:00-11:00"],
  ])("%s", (heard, kept) => { expect(asSaid(heard)).toBe(kept); });
  it.each([["fr-FR", "Demain à 09:00 appeler Marie"], ["fr-FR", "Demain vers 08:00 appeler Marie"], ["de-DE", "Morgen um 09:00 Anna anrufen"], ["de-DE", "Morgen von 09:00 Anna anrufen"], ["it-IT", "Domani per le 09:00 chiamare Marco"], ["es-ES", "Mañana a las 09:00 llamar a Marta"], ["en-US", "Tomorrow from 09:00 call Mary"], ["uk-UA", "Завтра з 09:00 подзвонити Олі"], ["ru-RU", "Завтра с 09:00 позвонить Оле"]])("%s keeps its hour: %s", (locale, heard) => {
    const [plan] = structureText({ text: asSaid(heard), locale, now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items;
    expect([plan?.allDay, plan?.dueAt?.slice(5, 16)]).toEqual([false, heard.includes("08:00") ? "12-25T08:00" : "12-25T09:00"]);
  });
  // The rules left a half of the hour in the name: "З конференція".
  it.each([["en-US", "Tomorrow from 9:00 meeting", "Meeting"], ["en-US", "Call Mary tomorrow after 9:00", "Call Mary"], ["uk-UA", "Завтра з 9:00 конференція", "Конференція"], ["uk-UA", "Завтра з дев’ятої ранку конференція", "Конференція"], ["ru-RU", "Завтра с 9:00 конференция", "Конференция"], ["ru-RU", "Завтра с девяти утра конференция", "Конференция"], ["ru-RU", "Завтра после 9:00 позвонить Оле", "Позвонить Оле"],
    ["fr-FR", "Demain après 9:00 appeler Marie", "Appeler Marie"], ["de-DE", "Morgen von 9:00 Anna anrufen", "Anna anrufen"], ["it-IT", "Domani per le 9:00 chiamare Marco", "Chiamare Marco"], ["es-ES", "Mañana para las 9:00 llamar a Marta", "Llamar a Marta"], ["es-ES", "Mañana después de las 9:00 llamar a Marta", "Llamar a Marta"], ["uk-UA", "Завтра зустріч з Олею о 9:00", "Зустріч з Олею"],
  ])("%s, the name has nothing of the hour: %s", (locale, text, title) => {
    expect(structureText({ text, locale, now: NOW, timezone: "Europe/Kyiv", source: "voice", folders: [] }).items.map((plan) => [plan.title, plan.dueAt?.slice(5, 16)])).toEqual([[title, "12-25T09:00"]]);
  });
  it("in a week, as Ukrainians also say it", () => {
    expect(plans("За тиждень оплатити оренду, 10 числа переказати гроші мамі")).toEqual(["Оплатити оренду | 12-31", "Переказати гроші мамі | 01-10"]);
  });
  it("an hour in words takes its 'at' and 'by' with it", () => {
    expect(plans("Tomorrow at six pm call Olga, and on Saturday at 9:00 buy bread")).toEqual(["Call Olga | 12-25T18:00", "Buy bread | 12-26T09:00"]);
    expect(plans("Tomorrow by six pm pay rent, and on Saturday at 9:00 buy bread")).toEqual(["Pay rent | 12-25T18:00", "Buy bread | 12-26T09:00"]);
  });
  it("so six is the evening, and the morning only where it was said", () => {
    expect(plans(joinSpeech("", "завтра в 06:00 помыть полы"))).toEqual(["Помыть полы | 12-25T18:00"]);
    expect(plans(joinSpeech("", "завтра в 06:00 утра помыть полы"))).toEqual(["Помыть полы | 12-25T06:00"]);
    expect(plans(joinSpeech("", "завтра в 03:00 играть в доту"))).toEqual(["Играть в доту | 12-25T15:00"]);
  });
});

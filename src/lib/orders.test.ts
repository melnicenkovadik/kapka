import { expect, it } from "vitest";
import { FOLDERS, SAID } from "../../eval/voice-notes";
import { readOrders } from "./orders";

const uk = FOLDERS.uk.map((name) => ({ id: name, name }));
const read = (text: string, folders = uk) => readOrders(text, folders);

it.each(SAID.map((said) => [said.text, said] as const))("%s", (text, { lang, folder, newFolder, tags = [], list, gone, kept, none }) => {
  const found = readOrders(text, FOLDERS[lang === "en" ? "en" : "uk"].map((name) => ({ id: name, name })));
  const rest = found?.rest ?? text;
  if (folder !== undefined) expect(found?.folder).toEqual({ is: "own", id: folder });
  if (newFolder !== undefined) expect(found?.folder).toMatchObject({ is: "new", name: expect.stringMatching(newFolder) });
  if (folder === undefined && newFolder === undefined) expect(found?.folder ?? null).toBeNull();
  expect(found?.tags ?? []).toEqual(tags);
  if (list !== undefined) expect(rest.split("\n").filter((line) => line.startsWith("- [ ] "))).toHaveLength(list);
  if (gone !== undefined && !/справу|task/.test(gone.source)) expect(rest).not.toMatch(gone);
  if (kept !== undefined) expect(rest).toMatch(kept);
  if (none === true) expect(found).toBeNull();
});

const NO_ORDER = [
  "створити папку для договорів завтра", "треба створити папку для договорів", "сказати Олі щоб створила папку Подорожі", "мама сказала поклади в папку Робота договір",
  "виправити тег title на сайті", "на сторінці зламався тег", "поклади телефон у сумку", "запиши мене в п'ятницю до лікаря", "запиши в календар зустріч з Оленою", "додай в суп моркву",
  "I put it in Work yesterday", "tell Anna to put this in the folder Work", "add milk to the shopping list", "create a folder for contracts tomorrow", "save it for Monday", "move the meeting to Friday",
  "список гостей ще не готовий", "the list is long", "у роботі сьогодні аврал", "робота над дачею закінчена", "перенеси зустріч на середу", "скинь Андрію папку з фото", "нова папка на сервері вже є", "не клади це в Роботу",
  "список на завтра ще не готовий", "купити папку для паперів і поклади туди договір", "тег не працює", "запиши в середу о десятій лікар",
  "Поклади в сумку, ключі і паспорт", "Завтра їдемо на море. Поклади в сумку, яка в коридорі, рушник", "Завтра їдемо. Поклади в роботу зошит, ручку і чай", "Мама просила. Не клади в роботу, там загубиться",
  "Дзвонив Петро. Запиши в ідеї, що треба купити фарбу", "Рецепт супу. Додай в воду, що кипить, моркву", "Петро каже: треба порядок. Він каже поклади в роботу, а я ні", "Meeting at nine. Put in the bag, not on the table, the keys",
];
it.each(NO_ORDER)("nothing to do: %s", (text) => { expect(read(text, [...uk, ...FOLDERS.en.map((name) => ({ id: name, name }))])).toBeNull(); });

it.each([
  ["плитку беремо сіру. Поклади це в роботу. Затирку світлу", { folder: { is: "own", id: "Робота" }, rest: "Плитку беремо сіру. Затирку світлу" }],
  ["Плитку беремо сіру, створи папку «Наш ремонт»", { folder: { is: "new", name: "Наш ремонт" }, rest: "Плитку беремо сіру", isLast: true }],
  ["створи папку сімейний бюджет і поклади туди сорок тисяч на січень", { folder: { is: "new", name: "сімейний бюджет" }, rest: "Сорок тисяч на січень" }],
  ["створи папку покупки молоко і хліб", { folder: { is: "own", id: "Покупки" }, rest: "Молоко і хліб" }],
  ["поклади в папку Подорожі квитки до Лісабона", { folder: { is: "missing", name: "Подорожі" }, rest: "Поклади в папку Подорожі квитки до Лісабона", words: "" }],
  ["зроби папку Книжки", { folder: { is: "new", name: "Книжки" }, rest: "зроби папку Книжки" }],
  ["add tags movies and advice Marta recommended Perfect Days", { tags: ["movies", "advice"], rest: "Marta recommended Perfect Days" }],
  ["зроби список молоко хліб і нагадай завтра о шостій заїхати", { isList: true, rest: "- [ ] Молоко\n- [ ] Хліб\n\nНагадай завтра о шостій заїхати" }],
  ["створи папку ремонт тег вітальня список фарба валик скотч", { folder: { is: "new", name: "ремонт" }, tags: ["вітальня"], isList: true, rest: "- [ ] Фарба\n- [ ] Валик\n- [ ] Скотч" }],
  // A sentence of its own that begins with the order: it counts in the middle too, and what goes on after it is another sentence.
  ["Завтра о 9 ранку нарада з командою. Поклади в роботу, техважливе.", { folder: { is: "own", id: "Робота" }, tags: [], words: "Поклади в роботу", rest: "Завтра о 9 ранку нарада з командою. Техважливе." }],
  ["Завтра о дев'ятій нарада. Поклади в роботу, тег важливе", { folder: { is: "own", id: "Робота" }, tags: ["важливе"], rest: "Завтра о дев'ятій нарада" }],
  ["Плитку беремо сіру. Запиши в ідеї. Затирку світлу", { folder: { is: "own", id: "Ідеї" }, rest: "Плитку беремо сіру. Затирку світлу" }],
  ["Нарада завтра о 9\nПоклади в роботу, взяти ноутбук", { folder: { is: "own", id: "Робота" }, rest: "Нарада завтра о 9. Взяти ноутбук" }],
  ["Квитки на потяг. І поклади в особисте, і нагадай завтра о 9", { folder: { is: "own", id: "Особисте" }, rest: "Квитки на потяг. Нагадай завтра о 9" }],
  // What stands after "що" is what to write down, and here it is the whole note.
  ["Запиши в ідеї, що треба купити фарбу", { folder: { is: "own", id: "Ідеї" }, rest: "Що треба купити фарбу" }],
  ["Список: молоко, оливкова олія, хліб", { isList: true, rest: "- [ ] Молоко\n- [ ] Оливкова олія\n- [ ] Хліб" }],
])("%s", (text, wanted) => { expect(read(text)).toMatchObject(wanted); });

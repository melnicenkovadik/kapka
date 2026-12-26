/** Tags on texts outside the corpus: at least one of them has to be the topic of the note. Start: TAGS=1 scripts/eval.sh [model]. */
/* eslint-disable no-console -- a script for the terminal */
import { sortNote } from "../src/lib/note-tasks";
import { askServer, withServer } from "./server";

const now = new Date(2026, 11, 24, 10, 0);
const NOTES: [text: string, topic: RegExp][] = [
  ["Марк сьогодні вперше проплив двадцять п'ять метрів без зупинки, тренер каже, що можна переходити у велику групу", /плаван|басейн|марк|спорт|тренер/i],
  ["Хазяїн квартири хоче підняти оренду з лютого, треба подивитися, що написано в договорі", /оренд|квартир|договір|житл/i],
  ["Капучино виходить кращим, якщо молоко гріти не вище шістдесяти градусів", /кав|капучин|молок|рецепт|кухн/i],
  ["Замінити фільтр у витяжці й купити нову лампу для кухні", /кухн|фільтр|витяжк|дім|ремонт|ламп/i],
  ["Лікарка сказала менше солі й більше ходити, тиск міряти двічі на день", /здоров|лікар|тиск/i],
  ["Подарунок бабусі: теплий плед або рамка з фото онуків", /подарун|бабус/i],
  ["Записатися на заміну шин, зимові лежать у гаражі", /авто|шин|машин|гараж/i],
  ["Книжка про море від Олі: дочитати до середини січня й повернути", /книж|книг|чита|ол/i],
  ["Ідея для магазину: загортати замовлення в стару карту міста", /магазин|ідея|бізнес|замовл|упаков/i],
  ["Кіт знову чухає вухо, запитати ветеринара про краплі", /кіт|кот|ветеринар|твар/i],
  ["На дачі посадити яблуню біля паркану, а стару вишню спиляти", /дач|сад|яблун|дерев|вишн/i],
  ["Вчителька просила до п'ятниці здати гроші на театр, двісті гривень", /школ|театр|грош|вчител/i],
  ["Пароль від вайфаю на роботі змінили, новий у Сергія", /робот|вайфа|wi-?fi|парол|інтернет/i],
  ["Паспорт закінчується у квітні, записатися на новий і зробити фото", /паспорт|докум/i],
  ["Гітара: вивчити перебір і тримати ритм під метроном десять хвилин щодня", /гітар|музик/i],
  ["Відклали дев'ять тисяч на відпустку, ще шість до березня", /відпуст|грош|заощад|бюдж|фінанс/i],
  ["Сон був дивний: я літав над містом і шукав свій старий велосипед", /сон|сн|велосипед/i],
  ["Новий колега Данило сидить на третьому поверсі, показати йому, де кухня", /колег|робот|данил|офіс/i],
  ["Врач сказал пить магний на ночь и сдать кровь через месяц", /здоров|врач|магни|кров|анализ|лекарств/i],
  ["Бабушкин пирог: тесто на кефире, яблоки нарезать тонко, печь сорок минут", /рецепт|пирог|бабушк|выпеч/i],
  ["Сосед просит не парковаться у ворот, договорились, что ставлю машину за углом", /сосед|парков|машин/i],
  ["Для отчёта не хватает цифр по декабрю, попросить у бухгалтерии", /отч[её]т|работ|бухгалт/i],
  ["Собака боится салютов, на Новый год закрыть окна и включить музыку", /собак|салют|питом/i],
  ["Посмотреть билеты в Тбилиси на май, лучше с багажом", /билет|тбилиси|путешеств|поездк/i],
  ["Кран в ванной капает, сантехник берёт пятьсот за вызов", /кран|ванн|сантехник|ремонт|дом/i],
  ["Урок немецкого: глаголы с приставками, выписать двадцать примеров", /немецк|язык|уч[её]б|урок|глагол/i],
  ["Лена советует сериал про шахматистку, семь серий", /сериал|лен|кино|шахмат/i],
  ["Бегать по утрам три раза в неделю, начать с двух километров", /бег|спорт|здоров|трениров/i],
  ["The landlord will send someone to look at the boiler, keep the photos of the leak", /boiler|landlord|home|house|leak|repair/i],
  ["Emma has lost her second tooth, the fairy has to bring a coin", /emma|tooth|child|kid|family|fairy/i],
  ["Sourdough: feed the starter in the evening, bake at 230 degrees with steam", /sourdough|bread|bak|recipe/i],
  ["The car makes a noise on the left when I brake, ask the garage about the pads", /car|brak|garage|repair/i],
  ["Our team wants shorter meetings, twenty minutes and no slides", /meeting|work|team/i],
  ["Plant tomatoes on the balcony, they need six hours of sun", /tomato|balcon|garden|plant/i],
  ["Refund for the train ticket is forty euros, it comes within ten days", /refund|train|ticket|money|travel/i],
  ["The physio showed me three stretches for the neck, two minutes each", /physio|neck|health|stretch|exercise/i],
  ["Name for the cafe: something short with a bird in it", /cafe|name|business|idea|bird/i],
  ["Dad wants a warm hat for his birthday, not grey", /dad|gift|birthday|hat|family/i],
  ["The new phone plan costs less but has no roaming", /phone|roaming|money|mobile/i],
  ["Chess club meets on the second floor of the library, bring your own board", /chess|club|library/i],
];
const main = async (): Promise<void> => {
  const model = process.argv[2] ?? "Qwen3.5-2B-Q4_K_M";
  await withServer(`.tmp-run/models/${model}.gguf`, async () => {
    let right = 0;
    for (const [text, topic] of NOTES) {
      const { title, tags } = await sortNote(askServer, { text, locale: "uk-UA", now, timezone: "Europe/Kyiv", source: "voice", folders: ["Робота", "Покупки", "Справи", "Особисте", "Ідеї"].map((name) => ({ id: name, name })) }, model.startsWith("Qwen3.5"));
      const isRight = tags.some((tag) => topic.test(tag));
      right += Number(isRight);
      console.log(`${isRight ? "добре " : "повз  "} ${title} #${tags.join(" #")} | ${text.slice(0, 60)}`);
    }
    console.log(`${model}: мітки ${right} з ${NOTES.length}`);
  });
};
void main();

/** The few requests that the questions of src/lib/ask-all.ts were written with. The measured ones are in ask-requests.ts. */
import type { AskCase } from "./ask-notes";
import type { AskRequest } from "./ask-requests";
import { MIXED } from "./mixed-notes";

const PLANS: Record<string, AskCase["plans"]> = { "0-1": [["Надіслати бюджет", 2026, 12, 15, 12]], "0-10": [["Стоматолог", 2026, 12, 18, 10]], "1-5": [["Репетиція", 2026, 12, 22, 19]] };
const FROM = MIXED.slice(0, 2).flatMap(({ notes }, set) => notes.map(([topic, uk], at) => ({ topic, id: `${set}-${at}`, text: uk, plans: PLANS[`${set}-${at}`] })));
export const DEV_NOTES: AskCase[] = FROM;
const of = (...topics: string[]): string[] => FROM.filter(({ topic }) => topics.includes(topic)).map(({ id }) => id);
export const DEV_REQUESTS: AskRequest[] = [
  { text: "Склади рецепти в папку Їжа", kind: "folder", name: /^їжа$/i, ids: of("recipes") },
  { text: "Собери всё про ремонт в папку", kind: "folder", name: /ремонт/i, ids: of("repair") },
  { text: "Познач усе про мотоцикл тегом мото", kind: "tag", name: /^мото$/i, ids: of("bike") },
  { text: "Put notes about the band into Music", kind: "folder", name: /^music$/i, ids: of("band") },
  { text: "Покажи все про похід", kind: "find", ids: of("hike") },
  { text: "Найди про здоровье", kind: "find", ids: of("health") },
  { text: "Що я писав про космос", kind: "find", ids: [], maybe: ["1-4"] },
  { text: "Удали всё про кофейню", kind: "trash", ids: of("cafe") },
  { text: "Перенеси стоматолога на четвер о 12", kind: "move_plans", ids: ["0-10"], when: { "0-10": "12-17 12:00" } },
  { text: "Все прострочене на завтра", kind: "move_plans", ids: ["0-1"], when: { "0-1": "12-17 12:00" } },
  { text: "Нагадай у суботу о 10 про комуналку", kind: "remind", ids: ["0-20"], when: { "0-20": "12-19 10:00" } },
  { text: "Переклади все", kind: "ask" },
  { text: "Прибери зайве", kind: "ask" },
  { text: "Напиши листа Марії", kind: "ask", ids: [], fine: ["find"] },
];

import type { Hard } from "./times-score";

/** The same shape as `THIRD`, written after the fix and before the first run. */
export const FOURTH: Hard[] = [
  { text: "післязавтра о 8:30 УЗД у клініці на Пирогова нагадай за дві години, ой ні, не післязавтра, а у вівторок", plans: [[/узд/i, "29T08:30", undefined, { lead: 120 }]] },
  { text: "Завтра о 19 кіно з Дариною. Нагадай за годину. Ой, не о 19, а о 20.", plans: [[/кіно/i, "25T20:00", undefined, { lead: 60 }]] },
  { text: "в среду в 15 урок вождения на два часа напомни за сорок минут, точнее в четверг в 16, и ещё в субботу помыть машину", plans: [[/вожден/i, "31T16:00/24T16:00", "ask"], [/машин/i, "26"]] },
  { text: "Послезавтра в 11 замер кухни. Нет, подожди, в понедельник.", plans: [[/замер/i, "28T11:00"]] },
  { text: "Saturday at 10 am brunch with Paul at the hotel for two hours, sorry, Sunday, and also order flowers tomorrow", plans: [[/brunch|paul/i, "27T10:00", undefined, { minutes: 120 }], [/flowers/i, "25"]] },
  { text: "Pick up the visa on Monday at 2 pm. Oh no, at 3 pm.", plans: [[/visa/i, "28T15:00"]] },
  { text: "tomorrow at noon lunch with Eva remind me 20 minutes before I mean on Tuesday at one pm", plans: [[/eva|lunch/i, "29T13:00", undefined, { lead: 20 }]] },
  { text: "у понеділок о 9 нарада з бухгалтеркою в офісі на сорок хвилин ні о десятій", plans: [[/нарад/i, "28T10:00", "ask", { minutes: 40 }]] },
  { text: "кожної середи о 17 шахи з дідусем на годину, ні, кожного вівторка", plans: [[/шахи/i, "29T17:00 weekly", undefined, { minutes: 60 }]] },
  { text: "завтра о 7 ранку пробіжка з Тарасом у парку, точніше о 8", plans: [[/пробіжк/i, "25T08:00"]] },
  { text: "в субботу утром рынок с мамой, вернее в воскресенье утром", plans: [[/рынок/i, "27T09:00"]] },
  { text: "28 грудня о 10 техогляд на Окружній, ні, 29 грудня", plans: [[/техогляд/i, "29T10:00"]] },
  { text: "у суботу о 14 день народження Соні, у неділю о 10 батьки, ой, у понеділок", plans: [[/соні/i, "26T14:00"], [/батьки/i, "28T10:00"]] },
  { text: "завтра о 10 сказати Павлу що ні, в понеділок о 12 обід з Анею", plans: [[/павл/i, "25T10:00", "ask"], [/обід|ане/i, "28T12:00", "ask"]] },
  { text: "tomorrow call the vet at 9, at 11 meet the agent on Baker street, no, at 12", plans: [[/vet/i, "25T09:00"], [/agent/i, "25T12:00"]] },
  { text: "Завтра о 13 обід з Катею, потім о 15 манікюр. Ні, о 16.", plans: [[/кат/i, "25T13:00"], [/манікюр/i, "25T16:00"]] },
];

import type { Hard } from "./times-score";

/** The part of the day of a corrected hour, plans that are called off, a bare number after a word of correction. Written before the code was changed for them. */
export const FIFTH: Hard[] = [
  // The hour that takes the place of another keeps its part of the day
  { text: "У суботу о сьомій вечора концерт у філармонії. Ой ні, о дев'ятій.", plans: [[/концерт/i, "26T21:00"]] },
  { text: "завтра в восемь вечера созвон с Мишей, нет, в девять", plans: [[/созвон/i, "25T21:00"]] },
  { text: "dinner with the Browns on Saturday at 7 pm, no, eight", plans: [[/dinner/i, "26T20:00"]] },
  { text: "завтра о п'ятій ранку виїзд на риболовлю з братом, точніше о шостій", plans: [[/виїзд|риболов/i, "25T06:00"]] },
  { text: "в понедельник в два часа дня массаж, вернее в три", plans: [[/массаж/i, "28T15:00"]] },
  { text: "tomorrow at 6 in the morning run with Kate, sorry, at 7", plans: [[/run|kate/i, "25T07:00"]] },
  { text: "завтра о восьмій вечора подзвонити Насті, ні, о дев'ятій ранку", plans: [[/насті/i, "25T09:00"]] },
  // Called off
  { text: "я не піду в суботу на день народження о п'ятій", plans: [] },
  { text: "завтра не буде тренування о 19", plans: [] },
  { text: "совещание в понедельник в 10 отменили", plans: [] },
  { text: "the 3 pm call on Friday is cancelled", plans: [] },
  { text: "I'm not going to the party on Saturday at 8 pm", plans: [] },
  { text: "зустріч з вівторка перенесли на середу о 14:00", plans: [[/зустріч/i, "30T14:00", "ask"]] },
  { text: "No yoga on Tuesday, it moved to Thursday at 6 pm", plans: [[/yoga|moved/i, "31T18:00/24T18:00", "ask"]] },
  // Not called off
  { text: "завтра о 9 не забути паспорт", plans: [[/паспорт/i, "25T09:00"]] },
  { text: "не позже пяти завтра отправить договор", plans: [[/договор/i, "25T17:00/25", "ask"]] },
  { text: "don't forget to water the plants tomorrow at 8 am", plans: [[/plants/i, "25T08:00"]] },
  // A bare number that may be a day or an hour
  { text: "Стрижка 27 грудня о 15:00, ой 28", plans: [[/стрижк/i, "28T15:00/27T15:00", "ask"]] },
  { text: "встреча с юристом завтра в 10, нет 11", plans: [[/встреч/i, "25T11:00/25T10:00", "ask"]] },
  { text: "dentist on December 28 at 9 am, sorry 29", plans: [[/dentist/i, "29T09:00/28T09:00", "ask"]] },
];

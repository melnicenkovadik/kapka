import type { Hard } from "./times-score";

/** A correction that stands far from what it corrects: a lead, a length, a place or another person between them, a new sentence, another plan behind it. Written before the code was changed for them. */
export const THIRD: Hard[] = [
  // A lead between
  { text: "завтра о десятій ранку зустріч з Оленою на Подолі на годину нагадай за тридцять хвилин, ні не завтра а в суботу, і ще купить корм коту в понеділок ввечері", plans: [[/олен/i, "26T10:00", undefined, { lead: 30 }], [/корм/i, "28T19:00"]] },
  { text: "завтра в девять приём у юриста напомни за час, нет, не завтра, а в понедельник", plans: [[/юрист/i, "28T09:00", undefined, { lead: 60 }]] },
  { text: "tomorrow at ten meeting with Laura remind me fifteen minutes before, no, not tomorrow, on Monday", plans: [[/laura/i, "28T10:00", undefined, { lead: 15 }]] },
  { text: "у п'ятницю об 11 огляд квартири, нагадай за годину, ой, о дванадцятій", plans: [[/огляд/i, "25T12:00", undefined, { lead: 60 }]] },
  { text: "dentist on Tuesday at 9 am remind me an hour before, sorry, at 10 am", plans: [[/dentist/i, "29T10:00", undefined, { lead: 60 }]] },
  { text: "в субботу в 12 обед с Игорем напомни за полчаса, вернее в воскресенье в 13", plans: [[/обед/i, "27T13:00", undefined, { lead: 30 }]] },
  // A length between
  { text: "завтра о 15 співбесіда на півтори години, ні, о шістнадцятій", plans: [[/співбесід/i, "25T16:00", undefined, { minutes: 90 }]] },
  { text: "в понедельник в 11 созвон с банком на полчаса, точнее во вторник", plans: [[/созвон/i, "29T11:00", undefined, { minutes: 30 }]] },
  { text: "Wednesday at 2 pm workshop for two hours, I mean Thursday", plans: [[/workshop/i, "31T14:00", undefined, { minutes: 120 }]] },
  { text: "у неділю о 10 тренування на годину, ой ні, в суботу о 9", plans: [[/тренуван/i, "26T09:00", undefined, { minutes: 60 }]] },
  // A place and a person between
  { text: "завтра о 18 вечеря з батьками в ресторані біля оперного театру на Володимирській, ні, післязавтра", plans: [[/вечеря/i, "26T18:00"]] },
  { text: "в пятницу в 16 встреча с Сергеем Петровичем и его юристом в офисе на Крещатике, нет, в 17", plans: [[/сергеем/i, "25T17:00"]] },
  { text: "tomorrow at 3 pm coffee with Nina from the design team at the new place near the river, no wait, at 4 pm", plans: [[/coffee|nina/i, "25T16:00"]] },
  { text: "у вівторок о 9 рентген у поліклініці на вулиці Шевченка у доктора Коваля, точніше у середу", plans: [[/рентген/i, "30T09:00"]] },
  // A new sentence
  { text: "Завтра о 14:00 манікюр у Юлі. Ні, не завтра, а в понеділок.", plans: [[/манікюр/i, "28T14:00"]] },
  { text: "Завтра в 10 забрать документы у нотариуса. Нет, в 11.", plans: [[/документ/i, "25T11:00"]] },
  { text: "Call the insurance company tomorrow at 9 am. No, wait. On Monday.", plans: [[/insurance/i, "28T09:00"]] },
  { text: "У суботу о 12 екскурсія з дітьми. Ой, вибач, у неділю об 11.", plans: [[/екскурс/i, "27T11:00"]] },
  { text: "Meeting with the accountant on Tuesday at 11 am. Remind me 30 minutes before. Sorry, on Wednesday.", plans: [[/accountant/i, "30T11:00", undefined, { lead: 30 }]] },
  { text: "Завтра о 16 батьківські збори. Нагадай за годину. Ні, о 17.", plans: [[/збори/i, "25T17:00", undefined, { lead: 60 }]] },
  // Another plan behind the correction, or before the corrected one
  { text: "завтра о 8 аналізи, ні, о 9, і ще в суботу купити подарунок Марті", plans: [[/аналіз/i, "25T09:00"], [/март|подарун/i, "26"]] },
  { text: "в понедельник в 10 банк напомни за полчаса, нет, во вторник, и ещё завтра купить лампочки", plans: [[/банк/i, "29T10:00", undefined, { lead: 30 }], [/лампоч/i, "25"]] },
  { text: "on Friday at 5 pm pick up the cake, no, on Saturday, and on Monday at 9 am call the bank", plans: [[/cake/i, "26T17:00"], [/bank/i, "28T09:00"]] },
  { text: "у понеділок о 10 стоматолог, у вівторок о 12 перукар на годину, ні, о 13", plans: [[/стоматолог/i, "28T10:00"], [/перукар/i, "29T13:00", undefined, { minutes: 60 }]] },
  { text: "завтра о 9 планірка, о 13 обід з Романом на годину, ой, о 14", plans: [[/планірк/i, "25T09:00"], [/обід/i, "25T14:00", undefined, { minutes: 60 }]] },
  // Nobody can tell what is corrected: a question, never a tick and never a plan called "No"
  { text: "завтра о десятій подзвонити Вірі щодо тієї угоди з будинком на озері про яку ми говорили з адвокатом і братом минулого літа, ні, краще в понеділок", plans: [[/вірі/i, "28T10:00/25T10:00", "ask"]] },
  // "No" that corrects nothing
  { text: "Завтра о 10 нарада на годину. Ні, я не проти. У понеділок о 9 звіт.", plans: [[/нарад/i, "25T10:00", "ask"], [/звіт/i, "28T09:00", "ask"]] },
  { text: "tomorrow at 11 am dentist for an hour, there is no parking, on Monday at 9 am bus to Kyiv", plans: [[/dentist/i, "25T11:00", "ask"], [/bus|kyiv/i, "28T09:00", "ask"]] },
  // Several hours of one plan
  { text: "зустріч завтра о 10, а потім о 12, а потім о 15", plans: [[/зустріч/i, "25T10:00"], [/зустріч/i, "25T12:00", "ask"], [/зустріч/i, "25T15:00", "ask"]] },
  { text: "tomorrow call Mark at 9 am and then at 2 pm", plans: [[/mark/i, "25T09:00"], [/mark/i, "25T14:00", "ask"]] },
];

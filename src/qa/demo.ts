import { Asset } from "expo-asset";
import { write } from "@/db/client";
import { listFolders } from "@/db/folders";
import { addImage, createNote, setImageText, setTags, updateNote } from "@/db/notes";
import { createReminder } from "@/db/reminders";
import { createDefaultFolders } from "@/features/default-folders";
import { i18n, type PlainKey } from "@/i18n";
import { addDays, HOUR } from "@/lib/dates";
import type { Repeat } from "@/lib/types";
import { importMedia } from "@/services/files";
import { seedProgress } from "@/services/progress";
import { sampleIn } from "./samples";

type Text = readonly [en: string, uk: string];
type DemoPlan = { title: Text; day: number; hour?: number; repeat?: Repeat; done?: boolean };
type DemoNote = { title: Text; body: Text; folder: PlainKey; tags: Text; back: number; source: "voice" | "text" | "image" | "share"; pinned?: boolean; picture?: keyof typeof PICTURES; plans?: DemoPlan[] };

const PICTURES = {
  receipt: { module: require("@assets/demo/receipt.png") as number, width: 900, height: 1200, text: "HARDWARE STORE\nWhite paint 21.90\nBrush x2 7.80\nMasking tape 4.50\nTOTAL EUR 34.20\nThank you!" },
  board: { module: require("@assets/demo/board.png") as number, width: 1200, height: 900, text: "Launch plan\n1. Fix onboarding\n2. Record a demo video\n3. Send the build to testers" },
  chat: { module: require("@assets/demo/chat.png") as number, width: 780, height: 1690, text: "Maria\nAre we meeting on Friday?\nYes, at 18:30 as usual\nI will bring the cake" },
};

const NOTES: DemoNote[] = [
  { title: ["Groceries and a call to mom", "Покупки й дзвінок мамі"], body: ["Get these before work, the shop on the corner opens at nine.\n- [x] Milk\n- [ ] Rye bread\n- [ ] Dill\nAsk mom if she is bringing the big pot.", "Купити до роботи, крамниця на розі відчиняється о дев'ятій.\n- [x] Молоко\n- [ ] Житній хліб\n- [ ] Кріп\nСпитати маму, чи везе велику каструлю."], folder: "folderShopping", tags: ["home,family", "дім,родина"], back: 0.02, source: "voice",
    plans: [{ title: ["Buy rye bread and dill", "Купити житній хліб і кріп"], day: 1, hour: 9 }, { title: ["Call mom", "Подзвонити мамі"], day: 2, hour: 18 }] },
  { title: ["Gift ideas for Olena", "Ідеї подарунка для Олени"], body: ["Ceramic class, the blue scarf, a tram map of Lviv.", "Гончарний урок, синій шарф, мапа львівських трамваїв."], folder: "folderIdeas", tags: ["family,gifts", "родина,подарунки"], back: 0.06, source: "voice" },
  { title: ["Flat viewing, Podil", "Огляд квартири, Поділ"], body: ["Third floor, no lift, great light. The kitchen needs new paint.", "Третій поверх, без ліфта, багато світла. Кухню треба перефарбувати."], folder: "folderPersonal", tags: ["flat", "квартира"], back: 0.1, source: "text", plans: [{ title: ["Call the landlord", "Подзвонити власнику"], day: -1, hour: 12 }] },
  { title: ["Wi-Fi and door codes", "Wi-Fi і коди дверей"], body: ["Office 4417, garage 0926", "Офіс 4417, гараж 0926"], folder: "folderPersonal", tags: ["codes", "коди"], back: 9, source: "text", pinned: true },
  { title: ["Receipt, hardware store", "Чек із будівельного"], body: ["Paint, two brushes, tape.", "Фарба, дві щітки, стрічка."], folder: "folderShopping", tags: ["budget,repair", "бюджет,ремонт"], back: 1, source: "image", picture: "receipt" },
  { title: ["How to prune an apple tree", "Як обрізати яблуню"], body: ["https://example.com/apple-tree\nLate winter, dry day, start with the dead branches.", "https://example.com/apple-tree\nНаприкінці зими, сухого дня, почати із сухих гілок."], folder: "folderIdeas", tags: ["garden", "сад"], back: 1.2, source: "share" },
  { title: ["Launch plan from the board", "План запуску з дошки"], body: ["Photo after the meeting with design.", "Фото після зустрічі з дизайнерами."], folder: "folderWork", tags: ["launch", "запуск"], back: 3, source: "image", picture: "board", plans: [{ title: ["Send Q1 budget to Maria", "Надіслати Марії бюджет"], day: 0, hour: 21 }] },
  { title: ["Chat with Maria about Friday", "Чат із Марією про п'ятницю"], body: ["", ""], folder: "folderPersonal", tags: ["friends", "друзі"], back: 5, source: "image", picture: "chat", plans: [{ title: ["Pick up the cake", "Забрати торт"], day: 0, hour: 22 }] },
  { title: ["Book list for winter", "Книжки на зиму"], body: ["- [x] The Shadow of the Wind\n- [ ] Piranesi\n- [ ] Tiger Trappers", "- [x] Тінь вітру\n- [ ] Піранезі\n- [ ] Тигролови"], folder: "folderIdeas", tags: ["books", "книжки"], back: 6, source: "text" },
  { title: ["Standup notes", "Нотатки зі стендапу"], body: ["Maria finishes the icons by Thursday. I take the release notes.", "Марія закінчить іконки до четверга. Я беру опис релізу."], folder: "folderWork", tags: ["team", "команда"], back: 7, source: "voice", plans: [{ title: ["Weekly review", "Тижневий огляд"], day: 3, hour: 10, repeat: "weekly" }] },
  { title: ["Pancake recipe", "Рецепт млинців"], body: ["Two eggs, half a liter of milk, 200 g of flour, a pinch of salt. Let it rest for 20 minutes.", "Два яйця, пів літра молока, 200 г борошна, дрібка солі. Дати постояти 20 хвилин."], folder: "folderPersonal", tags: ["recipes", "рецепти"], back: 12, source: "voice" },
  { title: ["Passport office", "Паспортний стіл"], body: ["Bring two photos and the old passport. Open until 17:00.", "Взяти два фото й старий паспорт. Працюють до 17:00."], folder: "folderTodo", tags: ["documents", "документи"], back: 14, source: "text", plans: [{ title: ["Renew the passport", "Поновити паспорт"], day: 8 }, { title: ["Print two photos", "Надрукувати два фото"], day: 0, done: true }] },
];
const PLANS: DemoPlan[] = [
  { title: ["Water the plants", "Полити квіти"], day: 0, hour: 8, done: true }, { title: ["Take vitamins", "Випити вітаміни"], day: 1, hour: 8, repeat: "daily" },
  { title: ["Pay for the internet", "Оплатити інтернет"], day: 5, repeat: "monthly" }, { title: ["Find the old photo album", "Знайти старий фотоальбом"], day: Infinity },
];

/** Fills the app with a lived-in week. Adds, never replaces. Returns the number of notes. */
export const addDemoData = async (): Promise<number> => {
  const { t, lang } = i18n();
  const pick = (text: Text): string => sampleIn(lang, text[0], text[1]);
  createDefaultFolders();
  const files = new Map<string, string>();
  for (const [name, { module }] of Object.entries(PICTURES)) {
    const asset = await Asset.fromModule(module).downloadAsync();
    files.set(name, importMedia(asset.localUri ?? asset.uri, "png"));
  }
  const folders = new Map(listFolders().map((folder) => [folder.name, folder.id]));
  const now = Date.now();
  const add = (plan: DemoPlan, noteId: string | null) => {
    const at = Number.isFinite(plan.day) ? addDays(now, plan.day).setHours(plan.hour ?? 0, 0, 0, 0) : null;
    createReminder({ noteId, kind: at === null ? "task" : "reminder", title: pick(plan.title), dueAt: at, allDay: plan.hour === undefined, repeat: plan.repeat ?? null, doneAt: plan.done === true ? now - HOUR : null });
  };
  write(() => {
    NOTES.forEach((note) => {
      const id = createNote({ title: pick(note.title), body: pick(note.body), source: note.source, folderId: folders.get(t(note.folder)) ?? null, createdAt: Math.round(now - note.back * 86_400_000) });
      setTags(id, pick(note.tags).split(","));
      updateNote(id, { pinned: note.pinned ?? false, sortState: "sorted", engine: "heuristic" });
      if (note.picture !== undefined) {
        const { width, height, text } = PICTURES[note.picture];
        setImageText(addImage({ noteId: id, file: files.get(note.picture) ?? "", width, height }), id, text);
      }
      note.plans?.forEach((plan) => add(plan, id));
    });
    PLANS.forEach((plan) => add(plan, null));
  });
  seedProgress(12, 160);
  return NOTES.length;
};

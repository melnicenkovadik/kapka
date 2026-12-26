import { createFolder, deleteFolder, listFolders } from "@/db/folders";
import { write } from "@/db/client";
import { createNote, listNotes, purgeNotes, setTags, updateNote } from "@/db/notes";
import { createReminder, deleteReminder, listAllReminders } from "@/db/reminders";
import { i18n } from "@/i18n";
import { addDays, HOUR } from "@/lib/dates";
import { FOLDERS, LOOSE, type FilmNote, type Text } from "./film-notes";
import { sampleIn } from "./samples";
import { seedProgress } from "@/services/progress";
import { dropTidy } from "@/services/tidy";

/** They go round the four days one by one; `on` names the day. The third day is a full one, for the picture of the plan. */
const PLANS: { title: Text; hour: number; on?: number; minutes?: number; place?: Text; repeat?: "weekly" }[] = [
  { title: ["Полити квіти", "Water the plants"], hour: 9 }, { title: ["Забрати посилку", "Pick up the parcel"], hour: 17 }, { title: ["Оплатити інтернет", "Pay for the internet"], hour: 12 },
  { title: ["Прогулянка з Тарасом", "Walk with Taras"], hour: 11 }, { title: ["Здати книжки", "Return the books"], hour: 16 }, { title: ["Вечеря з батьками", "Dinner with parents"], hour: 19 },
  { on: 2, title: ["Зустріч із дизайном", "Meeting with design"], hour: 10, minutes: 30 }, { on: 2, title: ["Надіслати Марії бюджет", "Send the budget to Maria"], hour: 15 },
  { on: 2, title: ["Огляд квартири", "Flat viewing"], hour: 17, minutes: 60, place: ["Поділ", "Podil"] }, { on: 2, title: ["Йога", "Yoga"], hour: 19, repeat: "weekly" },
];
/** Tomorrow, the next Friday and the next Monday stay empty for what is dictated in the video. */
export const filmDays = (now: Date): number[] => {
  const free = [1, ...[5, 1].map((day) => ((day - now.getDay() + 6) % 7) + 1)];
  return Array.from({ length: 12 }, (_, index) => index + 2).filter((day) => !free.includes(day)).slice(0, 4);
};

/** Throws away everything in the app and fills it for the camera. The page offers it in the simulator only. */
export const fillForFilm = (): number =>
  write(() => {
    const pick = (text: Text): string => sampleIn(i18n().lang, text[1], text[0]);
    listAllReminders().forEach(({ id }) => deleteReminder(id));
    purgeNotes([...listNotes({ limit: 100_000 }), ...listNotes({ limit: 100_000, trash: true })].map(({ id }) => id));
    listFolders().forEach(({ id }) => deleteFolder(id));
    dropTidy();
    const now = Date.now();
    let age = 0;
    const add = (folderId: string | null) => ([title, body, tag]: FilmNote) => {
      age += 1;
      const id = createNote({ title: pick(title), body: pick(body), source: age % 3 === 0 ? "text" : "voice", folderId, createdAt: now - age * 7 * HOUR });
      if (tag !== null) setTags(id, [pick(tag)]);
      updateNote(id, { sortState: "sorted", engine: "heuristic" });
    };
    const folders = FOLDERS.map(({ name, icon, color, notes }) => ({ id: createFolder({ name: pick(name), icon, color }), notes }));
    // The newest are what Home shows first: a recipe, a meeting, books.
    const order = [0, 1, 2].flatMap((at) => { const { id, notes } = folders[at] ?? {}; return id === undefined || notes?.[0] === undefined ? [] : [{ id, note: notes[0] }]; });
    [order[0], order[2], order[1]].forEach((one) => { if (one !== undefined) add(one.id)(one.note); });
    LOOSE.forEach(add(null));
    folders.forEach(({ id, notes }, at) => notes.slice(at < 3 ? 1 : 0).forEach(add(id)));
    const days = filmDays(new Date(now));
    PLANS.forEach(({ title, hour, on, minutes, place, repeat }, at) => createReminder({
      noteId: null, kind: minutes === undefined ? "reminder" : "event", title: pick(title), dueAt: addDays(now, days[on ?? at % days.length] ?? 2).setHours(hour, 0, 0, 0), allDay: false,
      repeat: repeat ?? null, ...(minutes === undefined ? {} : { minutes }), ...(place === undefined ? {} : { place: pick(place) }),
    }));
    // Enough points for the sprout, which every picture shows.
    seedProgress(12, 450);
    return age;
  });

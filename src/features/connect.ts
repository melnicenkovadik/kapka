import { updateSettings } from "@/db/settings";
import { i18n } from "@/i18n";
import { askReminders } from "@/services/apple-reminders";
import { askCalendar } from "@/services/calendar";
import { awardFirstUse } from "@/services/progress";
import { syncNow, syncProblem } from "@/services/sync";
import { toast } from "@/ui/toast";

/** False when iOS refused, and then only its Settings can change it. `isQuiet`: the screen itself shows that it is done. */
export const connectCalendar = async (isQuiet = false): Promise<boolean> => {
  if (!(await askCalendar()).granted) return false;
  updateSettings({ calendarSync: true });
  awardFirstUse("calendar");
  await syncNow();
  if (!isQuiet) toast(i18n().t(syncProblem("calendar") === null ? "calendarReady" : "failed"));
  return true;
};
export const connectReminders = async (isQuiet = false): Promise<boolean> => {
  if (!(await askReminders())) return false;
  updateSettings({ remindersSync: true });
  await syncNow();
  if (!isQuiet) toast(i18n().t(syncProblem("appleReminders") === null ? "remindersReady" : "failed"));
  return true;
};

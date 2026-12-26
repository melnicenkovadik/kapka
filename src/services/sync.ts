import { Platform } from "react-native";
import { subscribe } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { getSettings } from "@/db/settings";
import { syncWidgets } from "@/widgets/sync-widgets";
import { syncAppleReminders } from "./apple-reminders";
import { syncCalendar } from "./calendar";
import { syncNotifications } from "./notifications";

const DELAY_MS = 500;
type Part = "appleReminders" | "notifications" | "calendar" | "widgets";
const parts: Record<Part, () => Promise<void>> = {
  // Before notifications: they stay silent only while this one works.
  appleReminders: async () => { if (getSettings().remindersSync) await syncAppleReminders(); },
  notifications: syncNotifications,
  calendar: async () => { if (getSettings().calendarSync) await syncCalendar(); },
  widgets: async () => { if (Platform.OS === "ios") await syncWidgets(); },
};

/** The last reason a part failed, shown in its settings screen. */
export const syncProblem = (part: Part): string | null => kvGet(`problem:${part}`);

let running: Promise<void> | null = null;
let isDirty = false;
const runAll = async (): Promise<void> => {
  do {
    isDirty = false;
    // One broken part (no calendar access, say) must not stop the others.
    for (const [part, sync] of Object.entries(parts)) {
      try {
        await sync();
        kvDelete(`problem:${part}`);
      } catch (error) {
        console.warn(`sync ${part}`, error);
        kvSet(`problem:${part}`, error instanceof Error ? error.message : String(error));
      }
    }
  } while (isDirty);
};
export const syncNow = (): Promise<void> => {
  if (running !== null) {
    isDirty = true;
    return running;
  }
  running = runAll().finally(() => { running = null; });
  return running;
};

/** Keeps notifications, the calendar and widgets in step with the database, whoever changed it. */
export const startSync = (): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const plan = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), DELAY_MS);
  };
  plan();
  const stop = subscribe(plan);
  return () => {
    clearTimeout(timer);
    stop();
  };
};

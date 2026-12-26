import * as Haptics from "expo-haptics";
import { write } from "@/db/client";
import { effectiveTime, getReminder, isOverdue, markDone, markOpen, moveToTomorrow, snoozeReminder, type Reminder } from "@/db/reminders";
import { getSettings } from "@/db/settings";
import { i18n } from "@/i18n";
import { HOUR } from "@/lib/dates";
import { toast } from "@/ui/toast";
import { awardDone } from "./progress";

export const tap = (): void => {
  if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};
export const cheer = (): void => {
  if (getSettings().haptics) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
};

/** One place for "done": screens, notification buttons and widgets all behave the same. */
export const finish = (item: Reminder, now: number = Date.now()): void =>
  write(() => {
    markDone(item, now);
    if (item.isExample) return;
    // A repeating item pays once per date, a single one only once, however often it is ticked.
    awardDone(`${item.id}:${item.repeat === null ? "" : item.dueAt}`, item.dueAt !== null && !isOverdue(item, now - HOUR));
  });
export const toggle = (item: Reminder): void => {
  cheer();
  if (item.doneAt !== null) return markOpen(item.id);
  finish(item);
  // A ticked plan leaves most lists at once, so the way back has to be right here.
  const { t } = i18n();
  if (item.repeat === null) toast(t("done"), t("undo"), () => markOpen(item.id));
};

/** An hour later than now or than the plan itself, whichever comes last: tomorrow's plan must not jump to tonight. */
export const snoozeHour = (item: Reminder): number => {
  const time = effectiveTime(item) ?? 0;
  // An all-day plan speaks up at the hour from the settings, not at midnight.
  const due = item.allDay && item.snoozedUntil === null ? new Date(time).setHours(getSettings().allDayHour, 0, 0, 0) : time;
  const at = Math.max(Date.now(), due) + HOUR;
  snoozeReminder(item.id, at);
  return at;
};

export const PLAN_ACTIONS = { done: "done", snooze: "snooze", tomorrow: "tomorrow" } as const;
export const runPlanAction = (action: string, reminderId: string): void => {
  const item = getReminder(reminderId);
  if (item === null || item.doneAt !== null) return;
  if (action === PLAN_ACTIONS.done) finish(item);
  if (action === PLAN_ACTIONS.snooze) snoozeHour(item);
  if (action === PLAN_ACTIONS.tomorrow) moveToTomorrow(item, Date.now());
};

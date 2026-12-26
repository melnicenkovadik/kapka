import * as Notifications from "expo-notifications";
import { effectiveTime, listOpen, type Reminder } from "@/db/reminders";
import { getSettings } from "@/db/settings";
import { i18n } from "@/i18n";
import { addDays, nextOccurrence, occurrencesBetween, startOfDay } from "@/lib/dates";
import { proTrialEnd } from "@/lib/plans";
import type { Repeat } from "@/lib/types";
import { getPlans } from "./entitlement";
import { hasPhoneModels } from "./phone-fit";
import { PLAN_ACTIONS, runPlanAction } from "./plans";
import { appleRings } from "./apple-reminders";

const CATEGORY = "plan";
/** iOS keeps at most 64 waiting notifications per app. */
const MAX_SCHEDULED = 60;
const HORIZON_DAYS = 60;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export const notificationsAllowed = async (): Promise<boolean> => (await Notifications.getPermissionsAsync()).granted;
/** False with `canAskAgain: false` means only iOS Settings can change it. */
export const askNotifications = async (): Promise<{ granted: boolean; canAskAgain: boolean }> => {
  const { granted, canAskAgain } = await Notifications.requestPermissionsAsync();
  return { granted, canAskAgain };
};

const NEWS = "news";
type Planned = { id: string; at: number; title: string; body: string; reminderId: string | null };

/** A repeat may start or come round later than the horizon, and its nearest time has to be waiting too. */
const nextTime = ({ dueAt, anchorDay }: Reminder, repeat: Repeat, after: number): number =>
  dueAt === null ? 0 : dueAt > after ? dueAt : nextOccurrence(dueAt, repeat, after, anchorDay);
const timesOf = (item: Reminder, now: number, allDayHour: number): number[] => {
  const due = effectiveTime(item);
  if (due === null) return [];
  // Only repeats need an end; a single plan may be a year away.
  const until = item.repeat === null ? Infinity : Math.max(addDays(now, HORIZON_DAYS).getTime(), nextTime(item, item.repeat, now + item.lead * 60_000) + 1);
  const first = item.snoozedUntil !== null ? [item.snoozedUntil] : [];
  const regular = item.dueAt === null ? [] : occurrencesBetween(item.dueAt, item.repeat, item.repeat === null ? item.dueAt : startOfDay(now).getTime(), until, item.anchorDay)
    .filter((at) => item.snoozedUntil === null || (item.repeat !== null && at > item.snoozedUntil))
    .map((at) => (item.allDay ? new Date(at).setHours(allDayHour, 0, 0, 0) : at - item.lead * 60_000));
  return [...first, ...regular].filter((at) => at > now);
};

const plan = (now: number, isAppleRinging: boolean): Planned[] => {
  const { allDayHour, morningDigest } = getSettings();
  const { t, time } = i18n();
  const open = listOpen().filter((item) => !item.isExample);
  const items = open.flatMap((item) => timesOf(item, now, allDayHour)
    // Apple Reminders cannot snooze one time of a repeating plan, so Kapka still rings for that.
    .filter((at) => !isAppleRinging || item.kind === "event" || (item.repeat !== null && at === item.snoozedUntil)).map((at): Planned => ({
    id: `${item.id}:${at}`, at, title: item.title, body: item.allDay && item.snoozedUntil === null ? t("notifyAllDay") : t("notifyAt", { time: time(at + (at === item.snoozedUntil ? 0 : item.lead * 60_000)) }), reminderId: item.id,
  })));
  const digests = morningDigest ? Array.from({ length: 7 }, (_, index): Planned | null => {
    const day = addDays(startOfDay(now), index);
    const today = open.flatMap((item) => { const first = timesOf(item, day.getTime() - 1, allDayHour).filter((at) => at < addDays(day, 1).getTime()).sort((a, b) => a - b)[0]; return first === undefined ? [] : [{ title: item.title, at: first }]; }).sort((a, b) => a.at - b.at);
    const at = new Date(day).setHours(allDayHour, 0, 0, 0);
    return today[0] === undefined || at <= now ? null : { id: `digest:${at}`, at, title: t("digestTitle", { n: today.length }), body: t("digestBody", { title: (today.find((item) => item.at >= at) ?? today[0]).title }), reminderId: null };
  }).filter((item) => item !== null) : [];
  const plans = getPlans();
  // "Turn it back on" is no news where Kapka Pro is not sold.
  const trialEnd = !hasPhoneModels || plans.pro || plans.period !== null ? null : proTrialEnd(plans, now);
  const trial: Planned[] = trialEnd === null ? [] : [{ id: `${NEWS}:trial`, at: trialEnd, title: t("trialOverTitle"), body: t("trialOverText"), reminderId: null }];
  // The next time of every plan comes before the repeats of any: a daily one alone would fill all the places.
  const seen = new Set<string>();
  const ranked = [...items, ...digests, ...trial].sort((a, b) => a.at - b.at).map((item) => {
    const key = item.reminderId ?? item.id;
    const isRepeat = seen.has(key);
    seen.add(key);
    return { item, isRepeat };
  });
  return ranked.sort((a, b) => Number(a.isRepeat) - Number(b.isRepeat) || a.item.at - b.item.at).slice(0, MAX_SCHEDULED).map(({ item }) => item).sort((a, b) => a.at - b.at);
};

let last = "";
/** Replaces everything that waits with what the plans say now. */
export const syncNotifications = async (): Promise<void> => {
  const enabled = getSettings().notifications && (await notificationsAllowed());
  const planned = enabled ? plan(Date.now(), await appleRings()) : [];
  const { t, lang } = i18n();
  const signature = JSON.stringify([lang, planned]);
  if (signature === last) return;
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: PLAN_ACTIONS.done, buttonTitle: t("done"), options: { opensAppToForeground: false } },
    { identifier: PLAN_ACTIONS.snooze, buttonTitle: t("laterHour"), options: { opensAppToForeground: false } },
    { identifier: PLAN_ACTIONS.tomorrow, buttonTitle: t("tomorrow"), options: { opensAppToForeground: false } },
  ]);
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Promise.all(planned.map(({ id, at, title, body, reminderId }) => Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, sound: "default", data: { reminderId }, ...(reminderId === null ? {} : { categoryIdentifier: CATEGORY }) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  })));
  last = signature;
};

let handled = "";
/** Runs the buttons; opening is left to the caller. */
export const listenNotifications = (open: (reminderId: string | null) => void): (() => void) => {
  const handle = (response: Notifications.NotificationResponse) => {
    const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
    if (key === handled) return;
    handled = key;
    // News only opens the app.
    if (response.notification.request.identifier.startsWith(NEWS)) return;
    const id = response.notification.request.content.data?.reminderId;
    const reminderId = typeof id === "string" ? id : null;
    if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) open(reminderId);
    else if (reminderId !== null) runPlanAction(response.actionIdentifier, reminderId);
  };
  const initial = Notifications.getLastNotificationResponse();
  if (initial !== null) {
    handle(initial);
    Notifications.clearLastNotificationResponse();
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    handle(response);
    Notifications.clearLastNotificationResponse();
  });
  return () => subscription.remove();
};

/** Only when the person is not looking at the app and has allowed notifications. */
export const notifyNow = async (title: string, body: string): Promise<void> => {
  if (await notificationsAllowed()) await Notifications.scheduleNotificationAsync({ identifier: NEWS, content: { title, body, sound: true }, trigger: null });
};

export const sendTestNotification = async (): Promise<void> => {
  const { t } = i18n();
  await Notifications.scheduleNotificationAsync({
    content: { title: t("testTitle"), body: t("testBody"), sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3 },
  });
};

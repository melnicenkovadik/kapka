import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { createReminder, deleteReminder, snoozeReminder, type Reminder } from "@/db/reminders";
import { i18n, useI18n } from "@/i18n";
import { addDays, HOUR, startOfDay } from "@/lib/dates";
import { toggle } from "@/services/plans";
import { List, Row } from "@/ui/kit";
import { SwipeRow, type SwipeAction } from "@/ui/swipe-row";
import { toast } from "@/ui/toast";
import { Panel } from "./choose-folder";

export const removePlan = (item: Reminder): void => {
  deleteReminder(item.id);
  const { t } = i18n();
  toast(t(item.kind === "event" ? "eventDeleted" : "reminderDeleted"), t("undo"), () => {
    createReminder(item);
    if (item.snoozedUntil !== null) snoozeReminder(item.id, item.snoozedUntil);
  });
};

/** Moments that are already over are left out. */
const choices = (now: number) => ([
  { key: "laterHour", at: now + HOUR }, { key: "laterEvening", at: startOfDay(now).setHours(19) }, { key: "laterMorning", at: addDays(startOfDay(now), 1).setHours(9) },
] as const).filter(({ at }) => at > now);

/** The swipes of an open plan: right is done, left is later or delete. A full swipe to the right finishes it. */
export const PlanSwipes = ({ item, children }: { item: Reminder; children: ReactNode }) => {
  const { t, dayTime } = useI18n();
  const [asked, setAsked] = useState<number | null>(null);
  const isEvent = item.kind === "event";
  const remove: SwipeAction = { icon: "trash", label: t("delete"), color: "danger", run: () => removePlan(item) };
  if (item.doneAt !== null) return <SwipeRow left={[]} right={[remove]}>{children}</SwipeRow>;
  const move = (at: number) => { snoozeReminder(item.id, at); setAsked(null); toast(t("snoozedTo", { time: dayTime(at, false) })); };
  return (
    <>
      <SwipeRow
        full left={isEvent ? [] : [{ icon: "check", label: t("done"), color: "success", run: () => toggle(item) }]}
        right={[...(isEvent ? [] : [{ icon: "clock" as const, label: t("later"), color: "accent" as const, run: () => setAsked(Date.now()) }]), remove]}
      >{children}</SwipeRow>
      <Panel isOpen={asked !== null} title={item.title} onClose={() => setAsked(null)}>
        <List plain>
          {choices(asked ?? 0).map(({ key, at }) => <Row key={key} title={t(key)} value={dayTime(at, false)} onPress={() => move(at)} />)}
          <Row title={t("laterPick")} chevron onPress={() => { setAsked(null); router.push(`/reminder/${item.id}`); }} />
        </List>
      </Panel>
    </>
  );
};

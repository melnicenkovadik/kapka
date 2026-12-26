import { placeBeside } from "@/lib/place";
import { router } from "expo-router";
import { View } from "react-native";
import { effectiveTime, EVENT_MINUTES, isOverdue, isPast, type Reminder } from "@/db/reminders";
import { useI18n } from "@/i18n";
import { addDays, isSameDay } from "@/lib/dates";
import { toggle } from "@/services/plans";
import { Check, Row, Time } from "@/ui/kit";
import { Icon, Marked, Txt } from "@/ui/text";
import { PlanSwipes } from "./later";

/** What stands for the state of a plan: a tick, or a calendar, because an event is a fact and not a task. */
export const PlanBox = ({ item, now }: { item: Reminder; now: number }) => {
  const { t } = useI18n();
  const isDone = item.doneAt !== null;
  return item.kind === "event" ? <Icon name="calendar" color={isPast(item, now) ? "textMuted" : "accent"} /> : <Check isOn={isDone} onPress={() => toggle(item)} label={`${t(isDone ? "markOpen" : "markDone")}: ${item.title}`} />;
};

type Props = { item: Reminder; /** The clock on the left and the tick on the right, for one day of the plan. */ timed?: boolean; showDate?: boolean; query?: string; now: number; note?: string };
export const PlanRow = ({ item, timed = false, showDate = false, query = "", now, note }: Props) => {
  const { t, time, day, dayTime, when: shortDate, length } = useI18n();
  const at = effectiveTime(item);
  const late = isOverdue(item, now);
  const isDone = item.doneAt !== null;
  const isEvent = item.kind === "event";
  const isOver = isPast(item, now);
  const box = <PlanBox item={item} now={now} />;
  const clock = at === null || (item.allDay && item.snoozedUntil === null) ? null : time(at);
  const when = isDone && item.doneAt !== null ? t("doneAt", { time: dayTime(item.doneAt, false) }) : at === null ? t("noDate") : dayTime(at, clock === null);
  // A list of today shows only the clock, and "18:00" alone reads as this evening.
  const missed = !late || showDate || timed || at === null || isSameDay(at, now) ? null : isSameDay(at, addDays(now, -1)) ? day(at).toLowerCase() : shortDate(at);
  const place = isEvent ? [clock === null ? null : length(item.minutes ?? EVENT_MINUTES), placeBeside(item.title, item.place)] : [];
  const parts = [late ? t("late") : null, missed, showDate ? when : null, ...place, item.repeat === null ? null : t(`repeat_${item.repeat}`), item.snoozedUntil !== null && !isDone ? t("snoozed") : null, isEvent ? null : (note ?? null)].filter((part) => part !== null);
  const clockColor = late ? "danger" : isOver ? "textMuted" : "text";
  return (
    <PlanSwipes item={item}>
      <Row
        hasButtons isMuted={isOver}
        lead={timed ? (clock === null ? <Txt v="caption" color="textMuted">{t("allDayShort")}</Txt> : <Time color={clockColor}>{clock}</Time>) : box}
        title={item.title} wrap={showDate && query === ""} isDone={isDone} label={[...(isEvent ? [t("event")] : []), item.title, ...(late ? [t("late")] : []), when].join(", ")}
        titleNode={query === "" ? undefined : <Marked text={item.title} query={query} weight="600" numberOfLines={1} style={{ lineHeight: 21 }} />}
        sub={parts.length === 0 ? undefined : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {item.repeat === null ? null : <Icon name="repeat" size={16} color="textMuted" />}
            <Txt color={late ? "danger" : "textMuted"} numberOfLines={1} style={{ fontSize: 14, lineHeight: 19, flexShrink: 1 }}>{parts.join(", ")}</Txt>
          </View>
        )}
        trail={timed ? box : showDate || clock === null ? undefined : <Time color={clockColor}>{clock}</Time>}
        onPress={() => router.push(`/reminder/${item.id}`)}
      />
    </PlanSwipes>
  );
};

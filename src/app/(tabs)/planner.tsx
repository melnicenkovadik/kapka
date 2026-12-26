import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { useLive } from "@/db/client";
import { effectiveTime, isOverdue, isPast, listDone, listOpen, type Reminder } from "@/db/reminders";
import { useBarInset } from "@/features/bars";
import { useFolderMap } from "@/features/note-row";
import { PlanRow } from "@/features/plan-row";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { addDays, addMonths, dayKey, isSameDay, monthGrid, occurrencesBetween, startOfDay } from "@/lib/dates";
import { useOutsideEvents } from "@/services/calendar";
import { getNote } from "@/db/notes";
import { useTheme } from "@/theme/theme";
import { Cell, Chip, Chips, Empty, IconButton, List, Row, Screen, Section, Time, TopBar } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";

type View4 = "day" | "upcoming" | "overdue" | "done";
type Occurrence = { key: string; item: Reminder; at: number };

/** Repeating plans show up on every date they fall on, but can be ticked only on the nearest one. */
const occurrences = (open: Reminder[], from: number, to: number): Occurrence[] =>
  open.flatMap((item) => {
    const first = effectiveTime(item);
    if (first === null || item.dueAt === null) return [];
    const later = item.repeat === null ? [] : occurrencesBetween(item.dueAt, item.repeat, Math.max(from, item.dueAt + 1), to, item.anchorDay);
    return [...new Set([...(first >= from && first < to ? [first] : []), ...later])].map((at) => ({ key: `${item.id}:${at}`, item: at === first ? item : { ...item, dueAt: at, snoozedUntil: null }, at }));
  }).sort((a, b) => a.at - b.at);

export default function Planner() {
  const { t, month, weekday, day, dayMonth, time, length, firstDay } = useI18n();
  const { c, r } = useTheme();
  const paddingBottom = useBarInset();
  const now = useNow();
  // "Today" from a widget or a quick action carries a fresh stamp, so it works even when the planner is already open.
  const { stamp, day: asked } = useLocalSearchParams<{ stamp?: string; day?: string }>();
  const [seen, setSeen] = useState(stamp);
  const [view, setView] = useState<View4>("day");
  const [selected, setSelected] = useState(() => startOfDay(asked === undefined ? Date.now() : Number(asked)).getTime());
  const [shown, setShown] = useState(selected);
  const goTo = (at: number) => {
    const start = startOfDay(at).getTime();
    setSelected(start);
    setShown(start);
    setView("day");
  };
  const goToday = () => goTo(now);
  if (stamp !== seen) {
    setSeen(stamp);
    goTo(asked === undefined ? now : Number(asked));
  }
  const open = useLive(listOpen);
  const done = useLive(listDone);
  const folders = useFolderMap();
  const events = useOutsideEvents(selected);
  const folderOf = (item: Reminder): string | undefined => {
    const folderId = item.noteId === null ? null : (getNote(item.noteId)?.folderId ?? null);
    return folderId === null ? undefined : folders.get(folderId)?.name;
  };
  const grid = useMemo(() => monthGrid(new Date(shown), firstDay), [shown, firstDay]);
  const weeks = grid.slice(0, grid[35]?.getMonth() === new Date(shown).getMonth() ? 42 : 35);
  const dots = useMemo(() => {
    const first = grid[0]?.getTime() ?? 0;
    const counts = new Map<string, number>();
    // A plan of every day would put a dot on every day and hide the busy ones.
    [...occurrences(open.filter((item) => item.repeat !== "daily"), first, first + 43 * 86_400_000).map(({ at }) => at), ...done.map((item) => item.doneAt ?? 0)].forEach((at) => counts.set(dayKey(at), (counts.get(dayKey(at)) ?? 0) + 1));
    return counts;
  }, [open, done, grid]);

  const agenda = occurrences(open, selected, addDays(selected, 1).getTime());
  const doneThatDay = done.filter((item) => isSameDay(item.doneAt ?? 0, selected));
  const overdue = open.filter((item) => isOverdue(item, now));
  const upcoming = useMemo(() => {
    const horizon = addDays(startOfDay(now), 60).getTime();
    const soon = occurrences(open.map((item) => ({ ...item, repeat: null })), startOfDay(now).getTime(), horizon * 10).filter(({ item }) => !isOverdue(item, now) && !isPast(item, now));
    const rows: ({ key: string; title: string } | (Occurrence & { isFirst: boolean; isLast: boolean }))[] = [];
    soon.forEach((row, index) => {
      const isFirst = index === 0 || !isSameDay(soon[index - 1]?.at ?? 0, row.at);
      if (isFirst) rows.push({ key: dayKey(row.at), title: day(row.at) });
      rows.push({ ...row, item: open.find((item) => item.id === row.item.id) ?? row.item, isFirst, isLast: !isSameDay(soon[index + 1]?.at ?? 0, row.at) });
    });
    const undated = open.filter((item) => effectiveTime(item) === null);
    if (undated.length > 0) rows.push({ key: "undated", title: t("noDate") });
    undated.forEach((item, index) => rows.push({ key: item.id, item, at: 0, isFirst: index === 0, isLast: index === undated.length - 1 }));
    return rows;
  }, [open, now, day, t]);

  const add = () => router.push({ pathname: "/quick-add", params: { day: String(selected) } });
  const calendar = (
    <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
      <View style={{ flexDirection: "row" }}>{grid.slice(0, 7).map((date) => <Txt key={date.getTime()} v="caption" color="textMuted" center style={{ flex: 1 }}>{weekday(date.getTime()).slice(0, 2)}</Txt>)}</View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {weeks.map((date) => {
          const at = date.getTime();
          const isOn = isSameDay(at, selected);
          const isToday = isSameDay(at, now);
          const isOut = date.getMonth() !== new Date(shown).getMonth();
          const count = dots.get(dayKey(at)) ?? 0;
          return (
            <Pressable key={at} onPress={() => { setSelected(at); setView("day"); if (isOut) setShown(at); }} accessibilityRole="button" accessibilityState={{ selected: isOn }}
              accessibilityLabel={`${dayMonth(at)}${count > 0 ? `, ${t("plansCount", { n: count })}` : ""}`}
              style={{ width: `${100 / 7}%`, height: 44, alignItems: "center", paddingTop: 6, borderRadius: r.md, backgroundColor: isOn ? c.mark : "transparent" }}>
              <Txt weight={isToday || isOn ? "700" : isOut ? "400" : "600"} tabular color={isOn ? "markText" : isToday ? "accent" : isOut ? "textFaint" : "text"}>{date.getDate()}</Txt>
              <View style={{ flexDirection: "row", gap: 3, position: "absolute", bottom: 5 }}>
                {Array.from({ length: Math.min(3, count) }, (_, index) => <View key={index} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isOn ? c.markText : c.accent2 }} />)}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
  return (
    <Screen>
      <TopBar title={month(shown)} right={(
        <>
          <Chip title={t("today")} onPress={goToday} />
          <IconButton icon="back" label={t("previousMonth")} onPress={() => setShown(addMonths(new Date(shown).setDate(1), -1).getTime())} />
          <IconButton icon="chevron" label={t("nextMonth")} onPress={() => setShown(addMonths(new Date(shown).setDate(1), 1).getTime())} />
        </>
      )} />
      {calendar}
      <Chips>
        <Chip title={t("oneDay")} isOn={view === "day"} onPress={() => setView("day")} />
        <Chip title={t("upcoming")} isOn={view === "upcoming"} onPress={() => setView("upcoming")} />
        <Chip title={t("overdue")} count={overdue.length > 0 ? overdue.length : undefined} isOn={view === "overdue"} onPress={() => setView("overdue")} />
        <Chip title={t("doneTab")} isOn={view === "done"} onPress={() => setView("done")} />
      </Chips>
      {view === "upcoming" ? (
        <FlatList data={upcoming} keyExtractor={(row) => row.key} contentContainerStyle={{ paddingBottom }}
          ListEmptyComponent={<Empty title={t("upcomingEmpty")} action={t("quickAdd")} onAction={add} />}
          renderItem={({ item: row }) => "title" in row ? <Section title={row.title} first={row.key === upcoming[0]?.key} /> : <Cell isFirst={row.isFirst} isLast={row.isLast} wide={row.at > 0}><PlanRow item={row.item} now={now} timed={row.at > 0} note={folderOf(row.item)} /></Cell>} />
      ) : view === "day" ? (
        <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom }}>
          <Pressable onPress={add} accessibilityRole="button" accessibilityLabel={t("quickAdd")} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 50, marginHorizontal: 16, marginBottom: 14, paddingHorizontal: 16, borderRadius: r.md, backgroundColor: c.surfaceAlt }}>
            <Icon name="plus" color="textMuted" /><Txt color="textMuted">{t("quickExample")}</Txt>
          </Pressable>
          {agenda.length + events.length + doneThatDay.length === 0
            ? <Empty title={t("dayFree")} />
            : (
              <List wide>
                {[
                  ...events.map((event) => ({ at: event.allDay ? 0 : event.start, node: <Row key={event.id + event.start} lead={event.allDay ? <Txt v="caption" color="textMuted">{t("allDayShort")}</Txt> : <Time color="textMuted">{time(event.start)}</Time>} title={event.title} isMuted={event.end <= now} sub={[...(event.allDay ? [] : [length(Math.round((event.end - event.start) / 60_000))]), t("appleCalendar")].join(", ")} trail={<Icon name="calendar" color={event.end <= now ? "textMuted" : "accent"} />} /> })),
                  ...agenda.map(({ key, item, at }) => ({ at: item.allDay ? 0 : at, node: <PlanRow key={key} item={item} now={now} timed note={folderOf(item)} /> })),
                  ...doneThatDay.map((item) => ({ at: Infinity, node: <PlanRow key={`done${item.id}`} item={item} now={now} timed /> })),
                ].sort((a, b) => a.at - b.at).map(({ node }) => node)}
              </List>
            )}
        </ScrollView>
      ) : (
        <FlatList data={view === "overdue" ? overdue : done} keyExtractor={(item) => item.id} contentContainerStyle={{ paddingTop: 6, paddingBottom }}
          ListEmptyComponent={view === "overdue" ? <Empty title={t("overdueEmpty")} /> : <Empty title={t("doneEmpty")} />}
          renderItem={({ item, index }) => <Cell isFirst={index === 0} isLast={index === (view === "overdue" ? overdue : done).length - 1}><PlanRow item={item} now={now} showDate note={folderOf(item)} /></Cell>} />
      )}
    </Screen>
  );
}

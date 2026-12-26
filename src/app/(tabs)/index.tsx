import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useLive } from "@/db/client";
import { listNotes, type NoteFilter } from "@/db/notes";
import { effectiveTime, listDone, listOpen, type Reminder } from "@/db/reminders";
import { AskAllLink } from "@/features/ask-all-link";
import { useBarInset } from "@/features/bars";
import { HomeCard } from "@/features/home-cards";
import { PlanSwipes } from "@/features/later";
import { NoteList } from "@/features/note-list";
import { PlanBox, PlanRow } from "@/features/plan-row";
import { useSlimeName } from "@/features/slime-name";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { addDays, isSameDay, startOfDay } from "@/lib/dates";
import { useProgress } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { Bar, Chip, Chips, Empty, IconButton, List, Screen, Section } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Txt, type IconName } from "@/ui/text";

type FilterId = "all" | "voice" | "text" | "image" | "reminders";
const FILTERS: { id: FilterId; icon?: IconName; filter: NoteFilter }[] = [
  { id: "all", filter: {} },
  { id: "voice", icon: "mic", filter: { source: "voice" } },
  { id: "text", icon: "text", filter: { source: "text" } },
  { id: "image", icon: "image", filter: { source: "image" } },
  { id: "reminders", icon: "bell", filter: { hasReminder: true } },
];
const done = () => listDone(30);
const openSlime = () => router.push("/slime");

const Head = () => {
  const { t, today } = useI18n();
  const name = useSlimeName();
  const { level, progress, mood } = useProgress();
  return (
    <Pressable onPress={openSlime} accessibilityRole="button" accessibilityLabel={`${today()}. ${name}, ${t("level", { n: level })}`} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 12, minHeight: 76, gap: 12 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt v="title" numberOfLines={1} adjustsFontSizeToFit>{today()}</Txt>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Txt v="label" color="textMuted">{t("level", { n: level })}</Txt>
          <View style={{ flex: 1 }}><Bar progress={progress} /></View>
        </View>
      </View>
      <Slime level={level} mood={mood} size={72} />
    </Pressable>
  );
};

const NextCard = ({ item, now }: { item: Reminder; now: number }) => {
  const { t, time, relative, day } = useI18n();
  const { style, c, r } = useTheme();
  const at = effectiveTime(item) ?? now;
  const open = () => router.push(`/reminder/${item.id}`);
  const isLate = at < now;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 8, borderRadius: r.lg, overflow: "hidden" }}>
      <PlanSwipes item={item}>
        <Pressable accessible={false} onPress={open} style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 74, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: c.accentSoft }}>
          <View accessible accessibilityRole="button" accessibilityLabel={`${t("next")}: ${item.title}, ${day(at)}, ${time(at)}`} onAccessibilityTap={open} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Txt v="title" tabular color={style === "b" ? "accent" : "text"}>{time(at)}</Txt>
            <View style={{ flex: 1 }}>
              <Txt weight="600" numberOfLines={2} style={{ lineHeight: 21 }}>{item.title}</Txt>
              <Txt color={isLate ? "danger" : "text"} style={{ fontSize: 15, lineHeight: 20 }}>{isLate ? `${t("late")}, ${relative(at, now)}` : isSameDay(at, now) ? relative(at, now) : day(at)}</Txt>
            </View>
          </View>
          <PlanBox item={item} now={now} />
        </Pressable>
      </PlanSwipes>
    </View>
  );
};

const Hello = () => {
  const { t } = useI18n();
  const { level, mood } = useProgress();
  const inset = useBarInset();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 40, paddingBottom: inset + 80 }}>
      <Slime level={level} mood={mood} size={220} onPoke={openSlime} />
      <Txt v="title" center>{t("helloLine")}</Txt>
    </View>
  );
};

export default function Home() {
  const { t, today: date } = useI18n();
  const now = useNow();
  const [active, setActive] = useState<FilterId>("all");
  const filter = FILTERS.find((item) => item.id === active)?.filter;
  const notes = useLive(useCallback(() => listNotes(filter), [filter]));
  const open = useLive(listOpen);
  const finished = useLive(done);
  const { doneToday, plannedToday } = useProgress();
  const end = addDays(startOfDay(now), 1).getTime();
  const timed = open.filter((item) => !item.allDay && effectiveTime(item) !== null);
  const next = timed.find((item) => (effectiveTime(item) ?? 0) >= now) ?? timed.find((item) => item.kind !== "event");
  // Yesterday's events are history, yesterday's reminders still wait.
  const plans = open.filter((item) => {
    const at = effectiveTime(item) ?? Infinity;
    return at < end && item.id !== next?.id && (item.kind !== "event" || at >= startOfDay(now).getTime());
  });
  const doneRows = finished.filter((item) => isSameDay(item.doneAt ?? 0, now)).slice(0, 3);
  if (active === "all" && notes.length === 0 && open.length === 0 && doneRows.length === 0) {
    return (
      <Screen>
        <View style={{ minHeight: 52, justifyContent: "center", paddingHorizontal: 16, paddingTop: 4 }}><Txt v="title" accessibilityRole="header">{date()}</Txt></View>
        <HomeCard />
        <Hello />
      </Screen>
    );
  }
  return (
    <Screen>
      <NoteList
        notes={notes}
        header={(
          <>
            <Head />
            {notes.length > 0 || active !== "all" ? <AskAllLink /> : null}
            <HomeCard />
            {next === undefined ? null : <NextCard item={next} now={now} />}
            {plans.length + doneRows.length === 0 ? null : (
              <>
                <Section title={t("today")} note={plannedToday > 0 ? t("ofTotal", { done: doneToday, total: plannedToday }) : undefined} />
                <List>{[...plans, ...doneRows].map((item) => <PlanRow key={item.id} item={item} now={now} />)}</List>
              </>
            )}
            <View style={{ height: 16 }} />
          </>
        )}
        bar={(
          <View style={{ paddingBottom: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 6, minHeight: 44 }}>
              <Txt v="heading" accessibilityRole="header" style={{ flex: 1 }}>{t("notes")}</Txt>
              <IconButton icon="search" label={t("search")} onPress={() => router.push("/search")} />
            </View>
            <Chips>{FILTERS.map(({ id, icon }) => <Chip key={id} icon={icon} title={t(`filter_${id}`)} isOn={active === id} onPress={() => setActive(id)} />)}</Chips>
          </View>
        )}
        empty={active === "all" ? <Empty title={t("inboxEmpty")} /> : <Empty title={t(`empty_${active}`)} action={t("showAllNotes")} onAction={() => setActive("all")} />}
      />
    </Screen>
  );
}

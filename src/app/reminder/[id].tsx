import DateTimePicker from "@react-native-community/datetimepicker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { undoBatch } from "@/db/mirror";
import { getNote } from "@/db/notes";
import { createReminder, getReminder, moveToTomorrow, updateReminder, type Reminder } from "@/db/reminders";
import { EventForm } from "@/features/event-form";
import { removePlan } from "@/features/later";
import { noteTitle } from "@/features/note-row";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { addDays, HOUR, startOfDay } from "@/lib/dates";
import { parseDate } from "@/lib/parse-date";
import { REPEATS } from "@/lib/types";
import { cheer, snoozeHour, toggle } from "@/services/plans";
import { awardFirstUse } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { Button, Chip, Chips, Empty, Field, IconButton, List, Mini, Row, Screen, TopBar } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { toast } from "@/ui/toast";

type When = Pick<Reminder, "dueAt" | "allDay" | "repeat">;
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const nextHour = (): number => new Date(Date.now() + HOUR).setMinutes(0, 0, 0);

const Form = ({ item, noteId, onSave }: { item: Reminder | null; noteId: string | null; onSave: () => void }) => {
  const lang = useI18n();
  const { t, dayTag, clockTag, dayTime } = lang;
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [title, setTitle] = useState(item?.title ?? "");
  const [start] = useState<When>(() => ({ dueAt: item === null ? nextHour() : item.dueAt, allDay: item?.allDay ?? false, repeat: item?.repeat ?? null }));
  const [chosen, setChosen] = useState<When | null>(null);
  const note = noteId === null ? null : getNote(noteId);
  const parsed = parseDate(title, new Date(now));
  const written: When | null = parsed.dueAt === null || parsed.rest === "" ? null : { dueAt: parsed.dueAt.getTime(), allDay: parsed.allDay, repeat: parsed.repeat };
  // WHY: "call mum tomorrow at 6" already names the time. It is followed until the person sets another one by hand.
  const followsText = item === null && chosen === null && written !== null;
  const { dueAt, allDay, repeat } = chosen ?? (followsText ? written : start);
  const change = (part: Partial<When>) => setChosen({ dueAt, allDay, repeat, ...part });
  const isDone = item !== null && item.doneAt !== null;
  const save = () => {
    const input = { title: followsText ? sentence(parsed.rest) : title, kind: dueAt === null ? "task" as const : "reminder" as const, dueAt: dueAt === null ? null : allDay ? startOfDay(dueAt).getTime() : dueAt, allDay, repeat, noteId };
    if (item === null) createReminder(input);
    else updateReminder(item.id, input);
    onSave();
    if (repeat !== null) awardFirstUse("repeat");
    cheer();
    router.back();
  };
  const remove = () => {
    if (item === null) return;
    router.back();
    removePlan(item);
  };
  const toEvent = (plan: Reminder) => () => {
    updateReminder(plan.id, { ...plan, kind: "event", dueAt: dueAt ?? nextHour(), allDay: dueAt !== null && allDay, lead: undefined });
    router.back();
    toast(t("nowEvent"), t("undo"), () => updateReminder(plan.id, plan));
  };
  const quick = [
    { key: "today", at: startOfDay(now) }, { key: "tomorrow", at: addDays(startOfDay(now), 1) }, { key: "nextWeek", at: addDays(startOfDay(now), 7) },
  ] as const;
  const pick = (day: Date) => {
    const time = new Date(dueAt ?? new Date().setHours(9, 0, 0, 0));
    change({ dueAt: new Date(day).setHours(time.getHours(), time.getMinutes(), 0, 0), allDay: allDay || dueAt === null });
  };
  return (
    <Screen sheet>
      <TopBar close title={t(item === null ? "newReminder" : "reminder")} right={item === null ? undefined : <IconButton icon="trash" color="danger" label={t("delete")} onPress={remove} />} />
      {/* WHY: an iOS sheet starts one status bar lower than the screen, and the component cannot measure that itself. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={Platform.OS === "ios" ? insets.top - Math.max(insets.bottom - 8, 0) : 0} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 16 }}>
          <Field value={title} onChangeText={setTitle} placeholder={t("whatToRemind")} autoFocus={item === null} multiline submitBehavior="blurAndSubmit" maxLength={300} style={{ paddingHorizontal: 16 }} />
          {written === null || followsText || written.dueAt === null ? null : (
            <View style={{ paddingHorizontal: 16, flexDirection: "row" }}>
              <Chip icon="clock" title={t("useDate", { time: dayTime(written.dueAt, written.allDay) })} onPress={() => { setTitle(sentence(parsed.rest)); setChosen(written); }} />
            </View>
          )}
          <Chips>
            {quick.map(({ key, at }) => <Chip key={key} title={t(key)} isOn={dueAt !== null && startOfDay(dueAt).getTime() === at.getTime()} onPress={() => pick(at)} />)}
            <Chip title={t("noDate")} isOn={dueAt === null} onPress={() => change({ dueAt: null, repeat: null })} />
          </Chips>
          {dueAt === null ? null : (
            <>
              <List>
                <Row hasButtons icon="calendar" title={t("date")} trail={<DateTimePicker value={new Date(dueAt)} mode="date" display="compact" locale={dayTag} themeVariant={dark ? "dark" : "light"} accentColor={c.accent} onValueChange={(_, date) => pick(date)} />} />
                <Row icon="clock" title={t("allDay")} isOn={allDay} onPress={() => change({ allDay: !allDay })} />
                {allDay ? null : <Row hasButtons icon="bell" title={t("time")} trail={<DateTimePicker value={new Date(dueAt)} mode="time" display="compact" locale={clockTag} themeVariant={dark ? "dark" : "light"} accentColor={c.accent} onValueChange={(_, date) => change({ dueAt: new Date(dueAt).setHours(date.getHours(), date.getMinutes(), 0, 0) })} />} />}
              </List>
              <View style={{ gap: 6 }}>
                <Txt v="label" color="textMuted" style={{ paddingHorizontal: 16 }}>{t("repeat")}</Txt>
                <Chips wrap>
                  <Chip title={t("repeat_none")} isOn={repeat === null} onPress={() => change({ repeat: null })} />
                  {REPEATS.map((value) => <Chip key={value} title={t(`repeat_${value}`)} isOn={repeat === value} onPress={() => change({ repeat: value })} />)}
                </Chips>
              </View>
              {!allDay && dueAt < now && !isDone ? <Txt v="caption" color="danger" style={{ paddingHorizontal: 16 }}>{t("timePassed")}</Txt> : null}
            </>
          )}
          {note === null ? null : <List><Row icon="link" title={noteTitle(note, lang)} sub={t("fromNote")} chevron onPress={() => { router.back(); router.push(`/note/${note.id}`); }} /></List>}
          {item === null || isDone ? null : (
            <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
              <Mini title={t("laterHour")} icon="clock" style={{ flex: 1, minHeight: 44 }} onPress={() => { const at = snoozeHour(item); router.back(); toast(t("snoozedTo", { time: dayTime(at, false) })); }} />
              <Mini title={t("tomorrow")} icon="calendar" style={{ flex: 1, minHeight: 44 }} onPress={() => { moveToTomorrow(item, Date.now()); router.back(); toast(t("movedTomorrow")); }} />
            </View>
          )}
          {item === null || isDone ? null : <Mini title={t("makeEvent")} icon="calendar" style={{ alignSelf: "flex-start", marginHorizontal: 16, minHeight: 44 }} onPress={toEvent(item)} />}
          {item !== null && item.snoozedUntil !== null && !isDone ? <Txt v="caption" color="textMuted" style={{ paddingHorizontal: 16 }}>{t("snoozedTo", { time: dayTime(item.snoozedUntil, false) })}</Txt> : null}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 16) }}>
          {item === null ? null : <Button kind="ghost" icon={isDone ? "undo" : "check"} title={t(isDone ? "markOpen" : "done")} onPress={() => { toggle(item); router.back(); }} style={{ flex: 1 }} />}
          <Button title={t("save")} disabled={title.trim() === ""} onPress={save} style={{ flex: 1.2 }} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
};

export default function ReminderScreen() {
  /** `offer`: the batch that made a plan of an unticked offer, only to correct it here. */
  const { id, noteId, offer } = useLocalSearchParams<{ id: string; noteId?: string; offer?: string }>();
  const { t } = useI18n();
  const [item] = useState(() => (id === "new" ? null : getReminder(id)));
  const isSaved = useRef(false);
  // Closed without a change and without "Save": nobody has said yes, so it is an offer again. What was changed stays, `undoBatch` sees to that.
  useEffect(() => () => { if (offer !== undefined && !isSaved.current) undoBatch(offer); }, [offer]);
  if (id !== "new" && item === null) return <Screen sheet><TopBar close /><Empty title={t("reminderGone")} action={t("close")} onAction={() => (router.canGoBack() ? router.back() : router.replace("/"))} /></Screen>;
  if (item?.kind === "event") return <EventForm first={item} />;
  return <Form item={item} noteId={item?.noteId ?? noteId ?? null} onSave={() => { isSaved.current = true; }} />;
}

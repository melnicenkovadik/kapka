import DateTimePicker from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "@/db/client";
import { EVENT_MINUTES, getReminder, updateReminder, type Reminder, type ReminderInput } from "@/db/reminders";
import { getNote } from "@/db/notes";
import { useI18n } from "@/i18n";
import { DAY } from "@/lib/dates";
import { useTheme } from "@/theme/theme";
import { Button, Chip, Chips, List, Row, Screen } from "@/ui/kit";
import { LinesInput } from "@/ui/lines-input";
import { textStyle, Txt } from "@/ui/text";
import { toast } from "@/ui/toast";
import { Panel } from "./choose-folder";
import { removePlan } from "./later";
import { noteTitle } from "./note-row";
import { Options } from "./settings-page";

const LENGTHS = [30, 60, 90, 120];
const AHEAD = [0, 10, 30, 60, 120, 1440];

const useReminder = (id: string): Reminder | null => useLive(useCallback(() => getReminder(id), [id]));

/** An event: when, where, how long. Everything is saved at once, a swipe down closes the sheet. */
export const EventForm = ({ first }: { first: Reminder }) => {
  const lang = useI18n();
  const { t, dayTag, clockTag, length } = lang;
  const theme = useTheme();
  const { c, dark } = theme;
  const insets = useSafeAreaInsets();
  const item = useReminder(first.id) ?? first;
  const [title, setTitle] = useState(first.title);
  const [place, setPlace] = useState(first.place);
  const [isOther, setOther] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const save = (patch: Partial<ReminderInput>) => updateReminder(item.id, { ...item, ...patch });
  const start = item.dueAt ?? first.createdAt;
  const minutes = item.minutes ?? EVENT_MINUTES;
  const isKnown = !item.allDay && LENGTHS.includes(minutes) && !isOther;
  const note = item.noteId === null ? null : getNote(item.noteId);
  const before = (n: number): string => (n === 0 ? t("atStart") : t("beforeIt", { time: n === 1440 ? t("daysShort", { n: 1 }) : length(n) }));
  const setLength = (n: number) => { setOther(false); save({ minutes: n, allDay: false }); };
  // An end before the start is on the next day.
  const setEnd = (date: Date) => { const end = new Date(start).setHours(date.getHours(), date.getMinutes(), 0, 0); save({ minutes: Math.round((end <= start ? end + DAY - start : end - start) / 60_000), allDay: false }); };
  const picker = { display: "compact" as const, locale: dayTag, themeVariant: dark ? "dark" as const : "light" as const, accentColor: c.accent };
  const toReminder = () => {
    save({ kind: "reminder", minutes: null, place: "", lead: 0 });
    router.back();
    toast(t("nowReminder"), t("undo"), () => updateReminder(item.id, item));
  };
  return (
    <Screen sheet>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingTop: 28, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 8 }}>
        <LinesInput value={title} onChangeText={(value) => { setTitle(value); if (value.trim() !== "") save({ title: value }); }} submitBehavior="blurAndSubmit" maxLength={300} accessibilityLabel={t("title")} selectionColor={c.accent}
          style={[textStyle(theme, "title"), { color: c.text, lineHeight: undefined, paddingHorizontal: 20 }]} />
        <List plain>
          <Row hasButtons title={t("starts")} trail={(
            <View style={{ flexDirection: "row" }}>
              <DateTimePicker {...picker} value={new Date(start)} mode="date" onValueChange={(_, date) => { const time = new Date(start); save({ dueAt: new Date(date).setHours(time.getHours(), time.getMinutes(), 0, 0) }); }} />
              {item.allDay ? null : <DateTimePicker {...picker} value={new Date(start)} mode="time" locale={clockTag} onValueChange={(_, date) => save({ dueAt: new Date(start).setHours(date.getHours(), date.getMinutes(), 0, 0) })} />}
            </View>
          )} />
          {item.allDay || isKnown ? null : <Row hasButtons title={t("ends")} trail={<DateTimePicker {...picker} value={new Date(start + minutes * 60_000)} mode="time" locale={clockTag} onValueChange={(_, date) => setEnd(date)} />} />}
          <Row hasButtons title={t("place")} trail={<TextInput value={place} onChangeText={(value) => { setPlace(value); save({ place: value }); }} placeholder={t("addPlace")} placeholderTextColor={c.textFaint} selectionColor={c.accent} accessibilityLabel={t("place")} returnKeyType="done" maxLength={120} style={[textStyle(theme, "body"), { color: c.textMuted, lineHeight: undefined, textAlign: "right", minWidth: 180, maxWidth: 240, paddingVertical: 8 }]} />} />
          {item.allDay ? null : <Row title={t("remindAhead")} value={before(item.lead)} chevron onPress={() => setAsking(true)} />}
        </List>
        <Txt v="label" color="textMuted" style={{ paddingHorizontal: 16, paddingTop: 6 }}>{t("lasts")}</Txt>
        <Chips wrap>
          {LENGTHS.map((n) => <Chip key={n} title={n === 90 ? t("hoursDecimal", { n: lang.decimal(1.5) }) : length(n)} isOn={isKnown && minutes === n} onPress={() => setLength(n)} />)}
          <Chip title={t("otherLength")} isOn={!item.allDay && !isKnown} onPress={() => { setOther(true); save({ allDay: false, lead: item.allDay ? undefined : item.lead }); }} />
          <Chip title={t("allDay")} isOn={item.allDay} onPress={() => { setOther(false); save({ allDay: true }); }} />
        </Chips>
        {note === null ? null : <List plain><Row icon="link" title={noteTitle(note, lang)} sub={t("fromNote")} chevron onPress={() => { router.back(); router.push(`/note/${note.id}`); }} /></List>}
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 10 }}>
          <Button kind="ghost" title={t("makeReminder")} onPress={toReminder} style={{ flex: 1 }} />
          <Button kind="danger" title={t("delete")} onPress={() => { router.back(); removePlan(item); }} style={{ flex: 1 }} />
        </View>
      </ScrollView>
      <Panel isOpen={isAsking} title={t("remindAhead")} onClose={() => setAsking(false)}>
        <Options value={String(item.lead)} onChange={(value) => { save({ lead: Number(value) }); setAsking(false); }} options={AHEAD.map((n) => ({ value: String(n), title: before(n) }))} />
      </Panel>
    </Screen>
  );
};

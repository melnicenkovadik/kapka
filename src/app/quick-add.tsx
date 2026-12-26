import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { createReminder } from "@/db/reminders";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { isSameDay } from "@/lib/dates";
import { parseDate } from "@/lib/parse-date";
import { cheer } from "@/services/plans";
import { awardFirstUse } from "@/services/progress";
import { Button, Field, List, Row, Screen, TopBar } from "@/ui/kit";
import { toast } from "@/ui/toast";

/** One line, one plan. Shows how the date was understood before anything is saved. */
export default function QuickAdd() {
  const { t, dayTime } = useI18n();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const [text, setText] = useState("");
  const now = useNow();
  const parsed = parseDate(text, new Date(now));
  // Adding from a chosen day means that day, unless the text names another one.
  const chosen = day !== undefined && !isSameDay(Number(day), now) ? Number(day) : null;
  const dueAt = parsed.dueAt?.getTime() ?? chosen;
  const allDay = parsed.dueAt === null ? true : parsed.allDay;
  const title = parsed.rest === "" ? text.trim() : parsed.rest.charAt(0).toUpperCase() + parsed.rest.slice(1);
  const save = (stay: boolean) => {
    if (title === "") return;
    createReminder({ title, kind: dueAt === null ? "task" : "reminder", dueAt, allDay, repeat: parsed.repeat });
    awardFirstUse("quickAdd");
    if (parsed.repeat !== null) awardFirstUse("repeat");
    cheer();
    setText("");
    if (!stay) router.back();
    if (stay) return;
    if (dueAt === null) toast(t("addedNoDate"));
    // The plan may be on another day than the one that is open.
    else toast(t("addedAt", { time: dayTime(dueAt, allDay) }), t("look"), () => router.navigate({ pathname: "/planner", params: { stamp: String(Date.now()), day: String(dueAt) } }));
  };
  return (
    <Screen sheet>
      <TopBar title={t("quickAdd")} close />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, gap: 12 }}>
        <Field autoFocus accessibilityLabel={t("quickAdd")} value={text} onChangeText={setText} placeholder={t("quickAddHint")} returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => save(false)} style={{ paddingHorizontal: 16 }} maxLength={300} />
        {text.trim() === "" ? null : (
          <List><Row icon={dueAt === null ? "list" : "bell"} title={title} sub={[dueAt === null ? t("noDate") : dayTime(dueAt, allDay), ...(parsed.repeat === null ? [] : [t(`repeat_${parsed.repeat}`)])].join(", ")} /></List>
        )}
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
          <Button kind="ghost" title={t("addAnother")} disabled={title === ""} onPress={() => save(true)} style={{ flex: 1 }} />
          <Button title={t("add")} disabled={title === ""} onPress={() => save(false)} style={{ flex: 1.3 }} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

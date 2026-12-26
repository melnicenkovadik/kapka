import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect } from "react";
import { View } from "react-native";
import { useLive } from "@/db/client";
import { getBatch, isUndone, markSeen, undoBatch } from "@/db/mirror";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { Button, Empty, List, Row, Section, Status } from "@/ui/kit";
import { toast } from "@/ui/toast";

/** What an assistant did in one go, and the way back. */
export default function Changes() {
  const { t, dayTime } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const batch = useLive(useCallback(() => getBatch(id), [id]));
  const seq = batch?.seq;
  useEffect(() => {
    const shown = seq === undefined ? null : getBatch(id);
    if (shown !== null) markSeen(shown);
  }, [id, seq]);
  if (batch === null) return <SettingsPage title={t("changes")}><Empty title={t("pageGone")} /></SettingsPage>;
  const isBack = isUndone(batch);
  const undo = () => { toast(t(undoBatch(id).left > 0 ? "undonePart" : "undoneAll")); };
  return (
    <SettingsPage title={batch.assistant}>
      <Section title={t("changes")} note={dayTime(batch.at, false)} />
      <List plain>
        {batch.changes.map(({ id: key, summary, status, record }) => (
          <Row key={key} wrap title={summary} sub={status === "applied" || isBack ? undefined : t(status === "undone" ? "changeUndone" : "changeSkipped")} chevron={record !== null} onPress={record === null ? undefined : () => router.push(record.type === "note" ? `/note/${record.id}` : `/reminder/${record.id}`)} />
        ))}
      </List>
      {batch.changes.some(({ status }) => status === "applied") ? <Button icon="undo" title={t("undoAll")} onPress={undo} style={{ margin: 16 }} /> : null}
      {isBack ? <View style={{ padding: 16 }}><Status icon="undo" color="textMuted" text={t("undoneAll")} /></View> : null}
    </SettingsPage>
  );
}

import { useCallback } from "react";
import { ActionSheetIOS, Alert, FlatList } from "react-native";
import { useLive } from "@/db/client";
import { listNotes, purgeNotes, type Note } from "@/db/notes";
import { bringNoteBack } from "@/services/pipeline";
import { noteTitle, SOURCE_ICON } from "@/features/note-row";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { DAY } from "@/lib/dates";
import { deleteMedia } from "@/services/files";
import { Cell, Empty, IconButton, Mini, Note as Hint, Row, Screen, TopBar } from "@/ui/kit";
import { toast } from "@/ui/toast";

const TRASH_DAYS = 30;

export default function Trash() {
  const lang = useI18n();
  const { t } = lang;
  const now = useNow();
  const notes = useLive(useCallback(() => listNotes({ trash: true, limit: 1000 }), []));
  const purge = (ids: string[], title: string) => Alert.alert(title, t("purgeText"), [
    { text: t("cancel"), style: "cancel" }, { text: t("deleteForever"), style: "destructive", onPress: () => deleteMedia(purgeNotes(ids)) },
  ]);
  const restore = (note: Note) => { bringNoteBack(note.id); toast(t("restored")); };
  const open = (note: Note) => ActionSheetIOS.showActionSheetWithOptions(
    { title: noteTitle(note, lang), options: [t("restore"), t("deleteForever"), t("cancel")], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
    (index) => { if (index === 0) restore(note); if (index === 1) purge([note.id], t("deleteForeverTitle")); },
  );
  return (
    <Screen>
      <TopBar back title={t("trash")} right={notes.length === 0 ? undefined : <IconButton icon="trash" color="danger" label={t("emptyTrash")} onPress={() => purge(notes.map((note) => note.id), t("emptyTrashTitle"))} />} />
      <FlatList data={notes} keyExtractor={(note) => note.id} contentContainerStyle={{ paddingBottom: 32 }}
        ListEmptyComponent={<Empty title={t("trashIsEmpty")} text={t("trashHint")} />} ListFooterComponent={notes.length === 0 ? null : <Hint>{t("trashHint")}</Hint>}
        renderItem={({ item, index }) => (
          <Cell isFirst={index === 0} isLast={index === notes.length - 1}>
            <Row hasButtons icon={SOURCE_ICON[item.source]} lines={2} title={noteTitle(item, lang)} sub={t("daysLeft", { n: Math.max(1, TRASH_DAYS - Math.floor((now - (item.deletedAt ?? 0)) / DAY)) })} onPress={() => open(item)} trail={<Mini title={t("restore")} onPress={() => restore(item)} />} />
          </Cell>
        )} />
    </Screen>
  );
}

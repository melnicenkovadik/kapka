import { router } from "expo-router";
import { memo } from "react";
import { View } from "react-native";
import { useLive } from "@/db/client";
import { listFolders, type Folder } from "@/db/folders";
import { trashNote, updateNote, type Note } from "@/db/notes";
import { bringNoteBack } from "@/services/pipeline";
import { duration, i18n, useI18n, type I18n } from "@/i18n";
import { plainText } from "@/lib/checklist";
import { withoutMarks } from "@/lib/unsure-hours";
import type { NoteSource } from "@/lib/types";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Row, Tint } from "@/ui/kit";
import { SwipeRow } from "@/ui/swipe-row";
import { Marked, Txt, type IconName } from "@/ui/text";
import { toast } from "@/ui/toast";

export const SOURCE_ICON: Record<NoteSource, IconName> = { voice: "mic", text: "text", image: "image", share: "link" };

export const noteTitle = (note: Note, { t }: I18n): string => {
  if (note.title.trim() !== "") return note.title;
  const line = plainText(withoutMarks(note.body));
  if (line !== "") return line.slice(0, 80);
  return note.source === "voice" ? `${t("voiceNote")}, ${duration(note.audioMs)}` : note.source === "image" ? t("photo") : t("untitled");
};

export const moveToTrash = (note: Note): void => {
  trashNote(note.id);
  const { t } = i18n();
  toast(t("movedToTrash"), t("undo"), () => bringNoteBack(note.id));
};
export const togglePin = (note: Note): void => {
  tap();
  updateNote(note.id, { pinned: !note.pinned });
};

const folderMap = (): Map<string, Folder> => new Map(listFolders().map((folder) => [folder.id, folder]));
export const useFolderMap = (): Map<string, Folder> => useLive(folderMap);

const Bones = () => {
  const { c } = useTheme();
  return <View style={{ gap: 7, paddingTop: 7 }}>{(["100%", "60%"] as const).map((width) => <View key={width} style={{ height: 10, width, borderRadius: 5, backgroundColor: c.surfaceAlt }} />)}</View>;
};

type Props = { note: Note; folder?: Folder; query?: string };
export const NoteRow = memo(({ note, folder, query = "" }: Props) => {
  const lang = useI18n();
  const { t, when, planTime } = lang;
  const title = noteTitle(note, lang);
  const text = plainText(query === "" ? note.body : withoutMarks(note.body)).trim();
  const isSorting = note.sortState === "sorting";
  const preview = isSorting ? <Bones /> : text === "" || text === title ? undefined : query === "" ? text : <Marked text={text} query={query} color="textMuted" numberOfLines={1} style={{ fontSize: 14, lineHeight: 19 }} />;
  const onPhoto = query !== "" && !`${title} ${text} ${note.tags.join(" ")}`.toLowerCase().includes(query.toLowerCase().split(" ")[0] ?? "") && note.cover !== null;
  return (
    <SwipeRow
      left={[{ icon: "pin", label: t(note.pinned ? "unpin" : "pin"), color: "accent", run: () => togglePin(note) }]}
      right={[{ icon: "trash", label: t("delete"), color: "danger", run: () => moveToTrash(note) }]}
    >
      <Row
        icon={note.pinned ? "pin" : SOURCE_ICON[note.source]} iconColor={note.color ?? undefined} title={title} sub={preview}
        titleNode={query === "" ? undefined : <Marked text={title} query={query} weight="600" numberOfLines={1} style={{ lineHeight: 21 }} />}
        meta={(
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            {folder === undefined ? null : <Txt v="caption" weight="600" color="accent">{folder.name}</Txt>}
            {onPhoto ? <Txt v="caption" color="textMuted">{t("foundInPhoto")}</Txt> : null}
            {note.nextPlan === null ? null : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
                <Tint icon="bell" color="textMuted" size={16} />
                <Txt v="caption" color="textMuted" numberOfLines={1} style={{ flexShrink: 1 }}>{[note.nextPlan.dueAt === null ? null : planTime(note.nextPlan.dueAt, note.nextPlan.allDay), note.nextPlan.title].filter((part) => part !== null).join(", ")}</Txt>
                {note.openReminders > 1 ? <Txt v="caption" color="textMuted" tabular>{`+${note.openReminders - 1}`}</Txt> : null}
              </View>
            )}
            {note.sortState === "failed" ? <Txt v="caption" color="danger">{t("sortFailed")}</Txt> : null}
          </View>
        )}
        trail={<Txt v="label" color="textMuted" weight="400" tabular>{isSorting ? t("sorting") : when(note.createdAt)}</Txt>}
        onPress={() => router.push(`/note/${note.id}`)} onLongPress={() => togglePin(note)} label={title}
      />
    </SwipeRow>
  );
});
NoteRow.displayName = "NoteRow";

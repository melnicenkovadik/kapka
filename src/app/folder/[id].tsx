import { router, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { useLive } from "@/db/client";
import { getFolder } from "@/db/folders";
import { listNotes } from "@/db/notes";
import { PageBars } from "@/features/bars";
import { NoteList } from "@/features/note-list";
import { Sorting } from "@/features/sorting";
import { useI18n } from "@/i18n";
import { Empty, IconButton, Screen, Tint, TopBar } from "@/ui/kit";
import type { IconName } from "@/ui/text";

export default function FolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const folder = useLive(useCallback(() => getFolder(id), [id]));
  const notes = useLive(useCallback(() => listNotes({ folderId: id }), [id]));
  const isLoose = id === "none";
  if (folder === null && !isLoose) return <Screen><TopBar back /><Empty title={t("folderGone")} action={t("back")} onAction={() => (router.canGoBack() ? router.back() : router.replace("/folders"))} /></Screen>;
  const write = () => router.push({ pathname: "/capture/text", params: isLoose ? {} : { folder: id } });
  return (
    <Screen>
      <TopBar back title={folder?.name ?? t("noFolder")} lead={folder === null ? undefined : <Tint icon={folder.icon as IconName} color={folder.color} />} right={(
        <>
          {isLoose ? null : <IconButton icon="pencil" label={t("editFolder")} onPress={() => router.push({ pathname: "/folder/edit", params: { id } })} />}
          <IconButton icon="plus" label={t("newTextNote")} onPress={write} />
        </>
      )} />
      <NoteList hideFolder notes={notes} header={isLoose ? <Sorting /> : undefined} empty={<Empty title={t("folderEmpty")} action={t("newTextNote")} onAction={write} />} />
      <PageBars active="folders" />
    </Screen>
  );
}

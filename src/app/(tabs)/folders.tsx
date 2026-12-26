import { Image } from "expo-image";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLive } from "@/db/client";
import { listFolders } from "@/db/folders";
import { countLoose, countNotes, countOpen, countTrash, listImages, listTags } from "@/db/notes";
import { isSameTag } from "@/lib/tags";
import { updateSettings, useSettings } from "@/db/settings";
import { AskAllLink } from "@/features/ask-all-link";
import { useBarInset } from "@/features/bars";
import { FolderTile } from "@/features/folder-tile";
import { SuggestBanner } from "@/features/suggest-banner";
import { TidyBanner } from "@/features/tidy-banner";
import { openTidy } from "@/features/pro";
import { useI18n } from "@/i18n";
import { mediaUri } from "@/services/files";
import { canSuggest, startSuggest, useSuggest } from "@/services/suggest";
import { useLastTidy, useTidy } from "@/services/tidy";
import { useTheme } from "@/theme/theme";
import { Chip, Chips, Empty, IconButton, List, Row, Screen, Section, Tint, TopBar } from "@/ui/kit";
import { Txt, type IconName } from "@/ui/text";
import { showProblem } from "@/ui/toast";

const TAGS_SHOWN = 8;
/** Fewer notes need no tidying. */
const TIDY_FROM = 5;
const PHOTOS_SHOWN = 4;
/** Letters this big leave a tile of half the width no room for a name. */
const ONE_COLUMN_FROM = 1.4;

const Photos = () => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const images = useLive(useCallback(() => listImages(), []));
  if (images.length === 0) return null;
  return (
    <Pressable onPress={() => router.push("/photos")} accessibilityRole="button" accessibilityLabel={`${t("photos")}, ${images.length}`}
      style={(state) => ({ marginHorizontal: 16, marginBottom: 10, padding: 14, gap: 10, borderRadius: r.lg, backgroundColor: c.accentSoft, opacity: state.pressed ? 0.8 : 1 })}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Txt weight="600">{t("photos")}</Txt><Txt v="label" color="textMuted" tabular>{images.length}</Txt>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {Array.from({ length: PHOTOS_SHOWN }, (_, at) => images[at]).map((image, at) => (
          <View key={image?.id ?? at} style={{ flex: 1, aspectRatio: 1 }}>{image === undefined ? null : <Image source={{ uri: mediaUri(image.file) }} style={{ flex: 1, borderRadius: r.sm }} contentFit="cover" recyclingKey={image.id} />}</View>
        ))}
      </View>
    </Pressable>
  );
};

export default function Folders() {
  const { t } = useI18n();
  const folders = useLive(listFolders);
  const loose = useLive(countLoose);
  const total = useLive(countNotes);
  const waiting = useLive(countOpen);
  const tags = useLive(listTags);
  const trash = useLive(countTrash);
  const { foldersView } = useSettings();
  const isTiles = foldersView === "tiles";
  const isFree = useWindowDimensions().fontScale >= ONE_COLUMN_FROM;
  const { motion } = useTheme();
  const paddingBottom = useBarInset();
  const last = useLastTidy();
  const tidy = useTidy();
  const suggested = useSuggest();
  const isAble = useLive(canSuggest);
  const isBusy = tidy !== null || last !== null || suggested !== null;
  const [isAll, setAll] = useState(false);
  const open = (id: string) => router.push(`/folder/${id}`);
  const edit = (id: string) => router.push({ pathname: "/folder/edit", params: { id } });
  const add = () => router.push("/folder/edit");
  return (
    <Screen>
      <TopBar title={t("folders")} right={(
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {folders.length === 0 ? null : <IconButton icon={isTiles ? "rows" : "tiles"} label={t(isTiles ? "showAsList" : "showAsTiles")} onPress={() => updateSettings({ foldersView: isTiles ? "list" : "tiles" })} />}
          <IconButton icon="plus" label={t("newFolder")} onPress={add} />
        </View>
      )} />
      <ScrollView contentContainerStyle={{ paddingBottom }} showsVerticalScrollIndicator={false}>
        {total > 0 ? <AskAllLink /> : null}
        {suggested === null ? <TidyBanner /> : <SuggestBanner />}
        {isBusy || total < TIDY_FROM || (waiting === 0 && !isAble) ? null : (
          <View style={{ paddingBottom: 14 }}>
            <Chips wrap>
              {waiting === 0 || (folders.length === 0 && isAble) ? null : <Chip icon="broom" title={t("sortNotes", { n: waiting })} onPress={openTidy} />}
              {isAble ? <Chip icon="folder" title={t("suggestFolders")} onPress={() => { startSuggest().catch(showProblem); }} /> : null}
            </Chips>
          </View>
        )}
        {folders.length === 0 ? <Empty title={t("noFoldersYet")} action={t("newFolder")} onAction={add} /> : null}
        {/* A note without a folder has to be found here too, otherwise it looks lost. */}
        <Animated.View key={foldersView} entering={FadeIn.duration(motion.fast)}>
          {isTiles ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
              {loose === 0 ? null : <FolderTile folder={null} count={loose} isFree={isFree} onPress={() => open("none")} />}
              {folders.map((folder) => <FolderTile key={folder.id} folder={folder} count={folder.count} isFree={isFree} onPress={() => open(folder.id)} onEdit={() => edit(folder.id)} />)}
            </View>
          ) : (
            <List>
              {loose === 0 ? null : <Row icon="inbox" title={t("noFolder")} value={String(loose)} chevron label={`${t("noFolder")}, ${t("notesCount", { n: loose })}`} onPress={() => open("none")} />}
              {folders.map((folder) => (
                <Row key={folder.id} lead={<Tint icon={folder.icon as IconName} color={folder.color} />} title={folder.name} value={String(folder.count)} chevron label={`${folder.name}, ${t("notesCount", { n: folder.count })}`}
                  onPress={() => open(folder.id)} onLongPress={() => edit(folder.id)} />
              ))}
            </List>
          )}
        </Animated.View>
        <View style={{ height: 20 }} />
        <Photos />
        {tags.length === 0 ? null : (
          <>
            <Section title={t("tags")} />
            <Chips wrap inset={16}>
              {tags.slice(0, isAll ? undefined : TAGS_SHOWN).map(({ tag, count }) => <Chip key={tag} title={`#${tag}`} count={count} isOn={last?.tags.some((own) => isSameTag(own, tag))} onPress={() => router.push({ pathname: "/search", params: { tag } })} />)}
              {tags.length > TAGS_SHOWN ? <Chip title={t(isAll ? "showLess" : "showAll")} onPress={() => setAll(!isAll)} /> : null}
            </Chips>
          </>
        )}
        <View style={{ height: 14 }} />
        <List><Row icon="trash" title={t("trash")} value={trash === 0 ? undefined : String(trash)} chevron onPress={() => router.push("/trash")} /></List>
      </ScrollView>
    </Screen>
  );
}

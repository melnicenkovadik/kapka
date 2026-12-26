import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";
import { useLive } from "@/db/client";
import { getNote, listImages, type NoteImage } from "@/db/notes";
import { addPictures, PageBars, useBarInset } from "@/features/bars";
import { noteTitle } from "@/features/note-row";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { mediaUri } from "@/services/files";
import { useTheme } from "@/theme/theme";
import { Chip, Chips, Empty, IconButton, Screen, Section, TopBar } from "@/ui/kit";
import { Txt } from "@/ui/text";

type Kind = "all" | "screenshots" | "photos" | "withText";
// A picture as tall and narrow as a phone screen is a screenshot; cameras shoot 4:3 or 16:9.
const isScreenshot = (image: NoteImage): boolean => image.height / Math.max(1, image.width) > 1.9;
const KINDS: { id: Kind; test: (image: NoteImage) => boolean }[] = [
  { id: "all", test: () => true },
  { id: "screenshots", test: isScreenshot },
  { id: "photos", test: (image) => !isScreenshot(image) },
  { id: "withText", test: (image) => image.ocrText !== "" },
];
const COLUMNS = 3;
const images = () => listImages();
type Line = { key: string; title: string } | { key: string; row: NoteImage[] };

export default function Photos() {
  const lang = useI18n();
  const { t, month } = lang;
  const { r } = useTheme();
  const paddingBottom = useBarInset();
  const { width } = useWindowDimensions();
  const [kind, setKind] = useState<Kind>("all");
  const all = useLive(images);
  const shown = all.filter(KINDS.find((item) => item.id === kind)?.test ?? (() => true));
  const size = (width - 32 - 6 * (COLUMNS - 1)) / COLUMNS;
  const lines: Line[] = [];
  const weekAgo = useNow() - 7 * 86_400_000;
  let group = "";
  for (const image of shown) {
    const title = image.createdAt > weekAgo ? t("thisWeek") : month(image.createdAt);
    const last = lines[lines.length - 1];
    if (title !== group) {
      group = title;
      lines.push({ key: title, title }, { key: image.id, row: [image] });
    } else if (last !== undefined && "row" in last && last.row.length < COLUMNS) last.row.push(image);
    else lines.push({ key: image.id, row: [image] });
  }
  const add = () => addPictures(t, (id) => router.push(`/sorted/${id}`));
  return (
    <Screen>
      <TopBar back title={t("photos")} right={(
        <>
          <IconButton icon="search" label={t("search")} onPress={() => router.push("/search")} />
          <IconButton icon="plus" label={t("addPicture")} onPress={add} />
        </>
      )} />
      <Chips>{KINDS.map(({ id }) => <Chip key={id} title={t(`media_${id}`)} count={id === "all" ? all.length : undefined} isOn={kind === id} onPress={() => setKind(id)} />)}</Chips>
      <FlatList
        data={lines} keyExtractor={(line) => line.key} contentContainerStyle={{ paddingBottom }}
        ListEmptyComponent={all.length === 0 ? <Empty title={t("mediaEmpty")} action={t("addPicture")} onAction={add} /> : <Empty title={t("nothingHere")} action={t("showAll")} onAction={() => setKind("all")} />}
        renderItem={({ item: line }) => "title" in line ? <Section title={line.title} first={line.key === lines[0]?.key} /> : (
          <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingBottom: 4 }}>
            {line.row.map((image) => {
              const note = getNote(image.noteId);
              const title = note === null ? "" : noteTitle(note, lang);
              return (
                <Pressable key={image.id} onPress={() => router.push({ pathname: "/image/[id]", params: { id: image.id } })} accessibilityRole="imagebutton" accessibilityLabel={title} style={{ width: size }}>
                  <Image source={{ uri: mediaUri(image.file) }} style={{ width: size, height: size, borderRadius: r.sm }} contentFit="cover" recyclingKey={image.id} transition={120} />
                  <Txt v="caption" color="textMuted" numberOfLines={1} style={{ paddingVertical: 4, paddingHorizontal: 2 }}>{title}</Txt>
                </Pressable>
              );
            })}
          </View>
        )}
      />
      <PageBars active="folders" />
    </Screen>
  );
}

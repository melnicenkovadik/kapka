import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useCallback, useState } from "react";
import { Alert, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "@/db/client";
import { deleteImage, listImages } from "@/db/notes";
import { useI18n } from "@/i18n";
import { deleteMedia, mediaUri } from "@/services/files";
import { useTheme } from "@/theme/theme";
import { Button, Empty, IconButton, Screen, TopBar } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

export default function ImageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, dayTime } = useI18n();
  const { c, r } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(400);
  const image = useLive(useCallback(() => listImages().find((item) => item.id === id) ?? null, [id]));
  if (image === null) return <Screen><TopBar back /><Empty title={t("imageGone")} action={t("back")} onAction={() => router.back()} /></Screen>;
  const remove = () => Alert.alert(t("deleteImageTitle"), t("deleteImageText"), [
    { text: t("cancel"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: () => { router.back(); deleteImage(image); deleteMedia([image.file]); } },
  ]);
  const share = () => { Sharing.shareAsync(mediaUri(image.file)).catch(showProblem); };
  return (
    <Screen>
      <TopBar back title={dayTime(image.createdAt, false)} right={<><IconButton icon="share" label={t("share")} onPress={share} /><IconButton icon="trash" color="danger" label={t("delete")} onPress={remove} /></>} />
      <ScrollView style={{ flex: 1 }} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)} maximumZoomScale={5} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
        <Image source={{ uri: mediaUri(image.file) }} style={{ width, height }} contentFit="contain" accessibilityLabel={image.ocrText === "" ? t("photo") : image.ocrText.slice(0, 200)} />
      </ScrollView>
      <View style={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16), gap: 10 }}>
        {image.ocrText === "" ? <Txt color="textMuted">{t("noTextInPhoto")}</Txt> : (
          <View style={{ backgroundColor: c.surface, borderRadius: r.md, padding: 12, gap: 6 }}>
            <Txt v="label" color="textMuted">{t("textInPhoto")}</Txt>
            <ScrollView style={{ maxHeight: 130 }}><Txt selectable>{image.ocrText}</Txt></ScrollView>
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {image.ocrText === "" ? null : <Button slim kind="ghost" title={t("copyText")} onPress={() => void Clipboard.setStringAsync(image.ocrText).then(() => toast(t("copied")))} style={{ flex: 1 }} />}
          <Button slim title={t("openNote")} onPress={() => router.push(`/note/${image.noteId}`)} style={{ flex: 1 }} />
        </View>
      </View>
    </Screen>
  );
}

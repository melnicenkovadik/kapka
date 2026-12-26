import { router } from "expo-router";
import { clearSharedPayloads, getResolvedSharedPayloadsAsync, type ResolvedSharePayload } from "expo-sharing";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image } from "react-native";
import { useI18n } from "@/i18n";
import { capture, type Picture } from "@/services/capture";
import { useTheme } from "@/theme/theme";
import { Empty, Screen } from "@/ui/kit";

const measure = async (uri: string): Promise<Picture> => ({ uri, ...(await Image.getSize(uri)) });

const save = async (payloads: ResolvedSharePayload[]): Promise<string | null> => {
  const isPicture = (item: ResolvedSharePayload) => item.contentType === "image" || item.shareType === "image";
  const pictures = await Promise.all(payloads.filter(isPicture).map((item) => measure(item.contentUri ?? item.value)));
  const words = [...new Set(payloads.filter((item) => !isPicture(item)).map((item) => item.value.trim()))].filter((text) => text !== "");
  if (pictures.length === 0 && words.length === 0) return null;
  return capture({ source: "share", body: words.join("\n"), pictures });
};

/** Something arrived from the share sheet of another app. */
export default function Shared() {
  const { t } = useI18n();
  const { c } = useTheme();
  const [problem, setProblem] = useState<"empty" | "failed" | null>(null);
  const isStarted = useRef(false);
  useEffect(() => {
    if (isStarted.current) return;
    isStarted.current = true;
    getResolvedSharedPayloadsAsync().then(save).then((id) => {
      clearSharedPayloads();
      if (id === null) return setProblem("empty");
      router.replace("/");
      router.push(`/sorted/${id}`);
    }).catch((error: unknown) => {
      console.warn("share", error);
      setProblem("failed");
    });
  }, []);
  return (
    <Screen style={{ justifyContent: "center" }}>
      {problem === null ? <ActivityIndicator color={c.accent} /> : <Empty title={t(problem === "empty" ? "sharedEmpty" : "sharedFailed")} action={t("goHome")} onAction={() => router.replace("/")} />}
    </Screen>
  );
}

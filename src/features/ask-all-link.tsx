import { router } from "expo-router";
import { Pressable } from "react-native";
import { useI18n } from "@/i18n";
import { useCanAskAll } from "@/services/ask-all";
import { useTheme } from "@/theme/theme";
import { Icon, Txt } from "@/ui/text";

/** The way to "Ask Kapka". Looks like the field it opens, and stands at the top: beside "Notes" the plans of the day pushed it out of sight. */
export const AskAllLink = () => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  if (!useCanAskAll()) return null;
  return (
    <Pressable onPress={() => router.push("/ask-all")} accessibilityRole="button" accessibilityLabel={t("askAll")}
      style={(state) => ({ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 50, marginHorizontal: 16, marginTop: 8, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 16, borderRadius: r.md, backgroundColor: c.surfaceAlt, opacity: state.pressed ? 0.8 : 1 })}>
      <Icon name="drop" color="accent" /><Txt color="textMuted" style={{ flex: 1 }}>{t("askFindHint")}</Txt>
    </Pressable>
  );
};

import type { ErrorBoundaryProps } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/theme";
import { Button } from "@/ui/kit";
import { Txt } from "@/ui/text";

/** Shown instead of a screen that broke. Everything is already in the database, so trying again is safe. */
export const CrashScreen = ({ error, retry }: ErrorBoundaryProps) => {
  const { t } = useI18n();
  const { c } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 }}>
        <Txt v="title" accessibilityRole="header">{t("crashTitle")}</Txt>
        <Txt color="textMuted">{t("crashText")}</Txt>
        <View style={{ marginTop: 8 }}><Button title={t("retry")} onPress={() => void retry()} /></View>
        <Txt v="caption" color="textFaint" selectable>{error.message}</Txt>
      </ScrollView>
    </SafeAreaView>
  );
};

import { ScrollView, View } from "react-native";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/theme";
import { Button, IconButton } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { copyText, Languages, TranslationProgress, Translator, useTranslation } from "./phone-translation";

/** Translation of the selected words. The note stays visible and nothing is dimmed. */
export const TranslateCard = ({ text, onReplace, onClose }: { text: string; onReplace: (text: string) => void; onClose: () => void }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const translation = useTranslation(text);
  const { result } = translation;
  return (
    <View style={{ margin: 10, padding: 14, gap: 10, borderRadius: r.lg, backgroundColor: c.elevated, borderWidth: 1, borderColor: c.border, shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Languages translation={translation} />
        <IconButton icon="x" label={t("close")} onPress={onClose} />
      </View>
      <ScrollView style={{ maxHeight: 180, flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
        <Txt v="label" color="textMuted">{text}</Txt>
        {result.status === "ready" ? <Txt weight="600" selectable accessibilityLiveRegion="polite">{result.text}</Txt> : null}
      </ScrollView>
      {result.status === "ready" ? (
        <>
          <Translator engine={result.engine} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button slim kind="ghost" title={t("copy")} onPress={() => copyText(result.text, t("copied"))} style={{ flex: 1 }} />
            <Button slim title={t("replace")} onPress={() => onReplace(result.text)} style={{ flex: 1 }} />
          </View>
        </>
      ) : <TranslationProgress translation={translation} onCancel={onClose} onLeave={onClose} />}
      {translation.host}
    </View>
  );
};

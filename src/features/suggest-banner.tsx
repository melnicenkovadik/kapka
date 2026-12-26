import { router } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { problemFix, problemText } from "@/features/ai-problem";
import { useI18n } from "@/i18n";
import { closeSuggest, retrySuggest, titleOf, useSuggest, useSuggestProgress } from "@/services/suggest";
import { useTheme } from "@/theme/theme";
import { Bar, IconButton, Mini } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { showProblem } from "@/ui/toast";

/** "Suggest folders" while it chooses, when the proposal waits, and when there is none. */
export const SuggestBanner = () => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const now = useSuggest();
  const progress = useSuggestProgress();
  if (now === null) return null;
  const fix = now.at === "failed" ? problemFix(now.problem) : null;
  const title = now.at === "ready" ? titleOf(now.view, t) : now.at === "failed" ? t("notSuggested") : progress === null ? t("choosingAll") : t("choosingFolders", { done: progress.done, n: progress.total });
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 10, paddingVertical: now.at === "failed" ? 10 : 6, paddingLeft: 14, paddingRight: 4, borderRadius: r.lg, backgroundColor: c.accentSoft }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {now.at === "choosing" && progress === null ? <ActivityIndicator color={c.accent} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Txt weight="600" tabular>{title}</Txt>
          {now.at === "failed" ? <Txt v="caption">{problemText(now.problem, t)}</Txt> : null}
        </View>
        {now.at === "ready" ? <Mini solid title={t("look")} onPress={() => router.push("/folder/suggest")} /> : null}
        <IconButton icon="x" size={18} label={t(now.at === "choosing" ? "stop" : "close")} onPress={closeSuggest} />
      </View>
      {progress === null || now.at !== "choosing" ? null : <View style={{ paddingRight: 10, paddingBottom: 8 }}><Bar progress={progress.done / progress.total} back="surface" /></View>}
      {now.at !== "failed" ? null : <View style={{ flexDirection: "row", paddingTop: 8, paddingBottom: 6 }}><Mini solid title={t(fix?.label ?? "tryAgain")} onPress={fix?.run ?? (() => { retrySuggest().catch(showProblem); })} /></View>}
    </View>
  );
};

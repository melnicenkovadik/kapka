import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { closeAndRun, dropWanted, LOCKED } from "@/features/pro";
import { useStore } from "@/features/use-store";
import { useI18n } from "@/i18n";
import { TRIAL_DAYS } from "@/lib/plans";
import { hasPhoneModels } from "@/services/phone-fit";
import { useTheme } from "@/theme/theme";
import { Button, OnSheet } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";

/** One look for everything that belongs to Kapka Pro. */
function LockPro() {
  const { t } = useI18n();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ what?: string }>();
  const what = LOCKED.find((item) => item === params.what);
  const { mayTry, isLoading, busy, isOff, problem, buy } = useStore(() => closeAndRun(1));
  useEffect(() => () => { dropWanted(); }, []);
  const prices = <Button kind={mayTry || isLoading ? "ghost" : "solid"} title={t("prices")} disabled={isOff} onPress={() => router.push({ pathname: "/paywall", params: { from: "lock" } })} />;
  return (
    <OnSheet>
      <View style={{ paddingHorizontal: 20, paddingTop: 32, paddingBottom: Math.max(insets.bottom, 20), gap: 12, backgroundColor: c.elevated }}>
        <View style={{ alignSelf: "center", width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}><Icon name="lock" /></View>
        <Txt v="title" center accessibilityRole="header" style={{ paddingVertical: 8 }}>{what === undefined ? "Kapka Pro" : t("inPro", { name: t(what) })}</Txt>
        {mayTry || isLoading ? <Button title={t("freeDays", { n: TRIAL_DAYS })} busy={busy === "trial"} disabled={isOff || isLoading} onPress={() => void buy("trial")} /> : null}
        {prices}
        {problem === null ? null : <Txt v="caption" color={problem === "purchaseFailed" ? "danger" : "textMuted"} center accessibilityLiveRegion="polite">{t(problem)}</Txt>}
      </View>
    </OnSheet>
  );
}

/** Nothing is sold where no model runs, also by a link. */
export default function LockProPage() {
  return hasPhoneModels ? <LockPro /> : <Redirect href="/settings/ai" />;
}

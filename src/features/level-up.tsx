import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSettings } from "@/db/settings";
import { useI18n } from "@/i18n";
import { stageForLevel } from "@/lib/xp";
import { cheer } from "@/services/plans";
import { endCelebration, useCelebration } from "@/services/progress";
import { useSlimeName } from "./slime-name";
import { useTheme } from "@/theme/theme";
import { AboveAll } from "@/ui/above-all";
import { Button, Paper } from "@/ui/kit";
import { Slime, stageName } from "@/ui/slime";
import { Txt } from "@/ui/text";
import { toastAfter } from "@/ui/toast";

/** A new look fills the screen; an ordinary level is one short line that interrupts nothing. */
export const LevelUp = () => {
  const { t, lang } = useI18n();
  const { c } = useTheme();
  const slimeName = useSlimeName();
  const reached = useCelebration();
  // The first run has its own steps and buttons: the level waits for Home.
  const level = useSettings().onboarded ? reached : null;
  const isNewLook = level !== null && level > 1 && stageForLevel(level) > stageForLevel(level - 1);
  useEffect(() => {
    if (level === null) return;
    cheer();
    if (isNewLook) return;
    toastAfter(t("levelUpToast", { name: slimeName, n: level }));
    endCelebration();
  }, [level, isNewLook, slimeName, t]);
  if (level === null || !isNewLook) return null;
  // The second look is called Kapka too.
  const stage = stageName(level, lang);
  return (
    <AboveAll>
    <Animated.View entering={FadeIn} exiting={FadeOut} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 }]}>
      <Paper />
      <Slime level={level} mood="proud" size={280} jump={level} burst={280} />
      <Txt v="display" center>{t("level", { n: level })}</Txt>
      <Txt v="heading" center>{stage === slimeName ? t("newLookOnly", { name: slimeName }) : t("newLook", { name: slimeName, stage })}</Txt>
      <Button title={t("great")} onPress={endCelebration} style={{ marginTop: 16, minWidth: 220 }} />
    </Animated.View>
    </AboveAll>
  );
};

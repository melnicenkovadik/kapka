import { router, useLocalSearchParams } from "expo-router";
import { Pressable, View } from "react-native";
import { useLive } from "@/db/client";
import { turnOffAi, updateSettings, useSettings } from "@/db/settings";
import { EngineCard } from "@/features/engine-card";
import { DownloadStrip } from "@/features/home-cards";
import { ProBanner, withPro } from "@/features/pro";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { inGb } from "@/lib/phone-models";
import { brokenEngine, isAiOn, readySource } from "@/services/ai";
import { agreeToBridge, leaveBridge, mayAgree, useAgreed, useSaidYes } from "@/services/bridge";
import { usePro, useTrial } from "@/services/entitlement";
import { VENDOR_NAMES } from "@/services/keys";
import { hasPhoneModels } from "@/services/phone-fit";
import { activePhoneModel, turnOnPhoneAi, usePhoneModels } from "@/services/phone-models";
import { useTheme } from "@/theme/theme";
import { Banner, List, Radio, Row } from "@/ui/kit";
import { Txt } from "@/ui/text";

const Source = ({ title, isOn, text, onPress }: { title: string; isOn: boolean; text?: string; onPress: () => void }) => {
  const { c, r } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: isOn }} accessibilityLabel={text === undefined ? title : `${title}. ${text}`}
      style={(state) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: r.md, borderWidth: 2, borderColor: isOn ? c.accent : "transparent", backgroundColor: isOn ? c.accentSoft : c.surfaceAlt, opacity: state.pressed ? 0.7 : 1 })}>
      <Radio isOn={isOn} />
      <View style={{ flex: 1 }}>
        <Txt v="heading">{title}</Txt>
        {text === undefined ? null : <Txt v="label">{text}</Txt>}
      </View>
    </Pressable>
  );
};

export default function AiSettings() {
  const { t, tag } = useI18n();
  const settings = useSettings();
  const isPro = usePro();
  const isAgreed = useAgreed();
  const hasSaidYes = useSaidYes();
  const isTrial = useTrial();
  const isBroken = useLive(brokenEngine) !== null;
  const { aiSource, aiBefore, keys, keyVendor } = settings;
  const key = keys[keyVendor];
  const hasKey = key?.state === "works" && key.consentAt !== null;
  // Someone who came from "Choose a source" wants the model to work as soon as it is here.
  const { choose } = useLocalSearchParams<{ choose?: string }>();
  const { items, best } = usePhoneModels();
  const active = activePhoneModel();
  const isComing = active === null && items.some(({ state }) => "have" in state);
  const isOn = isAiOn(settings, isPro);
  const openModels = () => router.push({ pathname: "/settings/models", params: { choose } });
  const goPhone = withPro("aiOnPhone", () => (active === null && best === null ? openModels() : turnOnPhoneAi()));
  const goKey = () => updateSettings({ aiSource: "key" });
  // Back to what worked before. Without Kapka Pro, and on a phone too old for a model, a key that works is all there is.
  const flip = () => (isOn ? turnOffAi() : hasKey && (aiBefore === "key" || !isPro || !hasPhoneModels) ? goKey() : goPhone());
  const strength = active === null ? undefined : t("strengthSize", { name: t(`strength_${active.strength}`), n: inGb(active.bytes, tag) });
  const hasChoice = isOn && hasPhoneModels && hasKey;
  return (
    <SettingsPage title={t("aiSource")}>
      <EngineCard />
      {!isOn || isBroken || isComing || readySource(settings, isPro) !== "rules" ? null : <Banner icon="alert" title={t("sourceNotReady")} />}
      <List plain>
        {hasPhoneModels || hasKey ? <Row title={t("sortWithAi")} isOn={isOn} onPress={flip} /> : null}
        {!hasPhoneModels || hasChoice || isComing ? null : <Row title={t("source_model")} sub={strength} chevron onPress={openModels} />}
        {hasPhoneModels ? null : <Row title={t("source_key")} sub={hasKey ? VENDOR_NAMES[keyVendor] : t("noPhoneAi")} wrap chevron onPress={() => router.push("/settings/key")} />}
      </List>
      {hasChoice ? (
        <View style={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }} accessibilityRole="radiogroup">
          <Source title={t("source_model")} isOn={aiSource === "model"} text={strength} onPress={goPhone} />
          <Source title={t("engine_key", { vendor: VENDOR_NAMES[keyVendor] })} isOn={aiSource === "key"} text={t("keyWhat", { vendor: VENDOR_NAMES[keyVendor] })} onPress={goKey} />
        </View>
      ) : null}
      {isComing ? <View style={{ paddingVertical: 12 }}><DownloadStrip /></View> : null}
      {(isComing || isTrial || hasSaidYes) && isPro && aiSource === "model" && mayAgree() ? <List plain><Row wrap title={t("bridgeSwitch")} sub={t("bridgeWhat")} isOn={isAgreed} onPress={() => (isAgreed ? leaveBridge() : agreeToBridge())} /></List> : null}
      {hasChoice ? <List plain><Row title={t("otherPhoneModels")} chevron onPress={openModels} /></List> : null}
      {aiSource === "model" && !isPro ? <View style={{ paddingTop: 12 }}><ProBanner /></View> : null}
    </SettingsPage>
  );
}

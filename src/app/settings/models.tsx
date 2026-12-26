import { router, useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { Alert, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useLive } from "@/db/client";
import { useSettings } from "@/db/settings";
import { EngineCard } from "@/features/engine-card";
import { ProBanner, withPro } from "@/features/pro";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { inGb } from "@/lib/phone-models";
import { brokenEngine } from "@/services/ai";
import { usePro } from "@/services/entitlement";
import { activateModel, deleteModel, pauseDownload, startDownload, usePhoneModels, type ModelItem } from "@/services/phone-models";
import { useTheme } from "@/theme/theme";
import { Bar, List, Mini, Note, Row, Status } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";
import { toast } from "@/ui/toast";

const Drops = ({ strength }: { strength: number }) => {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 3 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Svg key={n} width={13} height={16} viewBox="0 0 13 16">
          <Path d="M6.5 1.2C8 4 11.8 6.9 11.8 10.2a5.3 5 0 0 1-10.6 0C1.2 6.9 5 4 6.5 1.2Z" fill={n <= strength ? c.accent : "none"} stroke={n <= strength ? c.accent : c.textFaint} strokeWidth={1.4} />
        </Svg>
      ))}
    </View>
  );
};

const Actions = ({ text, children }: { text?: string; children?: ReactNode }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
    {text === undefined ? null : <Txt v="label" tabular style={{ flexGrow: 1, flexShrink: 1, minWidth: 90 }}>{text}</Txt>}
    {children}
  </View>
);

const ModelCard = ({ item: { model, state }, isActive, isBest, isForUse }: { item: ModelItem; isActive: boolean; isBest: boolean; isForUse: boolean }) => {
  const { t, tag } = useI18n();
  const { c, r } = useTheme();
  const gb = (bytes: number): string => inGb(bytes, tag);
  const total = gb(model.bytes);
  const name = t(`strength_${model.strength}`);
  const start = withPro("aiOnPhone", () => startDownload(model, { isForUse }));
  const remove = () => toast(t(deleteModel(model) ? "modelDeletedRules" : "modelDeleted"));
  const askDelete = (bytes: number) => Alert.alert(t("modelDeleteTitle", { name }), t("modelDeleteText", { n: gb(bytes) }), [
    { text: t("cancel"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: remove },
  ]);
  const askMobile = () => Alert.alert(t("useMobileTitle"), t("useMobileText", { name, n: total }), [
    { text: t("cancel"), style: "cancel" }, { text: t("download"), onPress: () => { pauseDownload(model); startDownload(model, { isForUse, mayUseMobile: true }); } },
  ]);
  const have = "have" in state ? state.have : 0;
  const cancel = <Mini title={t("cancel")} onPress={() => { deleteModel(model); }} />;
  const drop = <Mini title={t("delete")} color="danger" onPress={() => askDelete(state.at === "ready" ? model.bytes : have)} />;
  const progress = <Bar progress={have / model.bytes} />;
  const isPaused = state.at === "paused";

  const body = {
    none: () => <Actions><Mini solid icon="download" title={t("download")} onPress={start} /></Actions>,
    waiting: () => {
      const isOffline = state.at === "waiting" && state.isOffline;
      return <><Status icon="wifi" color="warning" text={t(isOffline ? "modelOffline" : "modelWaiting")} /><Actions>{cancel}{isOffline ? null : <Mini title={t("useMobile")} onPress={askMobile} />}</Actions></>;
    },
    downloading: () => <>{progress}<Actions text={t("modelProgress", { have: gb(have), total })}>{cancel}<Mini icon="pause" title={t("pauseIt")} onPress={() => pauseDownload(model)} /></Actions></>,
    checking: () => <Status color="textMuted" text={t("modelChecking")} />,
    paused: () => <>{progress}<Actions text={t("modelPaused", { have: gb(have), total })}><Mini solid icon="play" title={t("resumeIt")} onPress={start} /></Actions></>,
    failed: () => <><Status icon="alert" color="danger" text={t(state.at === "failed" ? `modelFailed_${state.why}` : "modelFailed_other")} /><Actions>{have > 0 ? drop : cancel}<Mini solid icon="refresh" title={t("retry")} onPress={start} /></Actions></>,
    noSpace: () => <><Status icon="alert" color="danger" text={t("modelNoSpace", { n: gb(state.at === "noSpace" ? state.missing : 0) })} /><Actions>{have > 0 ? drop : cancel}<Mini icon="refresh" title={t("checkAgain")} onPress={start} /></Actions></>,
    ready: () => (
      <Actions>
        {isActive ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexGrow: 1 }}><Icon name="check" size={18} /><Txt v="label" weight="600">{t("modelActive")}</Txt></View> : null}
        {drop}
        {isActive ? null : <Mini solid title={t("useIt")} onPress={withPro("aiOnPhone", () => activateModel(model))} />}
      </Actions>
    ),
    unfit: () => <Status icon="alert" color="danger" text={t("modelUnfit")} />,
  }[state.at];

  return (
    // The paused card has room for one button, so "Cancel" is behind a long press and among the actions of VoiceOver.
    <Pressable
      accessible={false} disabled={!isPaused} onLongPress={() => askDelete(have)}
      style={{ gap: 8, padding: 14, borderRadius: r.lg, borderWidth: 2, borderColor: isActive ? c.accent : "transparent", backgroundColor: isActive ? c.accentSoft : c.surfaceAlt }}
    >
      {isBest ? <View style={{ alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: c.accent }}><Txt v="caption" weight="600" color="accentText">{t("modelBest")}</Txt></View> : null}
      <View
        accessible accessibilityRole="header" accessibilityLabel={t("strengthOf", { name, n: model.strength, size: t("inGb", { n: total }) })}
        accessibilityActions={isPaused ? [{ name: "cancel", label: t("cancel") }] : undefined} onAccessibilityAction={() => askDelete(have)}
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}
      >
        <Txt v="heading">{name}</Txt>
        <Drops strength={model.strength} />
        <Txt v="label" color="textMuted" tabular style={{ marginLeft: "auto" }}>{t("inGb", { n: total })}</Txt>
      </View>
      <Txt v="caption" color="textMuted">{`${model.name}, Apache 2.0`}</Txt>
      {body()}
    </Pressable>
  );
};

export default function Models() {
  const { t, tag } = useI18n();
  const { c } = useTheme();
  const { aiSource, phoneModel } = useSettings();
  const { choose } = useLocalSearchParams<{ choose?: string }>();
  const { items, free, best } = usePhoneModels();
  const isPro = usePro();
  const broken = useLive(brokenEngine);
  const isActive = ({ model, state }: ModelItem): boolean => isPro && aiSource === "model" && model.id === phoneModel && state.at === "ready" && broken === null;
  // The recommended one leads, the rest go from light to strong and never jump around while they download.
  const sorted = [...items].sort((a, b) => Number(b.model.id === best?.id) - Number(a.model.id === best?.id));
  const taken = items.reduce((sum, { model, state }) => sum + (state.at === "ready" ? model.bytes : "have" in state ? state.have : 0), 0);
  const beta = <View style={{ paddingHorizontal: 10, paddingVertical: 3, marginRight: 6, borderRadius: 12, backgroundColor: c.surfaceAlt }}><Txt v="caption" weight="600">{t("beta")}</Txt></View>;
  return (
    <SettingsPage title={t("source_model")} right={beta}>
      <ProBanner />
      <EngineCard />
      <View style={{ gap: 10, paddingHorizontal: 16 }}>
        {sorted.map((item) => <ModelCard key={item.model.id} item={item} isActive={isActive(item)} isBest={item.model.id === best?.id} isForUse={choose === "1"} />)}
      </View>
      <Note>{t(taken === 0 ? "modelsFree" : "modelsTake", { n: inGb(taken, tag), free: inGb(free, tag) })}</Note>
      <List plain><Row icon="key" title={t("source_key")} chevron onPress={() => router.push("/settings/key")} /></List>
    </SettingsPage>
  );
}

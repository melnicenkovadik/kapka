import { openBrowserAsync } from "expo-web-browser";
import { Alert, Pressable, View } from "react-native";
import { appleMayHear, letAppleHear, updateSettings, useSettings } from "@/db/settings";
import { Options, SettingsPage } from "@/features/settings-page";
import { useSpeechLanguages } from "@/features/speech-languages";
import { speechLocale as currentLocale, useI18n } from "@/i18n";
import { canHavePhoneSpeech, canPhoneHear, deleteSpeechPack, downloadSpeechPack, SPEECH_PACK_BYTES, useSpeechPack } from "@/services/phone-speech";
import { Banner, Bar, List, Mini, Row, Section } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

const ENGINE_HOME = "https://github.com/dkaraush/tinyasr";
const inMb = (bytes: number): number => Math.round(bytes / 1e6);

export default function SpeechSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const { speechEngine, speechLocale } = settings;
  const isApple = appleMayHear(currentLocale(), settings) === true;
  const pack = useSpeechPack();
  const languages = useSpeechLanguages();
  const total = inMb(SPEECH_PACK_BYTES);

  const download = () => {
    void downloadSpeechPack().then((isReady) => {
      if (!isReady) return;
      updateSettings({ speechEngine: "phone" });
      toast(t("speechPackInUse"));
    });
  };
  const choose = (value: typeof speechEngine) => {
    if (value !== "phone") return updateSettings({ speechEngine: value });
    if (pack.at === "ready") return updateSettings({ speechEngine: "phone" });
    download();
  };
  const remove = () => Alert.alert(t("speechPackDelete"), t("speechPackDeleteText"), [{ text: t("cancel"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: deleteSpeechPack }]);

  // The saved choice stays, but what really works now is shown.
  const working = speechEngine === "phone" && pack.at !== "ready" ? "system" : speechEngine;
  const packText = pack.at === "downloading" ? t("speechPackGoing", { have: inMb(pack.have), n: total }) : pack.at === "ready" ? t("speechPackReady") : t("speechPack", { n: total });
  return (
    <SettingsPage title={t("speechTitle")}>
      <Options value={working} onChange={choose} options={[
        { value: "system", title: t("speech_system"), sub: t("speech_systemText") },
        ...(canHavePhoneSpeech ? [{ value: "phone" as const, title: t("speech_phone"), sub: t("speech_phoneText") }] : []),
      ]} />
      {canHavePhoneSpeech ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
          {pack.at === "downloading" ? <Bar progress={pack.have / SPEECH_PACK_BYTES} /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Txt v="label" color={pack.at === "failed" || pack.at === "noSpace" ? "danger" : "text"} tabular style={{ flex: 1 }}>
              {pack.at === "failed" ? t("speechPackFailed") : pack.at === "noSpace" ? t("speechPackNoSpace") : packText}
            </Txt>
            {pack.at === "downloading" ? <Mini title={t("cancel")} onPress={deleteSpeechPack} />
              : pack.at === "ready" ? <Mini title={t("delete")} color="danger" onPress={remove} />
              : <Mini solid icon={pack.at === "none" ? "download" : "refresh"} title={t(pack.at === "none" ? "download" : "retry")} onPress={download} />}
          </View>
          <Pressable onPress={() => { openBrowserAsync(ENGINE_HOME).catch(showProblem); }} accessibilityRole="link" hitSlop={10}><Txt v="caption" color="textMuted">{t("speechLicences")}</Txt></Pressable>
        </View>
      ) : null}
      {working === "phone" && !canPhoneHear(currentLocale()) ? <Banner icon="alert" title={t("speechPackLanguage")} /> : null}
      <View style={{ height: 12 }} />
      <List><Row icon="cloud" wrap title={t("appleSpeech")} sub={t("appleSpeechText")} isOn={isApple} onPress={() => letAppleHear(currentLocale(), !isApple)} /></List>
      <Section title={t("speechLanguage")} />
      <Options value={speechLocale ?? "app"} onChange={(value) => updateSettings({ speechLocale: value === "app" ? null : value })} options={[{ value: "app", title: t("likeApp") }, ...languages.map(({ id, name }) => ({ value: id, title: name }))]} />
    </SettingsPage>
  );
}

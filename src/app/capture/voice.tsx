import { kapkaNative } from "@modules/kapka-native";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { appleMayHear, letAppleHear, updateSettings, useSettings } from "@/db/settings";
import { Panel } from "@/features/choose-folder";
import { choosePictures } from "@/features/pictures";
import { VoiceHints } from "@/features/voice-hints";
import { SPEECH_LANGUAGES, speechLanguageName } from "@/features/speech-languages";
import { useRecorder } from "@/features/use-recorder";
import { duration, speechLocale, useI18n } from "@/i18n";
import { nameIn } from "@/i18n/langs";
import { findDates } from "@/lib/length";
import { captureRecording, type Picture } from "@/services/capture";
import { deleteDraft, listDrafts } from "@/services/files";
import { canPhoneHear, downloadSpeechPack, isPackLanguage, SPEECH_PACK_BYTES, useSpeechPack } from "@/services/phone-speech";
import { cheer, tap } from "@/services/plans";
import { mustAskAboutApple } from "@/services/speech";
import { useProgress } from "@/services/progress";
import { fontFamily, useTheme } from "@/theme/theme";
import { Button, Chip, IconButton, Screen } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Icon, MarkedText, Txt, type IconName } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

const Script = ({ settled, live }: { settled: string; live: string }) => {
  const { t } = useI18n();
  const theme = useTheme();
  const { c } = theme;
  const look = { fontFamily: fontFamily(theme, "body", "500"), fontSize: 23, lineHeight: 34 };
  if (settled === "" && live === "") return <Text style={[look, { color: c.textFaint }]}>{t("speakNow")}</Text>;
  // Dates are looked up in the whole text, so a phrase that is still being confirmed is marked too.
  const full = [settled, live].filter((part) => part !== "").join(" ");
  const cuts = new Set([0, full.length, settled.length]);
  const dates = findDates(full, new Date());
  dates.forEach(({ from, to }) => { cuts.add(from); cuts.add(to); });
  const points = [...cuts].sort((a, b) => a - b);
  return (
    <MarkedText style={[look, { color: c.text }]} accessibilityLiveRegion="polite" parts={points.slice(0, -1).map((from, index) => ({
      text: full.slice(from, points[index + 1]), isMarked: dates.some((date) => from >= date.from && from < date.to), color: from >= settled.length && live !== "" ? c.textFaint : c.text,
    }))} />
  );
};

const Control = ({ icon, label, name, big = false, disabled = false, onPress }: { icon: IconName; label: string; /** For the screen reader, when it says more. */ name?: string; big?: boolean; disabled?: boolean; onPress: () => void }) => {
  const { c } = useTheme();
  const size = big ? 88 : 60;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={name ?? label} accessibilityState={{ disabled }} style={(state) => ({ width: 104, alignItems: "center", gap: 8, opacity: disabled ? 0.4 : 1, transform: [{ scale: state.pressed ? 0.96 : 1 }] })}>
      <View style={{ height: 88, justifyContent: "center" }}>
        <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: big ? c.record : c.surfaceAlt }}>
          <Icon name={icon} size={big ? 38 : 24} color={big ? "accentText" : "text"} />
        </View>
      </View>
      <Txt v="label" weight="600" center>{label}</Txt>
    </Pressable>
  );
};

/** As long as the toast with "Undo". After a crash in between Home offers the recording again. */
const REGRET = 5500;

/** What was begun on the text page and goes on here. */
type Begun = { text?: string; pictures?: string };

const Recording = ({ locale, begun }: { locale: string; begun: Begun }) => {
  useKeepAwake();
  const { t } = useI18n();
  const theme = useTheme();
  const { c } = theme;
  const [typed] = useState(begun.text ?? "");
  const insets = useSafeAreaInsets();
  const { level: slimeLevel } = useProgress();
  const pack = useSpeechPack();
  const { filming, speechBefore } = useSettings();
  const { state, engine, live, problem, text, bars, level, ms, pause, resume, save: keep, close, drop } = useRecorder(locale, typed);
  const [pictures, setPictures] = useState<Picture[]>(() => (begun.pictures === undefined ? [] : (JSON.parse(begun.pictures) as Picture[])));
  const scroll = useRef<ScrollView>(null);
  const isBusy = state === "saving" || state === "starting";
  const isStuck = state === "blocked";
  const [hasSpoken, setSpoken] = useState(typed !== "");
  if (!hasSpoken && (text.settled !== "" || text.live !== "")) setSpoken(true);

  useEffect(() => {
    if (!isStuck) return;
    // Nothing was recorded, and the text goes back to its page: Home has nothing to rescue.
    void drop().catch((error: unknown) => console.warn("draft", error));
    router.replace({ pathname: "/capture/text", params: { mic: problem === "permission" ? "off" : "broken", text: typed, pictures: JSON.stringify(pictures) } });
  }, [isStuck, problem, typed, pictures, drop]);

  const discard = () => {
    void close().then((draft) => {
      leave();
      if (ms < 500 && typed === "") return deleteDraft(draft);
      const timer = setTimeout(() => { if (listDrafts().includes(draft)) deleteDraft(draft); }, REGRET);
      toast(t("recordingDropped"), t("undo"), () => {
        clearTimeout(timer);
        router.push(`/sorted/${captureRecording(draft, undefined, pictures)}`);
      });
    }).catch(showProblem);
  };
  const save = () => {
    void keep(pictures).then((id) => {
      if (id === null) {
        toast(t("nothingRecorded"));
        return leave();
      }
      cheer();
      router.replace(`/sorted/${id}`);
    }, showProblem);
  };
  const write = () => { void close().then((draft) => router.replace({ pathname: "/capture/text", params: { draft, pictures: JSON.stringify(pictures) } }), showProblem); };
  const add = async (from: "library" | "camera") => {
    // The camera takes the microphone away, so the take is closed properly first.
    const wasOn = state === "recording";
    if (wasOn) await pause();
    const more = await choosePictures(from);
    setPictures((before) => [...before, ...more]);
    if (wasOn) await resume();
  };
  const choosePhoto = () => Alert.alert(t("addPicture"), undefined, [
    { text: t("fromLibrary"), onPress: () => void add("library").catch(showProblem) }, { text: t("fromCamera"), onPress: () => void add("camera").catch(showProblem) }, { text: t("cancel"), style: "cancel" },
  ]);
  /** The language before this one stays a tap away: who speaks two changes them many times a day. */
  const speakIn = (id: string) => updateSettings({ speechLocale: id, speechBefore: locale });
  const chooseLanguage = () => {
    const pick = (id: string | undefined) => { if (id !== undefined && id !== locale) speakIn(id); };
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions({ title: t("speechLanguage"), options: [...SPEECH_LANGUAGES.map((item) => item.name), t("otherLanguages"), t("cancel")], cancelButtonIndex: SPEECH_LANGUAGES.length + 1 },
        (index) => (index === SPEECH_LANGUAGES.length ? router.push("/settings/speech") : pick(SPEECH_LANGUAGES[index]?.id)));
    } else Alert.alert(t("speechLanguage"), undefined, SPEECH_LANGUAGES.slice(0, 2).map((item) => ({ text: item.name, onPress: () => pick(item.id) })));
  };
  const status = engine === "demo" ? (filming ? null : t("demoSpeech")) : live || (engine === "phone" && canPhoneHear(locale)) ? null : t(problem !== null ? "speechUnavailable" : pack.at === "downloading" ? "textAfterPack" : "textAfterSaving");
  if (isStuck) return <Screen />;
  return (
    <Screen style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingLeft: 8, paddingRight: 16, minHeight: 52 }}>
        <IconButton icon="x" label={t("discard")} disabled={state === "saving"} onPress={discard} />
        <View style={{ flexDirection: "row", gap: 6 }}>
          {speechBefore === null || speechBefore === locale ? null : <Chip title={speechLanguageName(speechBefore)} label={`${t("speechLanguage")}: ${speechLanguageName(speechBefore)}`} disabled={isBusy} onPress={() => { tap(); speakIn(speechBefore); }} />}
          <Chip icon="globe" tail="down" title={speechLanguageName(locale)} label={`${t("speechLanguage")}: ${speechLanguageName(locale)}`} onPress={chooseLanguage} />
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingHorizontal: 20 }}>
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: state === "recording" ? c.record : c.textFaint }} />
            <Txt v="label" weight="600" color={state === "recording" ? "record" : "textMuted"}>{t(state === "recording" ? "recording" : state === "paused" ? "paused" : state === "saving" ? "saving" : "starting")}</Txt>
          </View>
          <Text maxFontSizeMultiplier={1.2} accessibilityLabel={duration(ms)} style={{ fontFamily: fontFamily(theme, "mono", "600"), fontSize: 50, lineHeight: 58, letterSpacing: -1.5, color: c.text }}>{duration(ms).padStart(5, "0")}</Text>
        </View>
        <Slime level={slimeLevel} mood={state === "paused" ? "sleepy" : "happy"} size={112} loudness={level} containerStyle={{ marginBottom: -8 }} />
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 22 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {/* It goes with the first word and does not come back in this recording. */}
        <Script settled={[typed, text.settled].filter((part) => part !== "").join("\n\n")} live={text.live} />
        {hasSpoken ? null : <VoiceHints locale={locale} />}
      </ScrollView>
      {status === null ? null : <Txt v="caption" color="textMuted" center style={{ paddingHorizontal: 24 }}>{status}</Txt>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, height: 72, paddingHorizontal: 20, marginBottom: 6 }}>
        <Pressable disabled={isBusy} onPress={() => { tap(); void (state === "paused" ? resume() : pause()).catch(showProblem); }} accessibilityRole="button" accessibilityLabel={t(state === "paused" ? "resume" : "pause")}
          style={(press) => ({ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, opacity: isBusy ? 0.4 : press.pressed ? 0.7 : 1 })}>
          <Icon name={state === "paused" ? "mic" : "pause"} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 3 }} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {bars.map((value, index) => <View key={index} style={{ flex: 1, height: 4 + value * 52, borderRadius: 3, backgroundColor: index > 38 && state === "recording" ? c.record : c.textMuted }} />)}
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end", paddingTop: 8 }}>
        <Control icon="pencil" label={t("filter_text")} disabled={isBusy} onPress={write} />
        <Control icon="check" label={t("save")} big disabled={isBusy} onPress={save} />
        <Control icon={pictures.length === 0 ? "image" : "check"} label={pictures.length === 0 ? t("photo") : `${t("photo")}, ${pictures.length}`} disabled={isBusy} onPress={choosePhoto} />
      </View>
    </Screen>
  );
};

/** "Для української": only the languages at the top of the list have this form here. */
const UK_NAMES = { uk: "української", ru: "російської", en: "англійської", pl: "польської", de: "німецької", es: "іспанської", fr: "французької", it: "італійської" };
const isSpoken = (code: string): code is keyof typeof UK_NAMES => code in UK_NAMES;

/** Asked once for a language that this phone does not know. Closing it records nothing and asks again next time. */
const SpeechChoice = ({ locale, begun, onDone }: { locale: string; begun: Begun; onDone: () => void }) => {
  const { t, lang } = useI18n();
  const code = locale.slice(0, 2);
  // The other languages need an article or a case too, so only those that have been translated fit the sentence.
  const name = lang === "en" ? (kapkaNative?.languageName(code, "en") ?? speechLanguageName(locale)) : isSpoken(code) ? nameIn(lang, { en: "", uk: UK_NAMES[code] }, `speech_${code}`) : undefined;
  const answer = (isAllowed: boolean) => { letAppleHear(locale, isAllowed); onDone(); };
  // The recording does not wait for the pack: its sound becomes text when the pack is here.
  const getPack = () => { void downloadSpeechPack(); answer(false); };
  const hasPack = isPackLanguage(locale);
  return (
    <Screen>
      <Panel isOpen title={name === undefined ? t("appleAskTitle", { language: speechLanguageName(locale) }) : t("speechAskTitle", { language: name })} onClose={begun.text === undefined && begun.pictures === undefined ? leave : () => router.replace({ pathname: "/capture/text", params: begun })}>
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          {hasPack ? <Button icon="download" title={t("getPack", { n: Math.round(SPEECH_PACK_BYTES / 1e6) })} onPress={getPack} /> : null}
          <Button kind={hasPack ? "ghost" : "solid"} title={t("allowApple")} onPress={() => answer(true)} />
          {hasPack ? null : <Button kind="ghost" title={t("ratherType")} onPress={() => router.replace({ pathname: "/capture/text", params: begun })} />}
          <Txt v="caption" color="textMuted" center style={{ paddingTop: 4 }}>{t(hasPack ? "packOrApple" : "onlyApple")}</Txt>
        </View>
      </Panel>
    </Screen>
  );
};

export default function VoiceCapture() {
  const settings = useSettings();
  const begun = useLocalSearchParams<Begun>();
  const locale = settings.speechLocale ?? speechLocale();
  const [checked, setChecked] = useState<{ locale: string; mustAsk: boolean } | null>(null);
  useEffect(() => { mustAskAboutApple(locale).then((mustAsk) => setChecked({ locale, mustAsk }), (error: unknown) => { console.warn("speech choice", error); setChecked({ locale, mustAsk: false }); }); }, [locale]);
  if (checked === null) return <Screen />;
  if (checked.mustAsk && checked.locale === locale && appleMayHear(locale, settings) === undefined) return <SpeechChoice locale={locale} begun={begun} onDone={() => setChecked({ locale, mustAsk: false })} />;
  // WHY the checked language: an empty page in between closed the recording, and what was said so far went to a draft.
  return <Recording locale={checked.locale} begun={begun} />;
}

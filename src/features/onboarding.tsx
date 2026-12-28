import { router } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { updateSettings, useSettings } from "@/db/settings";
import { missAi } from "@/features/ai-start";
import { Panel } from "@/features/choose-folder";
import { connectCalendar, connectReminders } from "@/features/connect";
import { createFirstFolders, FIRST_FOLDERS, OWN_COLOR, type FolderKey } from "@/features/default-folders";
import { DownloadStrip } from "@/features/home-cards";
import { Options } from "@/features/settings-page";
import { SPEECH_LANGUAGES } from "@/features/speech-languages";
import { useStore } from "@/features/use-store";
import { speechLocale, useI18n } from "@/i18n";
import { LANGUAGE_NAMES, LANGUAGES } from "@/i18n/langs";
import { inGb } from "@/lib/phone-models";
import { PERIOD_MONTHS, TRIAL_DAYS } from "@/lib/plans";
import { legalUrl } from "@/features/legal";
import { agreeToBridge, HAS_BRIDGE } from "@/services/bridge";
import { isPro } from "@/services/entitlement";
import { askNotifications } from "@/services/notifications";
import { hasPhoneModels } from "@/services/phone-fit";
import { spaceToFree, turnOnPhoneAi, usePhoneModels, wantedModel } from "@/services/phone-models";
import { downloadSpeechPack } from "@/services/phone-speech";
import { tap } from "@/services/plans";
import { askSpeech } from "@/services/speech";
import { labelColor, useTheme } from "@/theme/theme";
import { Button, Check, IconButton, Mini, Screen, Section, TopBar } from "@/ui/kit";
import { FOOT_AT, Slime } from "@/ui/slime";
import { Icon, textStyle, Txt, type IconName } from "@/ui/text";
import { showProblem } from "@/ui/toast";

type Step = "folders" | "permissions" | "ai" | "note";
/** About AI and its price not a word on a phone that cannot run it. */
const STEPS: readonly Step[] = hasPhoneModels ? ["folders", "permissions", "ai", "note"] : ["folders", "permissions", "note"];
type Saved = { at: Step; folders: FolderKey[]; own: string[] };
// A new name: what an earlier build has written here has other steps.
const KEY = "firstRun6";
const START: Saved = { at: "folders", folders: [], own: [] };
const load = (): Saved => {
  const saved = { ...START, ...(JSON.parse(kvGet(KEY) ?? "{}") as Partial<Saved>) };
  // Moved from a newer iPhone halfway: this one may not have the step.
  return STEPS.includes(saved.at) ? saved : { ...saved, at: "note" };
};

/** Kapka stands on the text: the empty room above it in the drawing is cut off. */
const Hero = ({ level, size, room }: { level: number; size: number; room: number }) => (
  <Slime level={level} size={size} containerStyle={{ alignSelf: "center", marginTop: -size * (FOOT_AT - room), marginBottom: -size * (1 - FOOT_AT - 0.03) }} />
);

type StepProps = { onNext: () => void; onBack: () => void };
const Head = ({ step, left, onSkip }: { step: Step; left: ReactNode; onSkip?: () => void }) => {
  const { t } = useI18n();
  const { c } = useTheme();
  const done = STEPS.indexOf(step) + 1;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 8, paddingRight: 16, gap: 12, zIndex: 1 }}>
      {left}
      <View style={{ flex: 1, flexDirection: "row", gap: 5 }} accessible accessibilityRole="progressbar" accessibilityLabel={t("ofTotal", { done, total: STEPS.length })}>
        {STEPS.map((name, index) => <View key={name} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: index < done ? c.accent : c.border }} />)}
      </View>
      {onSkip === undefined ? null : <Pressable onPress={onSkip} hitSlop={12} accessibilityRole="button"><Txt weight="600" color="accent">{t("skip")}</Txt></Pressable>}
    </View>
  );
};
const Back = ({ onPress }: { onPress: () => void }) => { const { t } = useI18n(); return <IconButton icon="back" label={t("back")} onPress={onPress} />; };
/** The second answer under the main button. */
const Link = ({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) => (
  <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={{ minHeight: 46, justifyContent: "center", opacity: disabled ? 0.4 : 1 }}><Txt weight="600" color="accent" center>{title}</Txt></Pressable>
);
const useFoot = () => ({ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(useSafeAreaInsets().bottom, 16), gap: 4 });

const Languages = ({ onBack }: { onBack: () => void }) => {
  const { t, lang } = useI18n();
  const settings = useSettings();
  return (
    <Screen>
      <TopBar back onBack={onBack} title={t("language")} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <Options value={lang} onChange={(language) => updateSettings({ language })} options={LANGUAGES} />
        <Section title={t("speechLanguage")} />
        <Options value={settings.speechLocale ?? speechLocale()} onChange={(value) => updateSettings({ speechLocale: value })} options={SPEECH_LANGUAGES.map(({ id, name }) => ({ value: id, title: name }))} />
      </ScrollView>
    </Screen>
  );
};

const Tile = ({ icon, title, color, isOn, onPress }: { icon: IconName; title: string; color: string; isOn?: boolean; onPress: () => void }) => {
  const { c, r } = useTheme();
  // Three in a row break the names in the middle once the text is large.
  const isWide = useWindowDimensions().fontScale > 1.2;
  return (
    <Pressable onPress={onPress} accessibilityRole={isOn === undefined ? "button" : "checkbox"} accessibilityState={isOn === undefined ? undefined : { checked: isOn }} accessibilityLabel={title}
      style={(state) => ({ flexBasis: isWide ? "46%" : "30%", flexGrow: 1, maxWidth: isWide ? "49%" : "32%", minHeight: 92, padding: 8, gap: 6, alignItems: "center", justifyContent: "center", borderRadius: r.lg, borderWidth: 2, borderColor: isOn === undefined ? c.border : "transparent", backgroundColor: isOn === undefined ? "transparent" : isOn ? c.mark : c.surfaceAlt, transform: [{ scale: state.pressed ? 0.97 : 1 }] })}>
      <Icon name={icon} size={26} paint={isOn === true ? c.markText : color} />
      <Txt weight="600" center numberOfLines={2} style={{ fontSize: 16, lineHeight: 20, color: isOn === undefined ? c.accent : isOn ? c.markText : c.text }}>{title}</Txt>
      {isOn === true ? <View style={{ position: "absolute", right: 7, top: 7, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: c.markText }}><Icon name="check" size={14} color="mark" /></View> : null}
    </Pressable>
  );
};

const Folders = ({ saved, onChange, onNext, onSkip }: { saved: Saved; onChange: (patch: Partial<Saved>) => void; onNext: () => void; onSkip: () => void }) => {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const { c, r } = theme;
  const foot = useFoot();
  const { height } = useWindowDimensions();
  const [isChoosing, setChoosing] = useState(false);
  // Every name typed here stays as a tile, also when it is not chosen any more.
  const [own, setOwn] = useState(saved.own);
  const [name, setName] = useState<string | null>(null);
  const count = saved.folders.length + saved.own.length;
  const flip = (key: FolderKey) => { tap(); onChange({ folders: saved.folders.includes(key) ? saved.folders.filter((item) => item !== key) : [...saved.folders, key] }); };
  const flipOwn = (title: string) => { tap(); onChange({ own: saved.own.includes(title) ? saved.own.filter((item) => item !== title) : [...saved.own, title] }); };
  const add = () => {
    const title = (name ?? "").trim();
    setName(null);
    if (title === "") return;
    const same = (other: string): boolean => other.toLowerCase() === title.toLowerCase();
    const known = FIRST_FOLDERS.find(({ key }) => same(t(key)));
    if (known !== undefined) { if (!saved.folders.includes(known.key)) flip(known.key); return; }
    const old = own.find(same);
    if (old === undefined) setOwn([...own, title]);
    if (!saved.own.some(same)) flipOwn(old ?? title);
  };
  if (isChoosing) return <Languages onBack={() => setChoosing(false)} />;
  return (
    <Screen>
      <Head step="folders" left={<IconButton icon="globe" label={`${t("language")}: ${LANGUAGE_NAMES[lang]}`} onPress={() => setChoosing(true)} />} onSkip={onSkip} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 14 }}>
          <View>
            <Hero level={1} size={Math.min(250, height * 0.29)} room={0.47} />
            <Txt v="display" center accessibilityRole="header">{t("whatAbout")}</Txt>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {FIRST_FOLDERS.map(({ key, icon, color }) => <Tile key={key} icon={icon} title={t(key)} color={c[color]} isOn={saved.folders.includes(key)} onPress={() => flip(key)} />)}
            {own.map((title) => <Tile key={title} icon="folder" title={title} color={labelColor(OWN_COLOR, theme)} isOn={saved.own.includes(title)} onPress={() => flipOwn(title)} />)}
            <Tile icon="plus" title={t("ownFolder")} color={c.accent} onPress={() => setName("")} />
          </View>
        </ScrollView>
        {name === null ? null : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.bg }}>
            <TextInput value={name} onChangeText={setName} autoFocus maxLength={40} returnKeyType="done" submitBehavior="submit" onSubmitEditing={add} onBlur={add} accessibilityLabel={t("ownFolder")} selectionColor={c.accent}
              style={[textStyle(theme, "body"), { flex: 1, minHeight: 50, paddingHorizontal: 16, borderRadius: r.md, borderWidth: 2, borderColor: c.accent, backgroundColor: c.surfaceAlt, color: c.text, fontSize: 18, lineHeight: undefined }]} />
            <Mini solid title={t("add")} onPress={add} style={{ minHeight: 50, paddingHorizontal: 20 }} />
          </View>
        )}
      </KeyboardAvoidingView>
      {name === null ? <View style={foot}><Button title={count === 0 ? t("continue") : t("createFolders", { n: count })} onPress={onNext} /></View> : null}
    </Screen>
  );
};

type Part = "speech" | "bell" | "calendar";
const PARTS: readonly Part[] = ["speech", "bell", "calendar"];
/** One button asks for everything. What is refused stays for later, without a word of blame. */
const Permissions = ({ onNext, onBack }: StepProps) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const foot = useFoot();
  const { height } = useWindowDimensions();
  const [now, setNow] = useState<Part | null>(null);
  const [results, setResults] = useState<Partial<Record<Part, boolean>>>({});
  const work: Record<Part, () => Promise<boolean>> = {
    speech: async () => {
      const { granted } = await askSpeech();
      if (granted) void downloadSpeechPack();
      return granted;
    },
    bell: async () => (await askNotifications()).granted,
    calendar: async () => {
      const isCalendar = await connectCalendar(true);
      return (await connectReminders(true)) || isCalendar;
    },
  };
  const allow = async () => {
    tap();
    for (const part of PARTS) {
      setNow(part);
      // One thing that fails must not stop the others.
      const isDone = await work[part]().catch((error: unknown) => { console.warn("first run", part, error); return false; });
      setResults((before) => ({ ...before, [part]: isDone }));
    }
    setNow(null);
    onNext();
  };
  const rows: Record<Part, [IconName, string, string]> = {
    speech: ["mic", t("permHear"), t("permHearWhat")], bell: ["bell", t("permRemind"), t("notifications")], calendar: ["calendar", t("permSee"), t("calendarAndReminders")],
  };
  return (
    <Screen>
      <Head step="permissions" left={<Back onPress={onBack} />} onSkip={now === null ? onNext : undefined} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 14 }}>
        <View><Hero level={1} size={Math.min(250, height * 0.29)} room={0.47} /><Txt v="display" center accessibilityRole="header">{t("letMe")}</Txt></View>
        <View style={{ gap: 10 }}>
          {PARTS.map((part) => {
            const [icon, title, what] = rows[part];
            const result = results[part];
            return (
              <View key={part} accessible accessibilityLabel={`${title}. ${what}`} accessibilityValue={result === undefined ? undefined : { text: t(result ? "on" : "notYet") }} style={{ flexDirection: "row", alignItems: "center", gap: 16, padding: 18, borderRadius: r.lg, backgroundColor: c.surfaceAlt }}>
                <Round icon={icon} size={50} />
                <View style={{ flex: 1, gap: 2 }}><Txt v="heading">{title}</Txt><Txt>{what}</Txt></View>
                {now === part ? <ActivityIndicator color={c.accent} /> : result === undefined ? null : result ? <Icon name="check" color="success" /> : <Txt v="label" color="textMuted">{t("notYet")}</Txt>}
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View style={foot}><Button title={t("allow")} disabled={now !== null} onPress={() => { allow().catch(showProblem); }} /></View>
    </Screen>
  );
};
const Round = ({ icon, size, isPale = false }: { icon: IconName; size: number; isPale?: boolean }) => {
  const { c } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: isPale ? c.accentSoft : c.mark }}><Icon name={icon} size={size / 2} color={isPale ? "accent" : "markText"} /></View>;
};

const What = ({ icon, isPale, title, text }: { icon: IconName; isPale?: boolean; title: string; text: string }) => {
  const { c, r } = useTheme();
  return (
    <View accessible style={{ flexDirection: "row", gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: r.lg, backgroundColor: c.surfaceAlt }}>
      <Round icon={icon} size={42} isPale={isPale} />
      <View style={{ flex: 1, gap: 2 }}><Txt weight="700" style={{ lineHeight: 22 }}>{title}</Txt><Txt style={{ fontSize: 16, lineHeight: 21 }}>{text}</Txt></View>
    </View>
  );
};
/** Two ways out and Kapka in the middle: Apple's window was closed, or there is no room for the model. */
const Solo = ({ title, text, onBack, children }: { title: string; text: string; onBack: () => void; children: ReactNode }) => {
  const foot = useFoot();
  const { height } = useWindowDimensions();
  return (
    <Screen>
      <Head step="ai" left={<Back onPress={onBack} />} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, paddingBottom: 12, gap: 12 }}>
        <Hero level={GROWN} size={Math.min(400, height * 0.45)} room={0.7} />
        <Txt v="display" center accessibilityRole="header">{title}</Txt>
        <Txt center style={{ fontSize: 18, lineHeight: 26 }}>{text}</Txt>
      </ScrollView>
      <View style={foot}>{children}</View>
    </Screen>
  );
};
/** Its third look. */
const GROWN = 21;

const PhoneAi = ({ onNext, onBack }: StepProps) => {
  const { t, tag, lang } = useI18n();
  const foot = useFoot();
  const { height } = useWindowDimensions();
  const { best } = usePhoneModels();
  const { plans, mayTry, isSale, isAway, isLoading, busy, priceOf, buy } = useStore(() => undefined);
  const [isCancelled, setCancelled] = useState(false);
  const [missing, setMissing] = useState(spaceToFree);
  const [isAgreed, setAgreed] = useState(false);
  const [isReading, setReading] = useState(false);
  // Free days that were used before cannot be offered again, and nothing else is sold here.
  const isUsed = plans.proTrialAt !== null && !isPro();
  const isPassed = useRef(false);
  const pass = () => { if (isPassed.current) return; isPassed.current = true; onNext(); };
  useEffect(() => {
    if (isPro()) return;
    // The store or the internet is silent: Home asks once more.
    if (isAway) missAi();
    if (isAway || isUsed) pass();
  }, [isAway, isUsed]); // eslint-disable-line react-hooks/exhaustive-deps -- `pass` runs once by itself
  useEffect(() => { const subscription = AppState.addEventListener("change", (state) => { if (state === "active") setMissing(spaceToFree()); }); return () => subscription.remove(); }, []);
  const start = async () => {
    tap();
    if (!isPro()) {
      const outcome = await buy("trial");
      if (outcome === "cancelled" || outcome === "refused") return setCancelled(true);
      // Somebody else has to agree, or the store did not answer.
      if (outcome !== "purchased") { missAi(); return pass(); }
    }
    if (isPro()) {
      // Nobody gets here without the tick: the button is off until then. Who does not want it skips the step and turns AI on in Settings, where the switch is off.
      if (HAS_BRIDGE) agreeToBridge();
      turnOnPhoneAi();
    }
    pass();
  };
  const go = () => { setCancelled(false); start().catch(showProblem); };
  const wanted = best ?? wantedModel();
  if (wanted === null) return null;
  const size = inGb(wanted.bytes, tag);
  if (missing > 0) return (
    <Solo title={t("freeUp", { n: new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(Math.ceil(missing / 1e8) / 10) })} text={t(isPro() ? "freeUpTextPro" : "freeUpText", { n: size, d: TRIAL_DAYS })} onBack={onBack}>
      <Button title={t("checkAgain")} onPress={() => { tap(); setMissing(spaceToFree()); }} />
      <Link title={t("goWithoutAi")} onPress={onNext} />
    </Solo>
  );
  if (isCancelled) return (
    <Solo title={t("withoutAi")} text={t("withoutAiText")} onBack={() => setCancelled(false)}>
      <Button title={t("turnOnFree")} busy={busy !== null} onPress={go} />
      <Link title={t("goWithoutAi")} disabled={busy !== null} onPress={onNext} />
    </Solo>
  );
  const price = priceOf("period");
  const isOff = busy !== null || (isLoading && !isPro());
  // "I accept the [terms] and …": the word in brackets opens them.
  const agreeLine = t("agreeLine").split(/[[\]]/);
  const read = () => { tap(); setReading(true); };
  const toggle = () => { tap(); setAgreed(!isAgreed); };
  return (
    <Screen>
      <Head step="ai" left={<Back onPress={onBack} />} onSkip={busy === null ? onNext : undefined} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, paddingBottom: 12 }}>
        <Hero level={GROWN} size={Math.min(400, height * 0.45)} room={0.7} />
        <Txt v="display" center accessibilityRole="header" style={{ fontSize: 40, lineHeight: 46, paddingTop: 16 }}>{isPro() ? t("aiWillLive") : t("daysFree", { n: TRIAL_DAYS })}</Txt>
        {mayTry && price !== null ? <Txt center style={{ paddingTop: 10, fontSize: 18, lineHeight: 26 }}>{isSale ? t("thenForever", { price }) : t("thenPrice", { price, n: PERIOD_MONTHS })}</Txt> : null}
      </ScrollView>
      <View style={foot}>
        {HAS_BRIDGE ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 6, paddingBottom: 12 }}>
            <Check isOn={isAgreed} label={agreeLine.join("")} onPress={toggle} />
            <Txt onPress={toggle} style={{ flex: 1, fontSize: 16, lineHeight: 21, paddingVertical: 8 }}>
              {agreeLine[0]}<Txt weight="600" color="accent" accessibilityRole="link" onPress={read} style={{ fontSize: 16, lineHeight: 21, textDecorationLine: "underline" }}>{agreeLine[1]}</Txt>{agreeLine[2]}
            </Txt>
          </View>
        ) : null}
        <Button title={t(HAS_BRIDGE ? "startNow" : "startLater")} disabled={HAS_BRIDGE && !isAgreed} busy={isOff} onPress={go} />
      </View>
      <Panel isOpen={isReading} title={t("termsShort")} onClose={() => setReading(false)}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          <What icon="globe" isPale title={t("firstDays", { n: TRIAL_DAYS })} text={t("bridgeGoes")} />
          <What icon="device" title={t("afterThat")} text={`${t("staysOnPhone")} (${t("inGb", { n: size })})`} />
          {mayTry && price !== null ? <What icon="clock" isPale title={t("daysFree", { n: TRIAL_DAYS })} text={t("daysFreeRest", { price })} /> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 20 }}>
            {(["terms", "privacy"] as const).map((page) => <Link key={page} title={t(page === "terms" ? "terms" : "privacyPolicy")} onPress={() => { openBrowserAsync(legalUrl(page, lang)).catch(showProblem); }} />)}
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16 }}><Button title={t("close")} onPress={() => setReading(false)} /></View>
      </Panel>
    </Screen>
  );
};

type Page = "/capture/voice" | "/capture/text";
const FirstNote = ({ onBack, onDone }: { onBack: () => void; onDone: (page?: Page) => void }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [isBusy, setBusy] = useState(false);
  const speak = () => {
    tap();
    setBusy(true);
    // Without the microphone the same first note is typed.
    askSpeech().then(({ granted }) => onDone(granted ? "/capture/voice" : "/capture/text"), (error: unknown) => { showProblem(error); onDone("/capture/text"); });
  };
  return (
    <Screen style={{ paddingBottom: Math.max(insets.bottom, 20) }}>
      <Head step="note" left={<Back onPress={onBack} />} onSkip={() => onDone()} />
      <DownloadStrip isPlain />
      <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 20 }}>
        <View style={{ backgroundColor: c.elevated, borderRadius: r.pill, paddingVertical: 10, paddingHorizontal: 18, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}><Txt weight="600">{t("sayExample")}</Txt></View>
        <Slime level={1} size={Math.min(280, height * 0.32)} />
        <Txt v="display" center accessibilityRole="header" style={{ paddingVertical: 14 }}>{t("firstNote")}</Txt>
      </View>
      <View style={{ alignItems: "center", gap: 14 }}>
        <Pressable onPress={speak} disabled={isBusy} accessibilityRole="button" accessibilityLabel={t("recordVoice")} style={(state) => ({ width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", backgroundColor: c.record, transform: [{ scale: state.pressed ? 0.96 : 1 }] })}>
          <Icon name="mic" size={38} color="accentText" />
        </Pressable>
        <Mini icon="pencil" title={t("ratherType")} disabled={isBusy} onPress={() => onDone("/capture/text")} style={{ minHeight: 44 }} />
      </View>
    </Screen>
  );
};

/** The first run: every step can be skipped, and the first note is real. Closed halfway, the same step opens again. */
export function Onboarding() {
  const [saved, setSaved] = useState(load);
  const save = (patch: Partial<Saved>) => {
    const next = { ...saved, ...patch };
    write(() => kvSet(KEY, JSON.stringify(next)));
    setSaved(next);
  };
  const move = (by: 1 | -1) => () => save({ at: STEPS[STEPS.indexOf(saved.at) + by] ?? saved.at });
  const finish = (page?: Page) => {
    write(() => {
      createFirstFolders(saved.folders, saved.own);
      kvDelete(KEY);
      updateSettings({ onboarded: true });
    });
    // The app itself mounts in place of these screens first.
    if (page !== undefined) setTimeout(() => router.push(page), 350);
  };
  switch (saved.at) {
    case "folders": return <Folders saved={saved} onChange={save} onNext={move(1)} onSkip={() => save({ folders: [], own: [], at: "permissions" })} />;
    case "permissions": return <Permissions onNext={move(1)} onBack={move(-1)} />;
    case "ai": return <PhoneAi onNext={move(1)} onBack={move(-1)} />;
    case "note": return <FirstNote onBack={move(-1)} onDone={finish} />;
  }
}

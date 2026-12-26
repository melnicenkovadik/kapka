import Constants from "expo-constants";
import { router, type Href } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useLive } from "@/db/client";
import { updateSettings, useSettings } from "@/db/settings";
import { canLock, confirmOwner } from "@/features/lock";
import { openSettings } from "@/features/pictures";
import { SettingsPage } from "@/features/settings-page";
import { useNow } from "@/features/use-now";
import { speechLanguageName } from "@/features/speech-languages";
import { speechLocale, useI18n } from "@/i18n";
import { LANGUAGE_NAMES } from "@/i18n/langs";
import { iconName } from "@/features/icon-name";
import { DAY } from "@/lib/dates";
import { hasPeriod, proTrialEnd, TRIAL_DAYS } from "@/lib/plans";
import { isAiOn } from "@/services/ai";
import { getPlans, usePro } from "@/services/entitlement";
import { VENDOR_NAMES } from "@/services/keys";
import { notificationsAllowed } from "@/services/notifications";
import { hasPhoneModels } from "@/services/phone-fit";
import { useProgress } from "@/services/progress";
import { isQa as readQa } from "@/services/speech";
import { getAppIconName } from "expo-alternate-app-icons";
import { styleName, useTheme } from "@/theme/theme";
import { legalUrl } from "@/features/legal";
import { List, Mini, Note, Row, Section } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";
import { showProblem } from "@/ui/toast";

export default function Settings() {
  const { t, lang, dayMonth } = useI18n();
  const { c, r } = useTheme();
  const settings = useSettings();
  const isPro = usePro();
  const plans = useLive(getPlans);
  const now = useNow();
  const period = hasPeriod(plans, now) ? plans.period : null;
  const trialEnd = proTrialEnd(plans, now);
  const planLine = plans.pro ? t("foreverYours") : period !== null ? t(period.willRenew ? "renewsOn" : "worksUntil", { date: dayMonth(period.endsAt) })
    : trialEnd !== null ? t("freeDaysLeft", { n: Math.ceil((trialEnd - now) / DAY) }) : plans.proTrialAt === null ? t("freeDays", { n: TRIAL_DAYS }) : t("trialOverTitle");
  const [isAllowed, setAllowed] = useState(true);
  useEffect(() => { notificationsAllowed().then(setAllowed, (error: unknown) => console.warn("notifications", error)); }, []);
  const [icon] = useState(() => (getAppIconName() ?? "ink").toLowerCase());
  // Not for people who got the app from Apple.
  const [isQa, setQa] = useState(false);
  useEffect(() => { readQa().then(setQa, showProblem); }, []);
  const go = (href: Href) => () => router.push(href);
  const browse = (url: string) => () => { openBrowserAsync(url).catch(showProblem); };
  const lock = async () => {
    if (!(await canLock())) return openSettings(t("noPasscode"), t("noPasscodeText"));
    if (await confirmOwner()) updateSettings({ lock: !settings.lock });
  };
  const { level } = useProgress();
  const link = <Icon name="link" size={18} color="textFaint" />;
  return (
    <SettingsPage tab title={t("settings")}>
      {isPro || hasPhoneModels ? <Pressable onPress={go(isPro ? "/settings/plan" : "/paywall")} accessibilityRole="button" accessibilityLabel={`Kapka Pro, ${planLine}`}
        style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 16, marginBottom: 14, paddingHorizontal: 14, borderRadius: r.lg, backgroundColor: c.accentSoft }}>
        <View style={{ flex: 1, paddingVertical: 12 }}><Txt v="heading">Kapka Pro</Txt><Txt v="label">{planLine}</Txt></View>
        {plans.pro || period !== null || !hasPhoneModels ? <Icon name="chevron" size={18} /> : <Mini solid title={t("prices")} onPress={go("/paywall")} />}
      </Pressable> : null}
      <List plain>
        <Row title={t("about")} chevron onPress={go("/settings/about")} />
        <Row title="Kapka" value={t("level", { n: level })} chevron onPress={go("/slime")} />
      </List>
      <Section title={t("aiAndVoice")} />
      <List plain>
        <Row title={t("aiSource")} value={!isAiOn(settings, isPro) ? t("off") : settings.aiSource === "key" ? VENDOR_NAMES[settings.keyVendor] : t("source_onPhone")} chevron onPress={go("/settings/ai")} />
        <Row title={t("speechLanguage")} value={speechLanguageName(speechLocale())} chevron onPress={go("/settings/speech")} />
      </List>
      {hasPhoneModels ? null : <Note>{t("noPhoneAi")}</Note>}
      <Section title={t("theApp")} />
      <List plain>
        <Row title={t("language")} value={LANGUAGE_NAMES[lang]} chevron onPress={go("/settings/language")} />
        <Row title={t("appearance")} value={styleName(settings.style, lang)} chevron onPress={go("/settings/appearance")} />
        <Row title={t("notifications")} value={t(settings.notifications && isAllowed ? "on" : "off")} chevron onPress={go("/settings/notifications")} />
        <Row title={t("calendarAndReminders")} value={settings.calendarSync || settings.remindersSync ? t("on") : undefined} chevron onPress={go("/settings/calendar")} />
        <Row title={t("appIcon")} value={iconName(icon, lang)} chevron onPress={go("/settings/icon")} />
      </List>
      <Section title={t("privacy")} />
      <List plain>
        <Row title={t("lockWithFaceId")} isOn={settings.lock} onPress={() => { lock().catch(showProblem); }} />
        <Row title={t("dataAndExport")} chevron onPress={go("/settings/data")} />
      </List>
      <Section title={t("planAndSupport")} />
      <List plain>
        {/* The card above is gone, and what was bought on another phone is restored there. */}
        {isPro || hasPhoneModels ? null : <Row title={t("yourPlan")} chevron onPress={go("/settings/plan")} />}
        <Row title={t("help")} chevron onPress={go("/settings/help")} />
        <Row title={t("contact")} trail={link} onPress={browse(legalUrl("support", lang))} />
        {/* TODO[STORE]: a row "Rate Kapka" with expo-store-review when the app is in the App Store */}
        <Row title={t("privacyPolicy")} trail={link} onPress={browse(legalUrl("privacy", lang))} />
        <Row title={t("terms")} trail={link} onPress={browse(legalUrl("terms", lang))} />
        {isQa ? <Row title={t("developer")} chevron onPress={go("/settings/developer")} /> : null}
      </List>
      <Txt v="caption" color="textFaint" center style={{ paddingTop: 16 }}>{t("version", { version: Constants.expoConfig?.version ?? "1.0.0", build: Constants.expoConfig?.ios?.buildNumber ?? "1" })}</Txt>
    </SettingsPage>
  );
}

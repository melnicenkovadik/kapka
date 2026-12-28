import { Redirect, router, useLocalSearchParams } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { legalUrl } from "@/features/legal";
import { closeAndRun } from "@/features/pro";
import { useNow } from "@/features/use-now";
import { useStore } from "@/features/use-store";
import { useI18n, type PlainKey } from "@/i18n";
import { DAY } from "@/lib/dates";
import { hasPeriod, PERIOD_MONTHS, proTrialEnd, TRIAL_DAYS, type ProductId } from "@/lib/plans";
import { useCanAskAll } from "@/services/ask-all";
import { isPro } from "@/services/entitlement";
import { hasPhoneModels } from "@/services/phone-fit";
import { tidyModel } from "@/services/phone-models";
import { cancelTestPlan, store } from "@/services/store";
import { useTheme } from "@/theme/theme";
import { Button, Screen, TopBar, useFill } from "@/ui/kit";
import { Icon, Txt, type IconName } from "@/ui/text";
import { showProblem } from "@/ui/toast";

const BENEFITS: [IconName, PlainKey][] = [["calendar", "proPlans"], ["comb", "proText"], ["drop", "proAsk"], ["search", "proFind"], ["broom", "proTidy"]];
/** Nobody pays for what this phone will never do. */
const SHOWN = BENEFITS.filter(([, key]) => key !== "proTidy" || tidyModel !== null);
/** The test store has no App Store page to cancel on. */
const manage = () => (store.kind === "test" ? cancelTestPlan() : void Linking.openURL("https://apps.apple.com/account/subscriptions").catch(showProblem));

const Price = ({ price, term, isSolid, isBusy, disabled, onPress }: { price: string | null; term: string; isSolid: boolean; isBusy: boolean; disabled: boolean; onPress: () => void }) => {
  const { c, r } = useTheme();
  const fill = useFill();
  const color = isSolid && price !== null ? "accentText" : "text";
  return (
    <Pressable onPress={onPress} disabled={disabled || price === null} accessibilityRole="button" accessibilityLabel={price === null ? term : `${price} ${term}`} accessibilityState={{ disabled: disabled || price === null, busy: isBusy }}
      style={(state) => ({ flex: 1, minHeight: 74, alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: r.lg, backgroundColor: isSolid && price !== null ? c.accent : fill, opacity: disabled && !isBusy ? 0.5 : state.pressed ? 0.8 : 1 })}>
      {isBusy ? <ActivityIndicator color={c[color]} /> : price === null ? <View style={{ width: 84, height: 22, borderRadius: r.sm, backgroundColor: c.border }} /> : <Txt v="heading" color={color} style={{ fontSize: 22, lineHeight: 28 }}>{price}</Txt>}
      {isBusy ? null : <Txt weight="600" color={color} style={{ fontSize: 15 }}>{term}</Txt>}
    </Pressable>
  );
};

function Paywall() {
  const { t, longDate, dayMonth, lang } = useI18n();
  const { c, r } = useTheme();
  const insets = useSafeAreaInsets();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const now = useNow();
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
  // The lock sheet that led here has nothing to say any more.
  const done = () => (from === "lock" ? closeAndRun(2) : leave());
  const { plans, isAway, busy, isOff, problem, mayTry, isSale, priceOf, buy, restore, retry } = useStore((id) => { if (id !== "lifetime" || !willRenew) done(); });
  const canFind = useCanAskAll();
  const period = hasPeriod(plans, now) ? plans.period : null;
  const willRenew = period?.willRenew === true;
  const trialEnd = proTrialEnd(plans, now);
  const [monthly, forever] = [priceOf("period"), priceOf("lifetime")];
  const title = plans.pro ? t("proForever") : period !== null ? t("proWorks") : trialEnd !== null ? t("proFreeFor", { n: Math.ceil((trialEnd - now) / DAY) }) : plans.proTrialAt !== null ? t("proDaysOver", { n: TRIAL_DAYS }) : "Kapka Pro";
  const line = period === null ? null : plans.pro ? (willRenew ? t("cancelOr", { price: monthly ?? "", date: dayMonth(period.endsAt) }) : null)
    : willRenew ? t("willRenew", { price: monthly ?? "", date: longDate(period.endsAt) }) : t("worksTill", { date: longDate(period.endsAt) });
  const isAlarm = plans.pro && line !== null;
  const small = plans.pro || willRenew || monthly === null ? null : mayTry ? `${t("trialEndsItself", { n: TRIAL_DAYS })}${isSale ? "" : ` ${t("renewsUntil", { price: monthly })}`}` : isSale ? null : t("renewsEvery", { price: monthly, n: PERIOD_MONTHS });
  const tile = (id: ProductId, isSolid: boolean) => <Price key={id} price={id === "period" ? monthly : forever} term={id === "period" ? t("forMonths", { n: PERIOD_MONTHS }) : t("forGood")} isSolid={isSolid} isBusy={busy === id} disabled={isOff} onPress={() => void buy(id)} />;
  return (
    <Screen>
      <TopBar close onBack={leave} right={<Pressable onPress={() => void restore().then((isFound) => { if (isFound && isPro()) done(); })} disabled={busy !== null} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("restorePurchases")} style={{ paddingHorizontal: 8 }}><Txt weight="600" color="accent">{t("restorePurchasesShort")}</Txt></Pressable>} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20, gap: 14 }}>
        <Txt v="title" accessibilityRole="header" style={{ fontSize: 34, lineHeight: 40 }}>{title}</Txt>
        {line === null ? null : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: -4, padding: 14, borderRadius: r.md, backgroundColor: isAlarm ? "transparent" : c.accentSoft, borderWidth: isAlarm ? 1.5 : 0, borderColor: c.danger }}>
            <Icon name={isAlarm ? "alert" : "repeat"} color={isAlarm ? "danger" : "text"} /><Txt weight="600" color={isAlarm ? "danger" : "text"} style={{ flex: 1 }}>{line}</Txt>
          </View>
        )}
        <View style={{ gap: 14, paddingTop: 4 }}>
          {SHOWN.filter(([, key]) => key !== "proFind" || canFind).map(([icon, key]) => <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><Icon name={icon} color="accent" /><Txt weight="500" style={{ flex: 1, fontSize: 18, lineHeight: 24 }}>{t(key)}</Txt></View>)}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 12), gap: 8 }}>
        {problem === null ? null : <Txt weight="600" color={problem === "purchaseFailed" ? "danger" : "text"} center accessibilityLiveRegion="polite">{t(problem)}</Txt>}
        {plans.pro ? <Button title={t(isAlarm ? "cancelInStore" : "ready")} onPress={isAlarm ? manage : leave} /> : isAway ? (
          <><Txt color="textMuted" center>{t("pricesAway")}</Txt><Button kind="ghost" icon="refresh" title={t("again")} onPress={retry} /></>
        ) : (
          <>
            {mayTry ? <Button title={t("freeDays", { n: TRIAL_DAYS })} busy={busy === "trial"} disabled={isOff} onPress={() => void buy("trial")} /> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>{willRenew || isSale ? tile("lifetime", !mayTry) : [tile("period", false), tile("lifetime", !mayTry && monthly !== null)]}</View>
            {willRenew ? <Button kind="ghost" title={t("managePlan")} onPress={manage} /> : null}
          </>
        )}
        {small === null ? null : <Txt v="caption" color="textMuted" center style={{ paddingHorizontal: 24 }}>{small}</Txt>}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 24, paddingTop: 2 }}>
          {(["terms", "privacy"] as const).map((page) => <Pressable key={page} hitSlop={12} accessibilityRole="link" onPress={() => { openBrowserAsync(legalUrl(page, lang)).catch(showProblem); }}><Txt v="caption" weight="500" color="accent">{t(page === "terms" ? "termsShort" : "privacyShort")}</Txt></Pressable>)}
        </View>
        {store.kind === "test" ? <Txt v="caption" color="textFaint" center>{t("testStore")}</Txt> : null}
      </View>
    </Screen>
  );
}

/** Nothing is sold where no model runs, also by a link. "Your plan" still restores what was bought on another phone. */
export default function PaywallPage() {
  return hasPhoneModels ? <Paywall /> : <Redirect href="/settings/plan" />;
}

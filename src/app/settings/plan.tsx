import { useState } from "react";
import { Linking } from "react-native";
import { useLive } from "@/db/client";
import { legalUrl } from "@/features/legal";
import { openPrices } from "@/features/pro";
import { SettingsPage } from "@/features/settings-page";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { hasPeriod, proTrialEnd } from "@/lib/plans";
import { getPlans } from "@/services/entitlement";
import { hasPhoneModels } from "@/services/phone-fit";
import { cancelTestPlan, store } from "@/services/store";
import { Button, List, Note, Row } from "@/ui/kit";
import { showProblem, toast } from "@/ui/toast";

export default function Plan() {
  const { t, lang, longDate } = useI18n();
  const plans = useLive(getPlans);
  const now = useNow();
  const [isBusy, setBusy] = useState(false);
  const restore = () => {
    setBusy(true);
    store.restore().then((isFound) => toast(t(isFound ? "restoredPlan" : "nothingToRestore")), showProblem).finally(() => setBusy(false));
  };
  const open = (url: string) => () => { Linking.openURL(url).catch(showProblem); };
  const period = hasPeriod(plans, now) ? plans.period : null;
  const trialEnd = proTrialEnd(plans, now);
  const isTest = store.kind === "test";
  const hasAnything = plans.pro || trialEnd !== null || period !== null;
  return (
    <SettingsPage title={t("yourPlan")}>
      <List>
        {hasAnything ? null : <Row icon="heart" title={t("freePlan")} />}
        {plans.pro ? <Row icon="heart" title="Kapka Pro" sub={t("foreverYours")} /> : period !== null ? <Row icon="heart" title="Kapka Pro" sub={t(period.willRenew ? "renewsOn" : "endsOn", { date: longDate(period.endsAt) })} /> : trialEnd !== null ? <Row icon="heart" title="Kapka Pro" sub={t("trialUntil", { date: longDate(trialEnd) })} /> : null}
        {period !== null || (isTest && hasAnything) ? <Row icon="gear" title={t(isTest ? "endTestPlan" : "managePlan")} chevron={!isTest} onPress={isTest ? cancelTestPlan : open("https://apps.apple.com/account/subscriptions")} /> : null}
        <Row icon="undo" title={t("restorePurchases")} disabled={isBusy} onPress={restore} />
        <Row icon="cart" title={t("purchaseProblem")} sub={t("purchaseProblemText")} chevron onPress={open("https://reportaproblem.apple.com")} />
        <Row icon="chat" title={t("contact")} chevron onPress={open(legalUrl("support", lang))} />
      </List>
      {isTest ? <Note>{t("testStore")}</Note> : null}
      {plans.pro || !hasPhoneModels ? null : <Button title={t("seePlans")} onPress={() => openPrices()} style={{ margin: 16 }} />}
    </SettingsPage>
  );
}

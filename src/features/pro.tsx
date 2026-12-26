import { router } from "expo-router";
import { i18n, useI18n } from "@/i18n";
import { canTidy, readySource } from "@/services/ai";
import { isPro, usePro } from "@/services/entitlement";
import { hasPhoneModels } from "@/services/phone-fit";
import { bestModel, isModelComing, spaceForTidy, tidyModel, turnOnPhoneAi } from "@/services/phone-models";
import { forgetLastTidy, startTidy } from "@/services/tidy";
import { Banner } from "@/ui/kit";
import { showProblem, toast } from "@/ui/toast";

/** What the person can reach for without Kapka Pro; the sheet calls it by this name. */
export const LOCKED = ["act_fix", "act_shorten", "act_clarify", "act_summarize", "act_tone", "act_continue", "act_custom", "tidyUp", "aiOnPhone", "assistants"] as const;
export type Locked = (typeof LOCKED)[number];

let wanted: (() => void) | null = null;
/** The sheet closed without a purchase: forget what the person reached for. */
export const dropWanted = (): void => { wanted = null; };
/**
 * The plan is there: close the sheets that sold it and do what the person reached for, without a second tap.
 * WHY in one step: iOS then swaps the pages itself. Waiting for the page underneath to "appear" never ends under a low sheet, it was visible all along.
 */
export const closeAndRun = (screens: number): void => {
  const run = wanted;
  wanted = null;
  router.dismiss(screens);
  // "Restore purchases" also finds free days that are over.
  if (isPro()) run?.();
};
export const openPrices = (): void => router.push("/paywall");
/** One small sheet for everything that is locked. Where no model runs nothing is sold: the page says that a key does the same. */
export const openLock = (what: Locked, run: () => void): void => {
  if (!hasPhoneModels) return router.push("/settings/ai?choose=1");
  wanted = run;
  router.push({ pathname: "/lockpro", params: { what } });
};
/** Runs what belongs to Kapka Pro, or says that it does. */
export const withPro = (what: Locked, run: () => void) => (): void => (isPro() ? run() : openLock(what, run));
/** Runs what only a model can do. Without one it says what is missing: Kapka Pro, the download, or a choice of the source. */
export const withAi = (what: Locked, run: () => void) => (): void => {
  if (readySource() !== "rules") return run();
  if (!isPro()) return openLock(what, withAi(what, run));
  if (!isModelComing()) {
    if (bestModel() === null) return router.push("/settings/ai?choose=1");
    turnOnPhoneAi();
    if (readySource() !== "rules") return run();
  }
  toast(i18n().t("aiLoading"));
};

/** Works where the person stands, with a row that shows how far it is. Its page says which model is missing. A phone that cannot run that model is not sold Kapka Pro for it: there only a key helps, and a key is free. Nor does one without the space for it: the page says how much to free first. */
export const openTidy = (): void => {
  // The page tells about the last one while that is remembered.
  const open = () => { forgetLastTidy(); if (canTidy()) startTidy().catch(showProblem); else router.push("/tidy"); };
  if (canTidy() || isPro() || tidyModel === null || spaceForTidy() > 0) open();
  else openLock("tidyUp", open);
};

export const ProBanner = () => {
  const { t } = useI18n();
  return usePro() || !hasPhoneModels ? null : <Banner icon="lock" title={t("inPro", { name: t("aiOnPhone") })} action={t("prices")} onAction={openPrices} />;
};

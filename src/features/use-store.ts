import { useCallback, useEffect, useState } from "react";
import { useLive } from "@/db/client";
import { getSettings } from "@/db/settings";
import { useI18n } from "@/i18n";
import { TRIAL_DAYS, type ProductId } from "@/lib/plans";
import { getPlans, isPro } from "@/services/entitlement";
import { cheer } from "@/services/plans";
import { store, type Product, type PurchaseOutcome } from "@/services/store";
import { toast } from "@/ui/toast";

/** Prices and purchases for the three places that sell: the page with prices, the lock sheet and the first run. */
export const useStore = (onBought: (id: ProductId) => void) => {
  const { t, lang } = useI18n();
  const plans = useLive(getPlans);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [isAway, setAway] = useState(false);
  const [busy, setBusy] = useState<ProductId | "restore" | null>(null);
  const [problem, setProblem] = useState<"purchaseFailed" | "storeSilent" | "waitsApproval" | null>(null);
  const load = useCallback(() => store.products().then((found) => {
    if (found.length === 0) throw new Error("No products");
    setProducts(found);
  }).catch((error: unknown) => {
    console.warn("store", error);
    setAway(true);
  }), []);
  useEffect(() => { void load(); }, [load]);

  // The store writes "$7.99"; all languages but English expect "7,99 $".
  const priceOf = (id: ProductId): string | null => {
    const price = products?.find((item) => item.id === id)?.price;
    return price === undefined ? null : lang === "en" ? price : price.replace(/^([$€])(\d+)\.(\d+)$/, "$2,$3\u00A0$1");
  };
  const lost = (error: unknown) => { console.warn("purchase", error); setProblem("storeSilent"); };
  /** Null: the store did not answer. */
  const buy = async (id: ProductId): Promise<PurchaseOutcome | null> => {
    setBusy(id);
    setProblem(null);
    try {
      const outcome = await store.purchase(id);
      if (outcome === "refused") setProblem("purchaseFailed");
      if (outcome === "pending") setProblem("waitsApproval");
      if (outcome !== "purchased") return outcome;
      // The store gives the free days again to whoever had them before, and by the date of the first time they are over.
      if (!isPro()) return outcome;
      cheer();
      // The first run goes straight on to the microphone, and the message would lie on top of it.
      if (getSettings().onboarded) toast(id === "trial" ? t("welcomeTrial", { n: TRIAL_DAYS }) : t("welcomePro"));
      onBought(id);
      return outcome;
    } catch (error) {
      lost(error);
      return null;
    } finally {
      setBusy(null);
    }
  };
  const restore = async (): Promise<boolean> => {
    setBusy("restore");
    try {
      const isFound = await store.restore();
      toast(t(isFound ? "restoredPlan" : "nothingToRestore"));
      return isFound;
    } catch (error) {
      lost(error);
      return false;
    } finally {
      setBusy(null);
    }
  };
  return {
    plans, isLoading: products === null && !isAway, isAway: products === null && isAway, busy, problem,
    /** Nothing can be tapped while the store works or somebody else has to agree. */
    isOff: busy !== null || problem === "waitsApproval",
    mayTry: plans.proTrialAt === null && !plans.pro && plans.period === null && priceOf("trial") !== null,
    /** For the price of the subscription one can have it forever: then only that is offered. Nobody should pick by mistake what is charged again. */
    isSale: priceOf("period") !== null && priceOf("period") === priceOf("lifetime"),
    priceOf, buy, restore, retry: () => { setAway(false); void load(); },
  };
};

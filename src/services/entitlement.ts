import { useLive, write } from "@/db/client";
import { kvGet, kvSet } from "@/db/kv";
import { hasPro, isTrialOver, NO_PLANS, proTrialEnd, type Plans } from "@/lib/plans";

const KEY = "plans";
export const getPlans = (): Plans => {
  const raw = kvGet(KEY);
  return raw === null ? NO_PLANS : { ...NO_PLANS, ...(JSON.parse(raw) as Partial<Plans>) };
};
export const setPlans = (plans: Plans): void => write(() => kvSet(KEY, JSON.stringify(plans)));

/** Everything a downloaded model does. The rest of the app is free. */
export const isPro = (): boolean => hasPro(getPlans(), Date.now());
export const usePro = (): boolean => useLive(isPro);
export const useTrial = (): boolean => useLive(() => proTrialEnd(getPlans(), Date.now()) !== null);

const TOLD = "trialOverTold";
export const closeTrialOver = (): void => write(() => kvSet(TOLD, "1"));
export const useTrialOver = (): boolean => useLive(() => kvGet(TOLD) === null && isTrialOver(getPlans(), Date.now()));

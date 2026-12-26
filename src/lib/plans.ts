import { DAY } from "./dates";

/** The App Store has periods of 1, 2, 3, 6 and 12 months. Change it here only; the product is `kapka_pro_<n>m`. */
export const PERIOD_MONTHS = 3;
export const TRIAL_DAYS = 7;

export type ProductId = "trial" | "period" | "lifetime";
/** Kapka Pro: forever, for a period, or the free days. Those are a free purchase whose days the app counts itself. */
export type Plans = { pro: boolean; proTrialAt: number | null; period: { endsAt: number; willRenew: boolean } | null };

export const NO_PLANS: Plans = { pro: false, proTrialAt: null, period: null };

export const hasPeriod = ({ period }: Plans, now: number): boolean => period !== null && period.endsAt > now;
/** Null when the trial was never started or is over. */
export const proTrialEnd = ({ proTrialAt }: Plans, now: number): number | null => {
  const end = proTrialAt === null ? 0 : proTrialAt + TRIAL_DAYS * DAY;
  return end > now ? end : null;
};
export const hasPro = (plans: Plans, now: number): boolean => plans.pro || proTrialEnd(plans, now) !== null || hasPeriod(plans, now);
/** The free days are over and nothing was bought: Home says so once. */
export const isTrialOver = (plans: Plans, now: number): boolean => plans.proTrialAt !== null && !hasPro(plans, now);

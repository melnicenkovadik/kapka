import Purchases, { PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesPackage } from "react-native-purchases";
import { write } from "@/db/client";
import { kvGet, kvSet } from "@/db/kv";
import { addMonths } from "@/lib/dates";
import { NO_PLANS, PERIOD_MONTHS, type Plans, type ProductId } from "@/lib/plans";
import { getPlans, setPlans } from "./entitlement";
import { HAS_STORE, RC_KEY } from "./store-key";

export type Product = { id: ProductId; price: string };
export type PurchaseOutcome = "purchased" | "cancelled" | /** A parent or a bank has to agree first. */ "pending" | /** The store says that nothing was charged. */ "refused";
type Store = {
  kind: "test" | "revenuecat";
  products(): Promise<Product[]>;
  purchase(id: ProductId): Promise<PurchaseOutcome>;
  /** True when something was found. */
  restore(): Promise<boolean>;
};

/** What the test store has to answer instead: "cancelled", "refused", "pending", "sale" (forever costs as much as the period), or "silent" for a shop that cannot be reached. Written into the database by hand. */
const toldTo = (): string | null => kvGet("testStoreSays");
/** Behaves like a real store without charging: purchases survive a restart and can be restored. */
const testStore: Store = {
  kind: "test",
  products: async () => toldTo() === "silent" ? [] : [{ id: "trial", price: "$0" }, { id: "period", price: "$4.99" }, { id: "lifetime", price: toldTo() === "sale" ? "$4.99" : "$14.99" }],
  purchase: async (id) => {
    await new Promise((resolve) => { setTimeout(resolve, 700); });
    const told = toldTo();
    if (told === "cancelled" || told === "refused" || told === "pending") return told;
    if (told !== null && told !== "sale") throw new Error("The test store is silent");
    const now = Date.now();
    const plans = getPlans();
    const next: Plans = id === "lifetime" ? { ...plans, pro: true }
      : id === "trial" ? { ...plans, proTrialAt: plans.proTrialAt ?? now }
        : { ...plans, period: { endsAt: addMonths(now, PERIOD_MONTHS).getTime(), willRenew: true } };
    write(() => {
      kvSet("testReceipt", JSON.stringify(next));
      setPlans(next);
    });
    return "purchased";
  },
  restore: async () => {
    const receipt = kvGet("testReceipt");
    if (receipt === null) return false;
    setPlans({ ...NO_PLANS, ...(JSON.parse(receipt) as Partial<Plans>) });
    return true;
  },
};

const PRODUCTS: Record<string, ProductId> = { kapka_pro_trial: "trial", [`kapka_pro_${PERIOD_MONTHS}m`]: "period", kapka_pro_lifetime: "lifetime" };
/** Google adds the base plan after a colon. */
const productOf = (identifier: string): ProductId | undefined => PRODUCTS[identifier.split(":")[0] ?? ""];

/**
 * A build that is only for checking the way of a new person (`EXPO_PUBLIC_FRESH=1`): what this Apple account bought before is not seen until it is bought here again.
 * WHY: in TestFlight a one-time purchase stays with the account for ever, also after the app was deleted. A build for the App Store has nothing of this.
 */
const asNew = (plans: Plans): Plans => {
  if (kvGet("fresh_restored") !== null) return plans;
  const at = (id: ProductId): number | null => { const raw = kvGet(`fresh_${id}`); return raw === null ? null : Number(raw); };
  const [trial, period] = [at("trial"), at("period")];
  return { pro: plans.pro && at("lifetime") !== null, proTrialAt: trial, period: period === null ? null : plans.period ?? { endsAt: addMonths(period, PERIOD_MONTHS).getTime(), willRenew: true } };
};
const applyCustomer = (info: CustomerInfo): boolean => {
  const { pro } = info.entitlements.active;
  const bought = info.nonSubscriptionTransactions.map((item) => ({ id: productOf(item.productIdentifier), at: Date.parse(item.purchaseDate) }));
  // The store never ends a one-time product, so the days of the trial count from its first purchase.
  const trials = bought.filter(({ id }) => id === "trial").map(({ at }) => at);
  const ends = pro?.expirationDateMillis ?? null;
  const all: Plans = {
    // One entitlement tells about one product only, so somebody who has both is asked about by the purchase itself.
    pro: pro !== undefined && ((ends === null && productOf(pro.productIdentifier) !== "trial") || bought.some(({ id }) => id === "lifetime")),
    proTrialAt: trials.length === 0 ? null : Math.min(...trials),
    period: pro === undefined || ends === null ? null : { endsAt: ends, willRenew: pro.willRenew },
  };
  const plans = process.env.EXPO_PUBLIC_FRESH === "1" ? asNew(all) : all;
  setPlans(plans);
  return plans.pro || plans.proTrialAt !== null || plans.period !== null;
};
const packages = async (): Promise<PurchasesPackage[]> => (await Purchases.getOfferings()).current?.availablePackages ?? [];

const revenueCat: Store = {
  kind: "revenuecat",
  products: async () => {
    const found = await packages();
    return found.flatMap(({ product }): Product[] => {
      const id = productOf(product.identifier);
      return id === undefined ? [] : [{ id, price: product.priceString }];
    });
  },
  purchase: async (id) => {
    const found = (await packages()).find((item) => productOf(item.product.identifier) === id);
    if (found === undefined) return "refused";
    try {
      const { customerInfo } = await Purchases.purchasePackage(found);
      if (process.env.EXPO_PUBLIC_FRESH === "1") write(() => kvSet(`fresh_${id}`, String(Date.now())));
      applyCustomer(customerInfo);
      return "purchased";
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
      if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return "cancelled";
      if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return "pending";
      if (code === PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR || code === PURCHASES_ERROR_CODE.PURCHASE_INVALID_ERROR || code === PURCHASES_ERROR_CODE.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR) return "refused";
      throw error;
    }
  },
  restore: async () => {
    const info = await Purchases.restorePurchases();
    if (process.env.EXPO_PUBLIC_FRESH === "1") write(() => kvSet("fresh_restored", "1"));
    return applyCustomer(info);
  },
};

export const store: Store = HAS_STORE ? revenueCat : testStore;

export const startStore = (): void => {
  if (store.kind !== "revenuecat") return;
  Purchases.configure({ apiKey: RC_KEY });
  Purchases.addCustomerInfoUpdateListener(applyCustomer);
};

/** The test store has no App Store page to cancel on, so everything just ends here. */
export const cancelTestPlan = (): void => setPlans(NO_PLANS);

import { beforeEach, expect, it, vi } from "vitest";
import { DAY } from "@/lib/dates";
import { hasPro, type Plans } from "@/lib/plans";

type Info = { entitlements: { active: Record<string, unknown> }; nonSubscriptionTransactions: { productIdentifier: string; purchaseDate: string }[] };
const world = vi.hoisted(() => ({ plans: null as unknown, customer: null as unknown, bought: [] as unknown[], packages: [] as unknown[], kv: new Map<string, string>() }));
vi.mock("@/db/client", () => ({ write: (change: () => void) => change() }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => { world.kv.set(key, value); } }));
vi.mock("./store-key", () => ({ HAS_STORE: true, RC_KEY: "appl_test" }));
vi.mock("./entitlement", () => ({ getPlans: () => world.plans, setPlans: (plans: unknown) => { world.plans = plans; } }));
vi.mock("react-native-purchases", () => ({
  PURCHASES_ERROR_CODE: {},
  default: {
    getOfferings: async () => ({ current: { availablePackages: world.packages } }),
    purchasePackage: async (item: unknown) => { world.bought.push(item); return { customerInfo: world.customer }; },
    restorePurchases: async () => world.customer,
  },
}));
const { store } = await import("./store");

const START = Date.parse("2026-12-24T10:00:00Z");
const bought = (...ids: string[]) => ids.map((productIdentifier) => ({ productIdentifier, purchaseDate: "2026-12-24T10:00:00Z" }));
const restored = async (info: Info): Promise<Plans> => { world.customer = info; await store.restore(); return world.plans as Plans; };
beforeEach(() => { world.bought = []; world.kv.clear(); });

it("the trial gives Pro for seven days without an entitlement", async () => {
  const plans = await restored({ entitlements: { active: {} }, nonSubscriptionTransactions: bought("kapka_pro_trial") });
  expect(plans).toEqual({ pro: false, proTrialAt: START, period: null });
  expect([hasPro(plans, START), hasPro(plans, START + 7 * DAY - 1), hasPro(plans, START + 7 * DAY)]).toEqual([true, true, false]);
});
it("the period ends on its day, the lifetime does not, nothing bought is no Pro", async () => {
  const pro = (productIdentifier: string, expirationDateMillis: number | null) => ({ entitlements: { active: { pro: { productIdentifier, expirationDateMillis, willRenew: true } } }, nonSubscriptionTransactions: [] });
  const period = await restored(pro("kapka_pro_3m", START + 90 * DAY));
  expect([hasPro(period, START), hasPro(period, START + 90 * DAY)]).toEqual([true, false]);
  expect(hasPro(await restored(pro("kapka_pro_lifetime", null)), START + 9999 * DAY)).toBe(true);
  expect(hasPro(await restored({ entitlements: { active: {} }, nonSubscriptionTransactions: [] }), START)).toBe(false);
});
it("packages are found by the product, whatever they are called", async () => {
  const pack = (identifier: string, product: string) => ({ identifier, product: { identifier: product, priceString: product } });
  world.packages = [pack("$rc_three_month", "kapka_pro_3m"), pack("$rc_lifetime", "kapka_pro_lifetime"), pack("anything", "kapka_pro_trial"), pack("$rc_annual", "somebody_else")];
  world.customer = { entitlements: { active: {} }, nonSubscriptionTransactions: bought("kapka_pro_trial") };
  expect((await store.products()).map(({ id }) => id)).toEqual(["period", "lifetime", "trial"]);
  expect(await store.purchase("trial")).toBe("purchased");
  expect(world.bought).toEqual([world.packages[2]]);
});
it("a build for checking the way of a new person does not see what the account bought before", async () => {
  vi.stubEnv("EXPO_PUBLIC_FRESH", "1");
  world.packages = [{ product: { identifier: "kapka_pro_trial" } }];
  world.customer = { entitlements: { active: { pro: { productIdentifier: "kapka_pro_lifetime", expirationDateMillis: null, willRenew: false } } }, nonSubscriptionTransactions: bought("kapka_pro_trial", "kapka_pro_lifetime") };
  await store.purchase("trial");
  expect(world.plans).toMatchObject({ pro: false, period: null });
  expect(hasPro(world.plans as Plans, Date.now())).toBe(true);
  expect(await store.restore()).toBe(true);
  expect(world.plans).toMatchObject({ pro: true });
  vi.unstubAllEnvs();
});

import { beforeEach, expect, it, vi } from "vitest";
import { DAY } from "@/lib/dates";

const world = vi.hoisted(() => ({ kv: new Map<string, string>(), hasPhoneModels: true, spaceForTidy: 0 }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => world.kv.set(key, value) }));
vi.mock("@/db/client", () => ({ write: (change: () => unknown) => change(), useLive: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: vi.fn(), dismiss: vi.fn() } }));
vi.mock("react-native-purchases", () => ({ default: {}, PURCHASES_ERROR_CODE: {} }));
vi.mock("@/services/store-key", () => ({ HAS_STORE: false, RC_KEY: "" }));
vi.mock("@/services/phone-models", () => ({ tidyModel: {}, spaceForTidy: () => world.spaceForTidy }));
vi.mock("@/services/phone-fit", () => ({ get hasPhoneModels() { return world.hasPhoneModels; } }));
vi.mock("@/services/ai", () => ({ canTidy: () => false }));
vi.mock("@/i18n", () => ({}));
vi.mock("@/services/tidy", () => ({ forgetLastTidy: vi.fn() }));
vi.mock("@/ui/kit", () => ({}));
vi.mock("@/ui/toast", () => ({}));
const { router } = await import("expo-router");
const { closeAndRun, openTidy, withPro } = await import("./pro");
const { store } = await import("@/services/store");

beforeEach(() => { world.kv.clear(); vi.useFakeTimers(); });

it("25: restoring free days that are over does not run what belongs to Pro", async () => {
  void store.purchase("trial");
  await vi.advanceTimersByTimeAsync(1000);
  vi.advanceTimersByTime(8 * DAY);
  const run = vi.fn();
  withPro("aiOnPhone", run)();
  expect(await store.restore()).toBe(true);
  closeAndRun(2);
  expect(run).not.toHaveBeenCalled();
});
it("25: a purchase does run it", async () => {
  const run = vi.fn();
  withPro("aiOnPhone", run)();
  void store.purchase("lifetime");
  await vi.advanceTimersByTimeAsync(1000);
  closeAndRun(1);
  expect(run).toHaveBeenCalledOnce();
});
it("does not sell Tidy up while there is no space for its model", () => {
  openTidy();
  expect(router.push).toHaveBeenLastCalledWith({ pathname: "/lockpro", params: { what: "tidyUp" } });
  world.spaceForTidy = 2e9;
  openTidy();
  expect(router.push).toHaveBeenLastCalledWith("/tidy");
});
it("sells nothing where no model runs, and still takes a purchase from another phone", async () => {
  world.hasPhoneModels = false;
  const run = vi.fn();
  withPro("aiOnPhone", run)();
  expect(router.push).toHaveBeenLastCalledWith("/settings/ai?choose=1");
  world.kv.set("testReceipt", JSON.stringify({ pro: true }));
  expect(await store.restore()).toBe(true);
  withPro("aiOnPhone", run)();
  expect(run).toHaveBeenCalledOnce();
});

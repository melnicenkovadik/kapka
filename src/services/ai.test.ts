import { expect, it, vi } from "vitest";

const GB = 1e9;
const world = vi.hoisted(() => ({ fuse: null as string | null, free: 100e9, memory: 0, files: new Set<string>(), settings: { aiSource: "model", phoneModel: "gemma4-e2b" as string | null, keyVendor: "openai", keys: {} as Record<string, { consentAt: number | null }> }, isPro: true, isBridgeOpen: false, bridge: async (): Promise<string> => "bridge", fetched: 0 }));
vi.mock("@modules/kapka-native", () => ({ kapkaNative: { get memoryBytes() { return world.memory; }, modelFetched: () => world.fetched, addListener: vi.fn() } }));
vi.mock("expo-file-system", () => {
  class File { constructor(_: unknown, public name: string) {} get exists() { return world.files.has(this.name); } }
  class Directory { exists = true; }
  return { File, Directory, Paths: { document: "", get availableDiskSpace() { return world.free; } } };
});
vi.mock("react", () => ({ useSyncExternalStore: vi.fn() }));
vi.mock("react-native", () => ({ AppState: {} }));
vi.mock("@/db/client", () => ({ write: vi.fn() }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => (key === "engineFuse" ? world.fuse : null) }));
vi.mock("@/db/settings", () => ({ getSettings: () => world.settings, updateSettings: vi.fn() }));
vi.mock("@/i18n", () => ({ i18n: vi.fn() }));
vi.mock("@/ui/toast", () => ({ showProblem: vi.fn(), toast: vi.fn() }));
vi.mock("./notifications", () => ({}));
vi.mock("./phone-speech", () => ({}));
vi.mock("./phone-ai", () => ({ phoneTextModel: ({ id }: { id: string }) => ({ engine: `local/${id}`, structure: async () => "phone", place: vi.fn() }) }));
vi.mock("./bridge", () => ({ BRIDGE_ENGINE: "bridge", bridgeModel: { engine: "bridge", structure: () => world.bridge() }, isBridgeOpen: () => world.isBridgeOpen }));
vi.mock("./keys", () => ({}));
vi.mock("./entitlement", () => ({ isPro: () => world.isPro }));

/** A phone with this much memory, both models on its disk. */
const phone = async (memory: number) => {
  vi.resetModules();
  world.memory = memory * GB;
  world.files = new Set(["qwen3.5-2b.gguf", "gemma4-e2b.gguf"]);
  return { ...(await import("./ai")), ...(await import("./phone-models")), ...(await import("./phone-fit")) };
};

it("tidies up only with a model that knows folders, or with a key", async () => {
  const { canTidy, tidyModel } = await phone(7.9);
  const { settings } = world;
  expect(tidyModel?.id).toBe("gemma4-e2b");
  const can = (patch: object, isPro = true) => canTidy({ ...settings, ...patch } as never, isPro);
  expect([can({}), can({ phoneModel: "qwen3.5-2b" }), can({ phoneModel: null }), can({ aiSource: "rules" })]).toEqual([true, false, false, false]);
  // The model belongs to Kapka Pro, a key does not.
  const key = { aiSource: "key", keys: { openai: { consentAt: 1 } } };
  expect([can({}, false), can(key, false), can({ ...key, keys: { openai: { consentAt: null } } })]).toEqual([false, true, false]);
});
it("a phone with 6 GB has no model for it, so the prices do not promise it", async () => {
  const { canTidy, hasPhoneModels, tidyModel } = await phone(5.9);
  expect([hasPhoneModels, tidyModel, canTidy({ ...world.settings, phoneModel: "qwen3.5-2b" } as never, true)]).toEqual([true, null, false]);
});
it("a phone with 4 GB runs no model, so Kapka Pro is not sold there and a key still works", async () => {
  const { canTidy, hasPhoneModels } = await phone(3.9);
  expect([hasPhoneModels, canTidy({ ...world.settings, aiSource: "key", keys: { openai: { consentAt: 1 } } } as never, false)]).toEqual([false, true]);
});
it("a model that failed three times in a row gives way to the rules until the person decides", async () => {
  const { brokenEngine, canTidy, readySource } = await phone(7.9);
  expect([readySource(), brokenEngine()]).toEqual(["model", null]);
  world.fuse = JSON.stringify({ id: "gemma4-e2b", fails: 3 });
  expect([readySource(), canTidy(), brokenEngine()?.id]).toEqual(["rules", false, "gemma4-e2b"]);
  // Another model has its own count.
  expect(readySource({ ...world.settings, phoneModel: "qwen3.5-2b" } as never)).toBe("model");
  world.fuse = null;
});
it("offers a lighter model only where there is one", async () => {
  const { lighterThan } = await phone(7.9);
  const { PHONE_MODELS } = await import("@/lib/phone-models");
  expect(PHONE_MODELS.map((model) => lighterThan(model)?.id ?? null)).toEqual([null, "qwen3.5-2b"]);
});

it("in the first days the internet comes first, with a yes and with Kapka Pro, and the phone steps in when it is silent", async () => {
  const { activeModel, canTidy, ownSource, readySource } = await phone(7.9);
  world.files = new Set();
  const { settings } = world;
  const at = (patch: object, isPro = true) => readySource({ ...settings, phoneModel: null, ...patch } as never, isPro);
  world.isBridgeOpen = true;
  world.fetched = 1000;
  expect([at({}), at({}, false), at({ aiSource: "rules" }), at({ aiSource: "key", keys: { openai: { consentAt: 1 } } })]).toEqual(["bridge", "rules", "rules", "key"]);
  expect(canTidy({ ...settings, phoneModel: null } as never, true)).toBe(true);
  world.settings = { ...settings, phoneModel: null };
  expect((await activeModel())?.engine).toBe("bridge");
  world.isBridgeOpen = false;
  expect([at({}), await activeModel()]).toEqual(["rules", null]);
  world.isBridgeOpen = true;
  // The model is here and the days are not over: still the internet, but many notes at once stay on the phone.
  world.files = new Set(["gemma4-e2b.gguf"]);
  world.settings = settings;
  expect([at({ phoneModel: "gemma4-e2b" }), ownSource(), (await activeModel({ isForMany: true }))?.engine]).toEqual(["bridge", "model", "local/gemma4-e2b"]);
  const model = await activeModel();
  expect([await model?.structure({} as never), model?.engine, model?.place]).toEqual(["bridge", "bridge", undefined]);
  world.bridge = () => Promise.reject(new Error("no internet"));
  expect([await model?.structure({} as never), model?.engine, typeof model?.place]).toEqual(["phone", "local/gemma4-e2b", "function"]);
  // Called off by the person: nobody else is asked.
  await expect((await activeModel())?.structure({} as never, { signal: AbortSignal.abort() })).rejects.toThrow("no internet");
  world.isBridgeOpen = false;
  expect(readySource()).toBe("model");
  Object.assign(world, { settings, isBridgeOpen: false, fetched: 0 });
});

it("says which model will really be here: the one that is, the one on its way, or what fits the free space", async () => {
  const { modelToCome, spaceForTidy } = await phone(7.9);
  const { settings } = world;
  expect(modelToCome("qwen3.5-2b")?.id).toBe("qwen3.5-2b");
  world.files = new Set();
  expect([modelToCome(null)?.id, spaceForTidy()]).toEqual(["gemma4-e2b", 0]);
  world.free = 2.5 * GB;
  expect([modelToCome(null)?.id, spaceForTidy() > 0]).toEqual(["qwen3.5-2b", true]);
  world.free = 1 * GB;
  expect(modelToCome(null)).toBeNull();
  // Half of the medium one is here already, so that is what goes on.
  world.free = 100 * GB;
  world.fetched = 6e8;
  const half = await phone(7.9);
  world.files = new Set();
  expect(half.modelToCome(null)?.id).toBe("qwen3.5-2b");
  Object.assign(world, { fetched: 0, settings });
});

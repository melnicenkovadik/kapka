import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PhoneModel } from "@/lib/phone-models";

type Result = Record<string, unknown>;
const world = vi.hoisted(() => ({ kv: new Map<string, string>(), results: [] as (Record<string, unknown> | Error)[], loads: 0, failLoad: false, leave: undefined as (() => void) | undefined, state: "active", watchers: new Set<(state: string) => void>() }));
const next = (): Result => {
  world.leave?.();
  const result = world.results.length > 1 ? world.results.shift() : world.results[0];
  if (result instanceof Error || result === undefined) throw result ?? new Error("no answer");
  return result;
};
vi.mock("llama.rn", () => ({ initLlama: async () => {
  world.loads += 1;
  if (world.failLoad) throw new Error("Failed to load model");
  return { tokenize: async () => ({ tokens: [1, 2, 3] }), completion: async () => next(), stopCompletion: async () => undefined, release: async () => undefined };
} }));
vi.mock("react-native", () => ({ AppState: { get currentState() { return world.state; }, addEventListener: (_: string, watcher: (state: string) => void) => { world.watchers.add(watcher); return { remove: () => world.watchers.delete(watcher) }; } } }));
vi.mock("@/ui/toast", () => ({ showProblem: vi.fn() }));
vi.mock("@/db/client", () => ({ write: (change: () => unknown) => change() }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => world.kv.set(key, value), kvDelete: (key: string) => world.kv.delete(key) }));
vi.mock("./phone-models", () => ({ modelPath: () => "model.gguf" }));
const go = (state: string): void => { world.state = state; [...world.watchers].forEach((watcher) => watcher(state)); };

const whole: Result = { content: "Перший абзац.\n\nДругий абзац.", truncated: false, context_full: false, stopped_limit: false, interrupted: false, stopped_eos: true };
/** What the library gives back when the graphics failed: no error and no mark. */
const broken: Result = { ...whole, content: "", stopped_eos: false };
let ai: typeof import("./phone-ai");
let fuse: typeof import("./engine-fuse");
beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "warn").mockReturnValue();
  world.watchers.clear();
  world.kv.clear();
  Object.assign(world, { results: [whole], loads: 0, failLoad: false, leave: undefined, state: "active" });
  ai = await import("./phone-ai");
  fuse = await import("./engine-fuse");
});
const fix = () => ai.phoneTextModel({ id: "test" } as PhoneModel).edit({ text: "перший абзац\n\nдругий абзац", action: "fix", locale: "uk-UA" });

it("a finished answer is taken", async () => {
  expect(await fix()).toBe("Перший абзац.\n\nДругий абзац.");
});
it.each(["stopped_limit", "context_full", "truncated", "interrupted"])("10: an answer cut off in the middle is refused: %s", async (reason) => {
  world.results = [{ ...whole, [reason]: true }];
  await expect(fix()).rejects.toBeInstanceOf(ai.TooLong);
});
it("the model is loaded anew after the graphics failed: the loaded one would refuse every next question", async () => {
  world.results = [broken, whole];
  expect(await fix()).toBe("Перший абзац.\n\nДругий абзац.");
  expect(world.loads).toBe(2);
});
it("half a text without the mark of the end never takes the place of the whole one", async () => {
  world.results = [{ ...whole, content: "Перший аб", stopped_eos: false }];
  await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
  expect(world.loads).toBe(2);
});
it("a model that does not load and an error of the library are the engine, not a bad answer", async () => {
  world.results = [new Error("Context is busy")];
  await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
  world.failLoad = true;
  await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
});
it("the app went to the background in the middle: the question waits for the screen and is asked again", async () => {
  world.results = [broken, broken, whole];
  let left = 0;
  world.leave = () => { if (left < 2) { left += 1; go("background"); } };
  const answer = fix();
  for (let turn = 0; turn < 2; turn += 1) {
    await vi.waitFor(() => expect(left).toBe(turn + 1));
    expect(world.loads).toBe(turn + 1);
    go("active");
  }
  expect(await answer).toBe("Перший абзац.\n\nДругий абзац.");
});

it("a recording never waits for more than one note of Tidy up", async () => {
  const order: string[] = [];
  const phone = ai.phoneTextModel({ id: "test" } as PhoneModel);
  world.results = [{ ...whole, content: JSON.stringify({ tags: ["a"], folder: "Work", plans: [], title: "T" }) }];
  const request = { text: "Лист", locale: "uk-UA", now: new Date().toISOString(), timezone: "UTC", folders: [{ id: "w", name: "Work", notes: ["x"] }], tags: [], about: "", source: "text" as const };
  const places = [1, 2, 3].map((n) => phone.place?.(request, { isLater: true }).then(() => { order.push(`tidy ${n}`); }));
  const recording = phone.structure(request).then(() => { order.push("recording"); });
  await Promise.all([...places, recording]);
  expect(order.indexOf("recording")).toBeLessThanOrEqual(1);
});

describe("a model that does not work on this phone", () => {
  const place = () => ai.phoneTextModel({ id: "test" } as PhoneModel).place?.({ text: "Лист", locale: "uk-UA", now: new Date().toISOString(), timezone: "UTC", folders: [{ id: "w", name: "Work", notes: ["x"] }], tags: [], about: "", source: "text" }, { isLater: true });
  it("is not started again after three failures in a row, whoever asks: an edit, a note, Tidy up", async () => {
    world.failLoad = true;
    await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
    await expect(place()).rejects.toBeInstanceOf(ai.EngineStopped);
    expect(fuse.isBlown("test")).toBe(false);
    await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
    expect([fuse.isBlown("test"), fuse.isBlown("lighter")]).toEqual([true, false]);
    const { loads } = world;
    await expect(place()).rejects.toBeInstanceOf(ai.EngineStopped);
    expect(world.loads).toBe(loads);
  });
  it("one good answer clears the count", async () => {
    world.failLoad = true;
    for (let n = 0; n < 2; n += 1) await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
    world.failLoad = false;
    await fix();
    expect(world.kv.size).toBe(0);
  });
  it("Try again gives it one try, not three", async () => {
    for (let n = 0; n < 3; n += 1) fuse.engineFailed("test");
    fuse.mendEngine("test");
    expect(fuse.isBlown("test")).toBe(false);
    world.failLoad = true;
    await expect(fix()).rejects.toBeInstanceOf(ai.EngineStopped);
    expect(fuse.isBlown("test")).toBe(true);
  });
  it("iOS closing the app in the middle of an answer is a failure, closing it from the background is not", async () => {
    // The app is gone while the model answers: what is on disk then is all that the next start knows.
    for (let start = 1; start <= 3; start += 1) {
      let onDisk = "";
      world.leave = () => { onDisk = world.kv.get("engineFuse") ?? ""; };
      await fix();
      world.kv.set("engineFuse", JSON.stringify({ ...JSON.parse(onDisk), fails: start - 1 }));
      fuse.countClosed();
      expect(fuse.isBlown("test")).toBe(start === 3);
      if (start < 3) world.kv.clear();
    }
    fuse.forgetEngine("test");
    world.leave = () => go("background");
    void fix();
    await vi.waitFor(() => expect(world.state).toBe("background"));
    fuse.countClosed();
    expect(world.kv.size).toBe(0);
  });
  it("a stop by the person says nothing about the model", async () => {
    const stop = new AbortController();
    world.leave = () => stop.abort();
    world.results = [broken];
    await expect(ai.phoneTextModel({ id: "test" } as PhoneModel).edit({ text: "а", action: "fix", locale: "uk-UA" }, { signal: stop.signal })).rejects.toMatchObject({ code: "cancelled" });
    expect(world.kv.size).toBe(0);
  });
  it("a text too long for the window is not a failure of the engine", async () => {
    world.results = [{ ...whole, truncated: true }];
    for (let n = 0; n < 4; n += 1) await expect(fix()).rejects.toBeInstanceOf(ai.TooLong);
    expect(fuse.isBlown("test")).toBe(false);
  });
});

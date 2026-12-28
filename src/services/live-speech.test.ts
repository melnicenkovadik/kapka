import { beforeEach, expect, it, vi } from "vitest";

import { showLiveText } from "./live-speech";

const world = vi.hoisted(() => ({ file: new Uint8Array(0), fed: [] as number[], listeners: new Map<string, (event: unknown) => void>(), start: vi.fn(async () => undefined), finish: vi.fn(async () => ({})) }));
vi.mock("@modules/kapka-asr", () => ({ kapkaAsr: {
  addListener: (name: string, listener: (event: unknown) => void) => { world.listeners.set(name, listener); return { remove: () => world.listeners.delete(name) }; },
  startStream: world.start, finishStream: world.finish, feed: (samples: Float32Array) => { world.fed.push(...samples); },
} }));
vi.mock("./phone-speech", () => ({ canPhoneHear: (locale: string) => locale !== "it-IT", speechModelUri: () => "model" }));
vi.mock("expo-file-system", () => ({ FileMode: { ReadOnly: "r" }, File: class {
  exists = true;
  open() { return { offset: 0, get size() { return world.file.length; }, readBytes(length: number) { return world.file.slice(this.offset, this.offset + length); }, close: () => undefined }; }
} }));

/** As iOS writes it: filler up to 4096 bytes, and "0 bytes" of sound until the end. */
const recording = (samples: number[]): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(4096 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const write = (at: number, text: string) => [...text].forEach((letter, index) => { bytes[at + index] = letter.charCodeAt(0); });
  write(0, "RIFF"); write(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint32(28, 32_000, true);
  write(36, "FLLR"); view.setUint32(40, 4096 - 44 - 8, true); write(4088, "data");
  samples.forEach((sample, index) => view.setInt16(4096 + index * 2, sample, true));
  return bytes;
};
beforeEach(() => { vi.useFakeTimers(); world.file = new Uint8Array(0); world.fed = []; world.listeners.clear(); world.start.mockReset().mockResolvedValue(undefined); world.finish.mockClear(); });

it("feeds every sample once while the file grows, also the ones from before the engine was ready", async () => {
  const seen: unknown[] = [];
  const { end } = showLiveText("take.wav", "ru-RU", (text) => seen.push(text));
  await vi.advanceTimersByTimeAsync(300);
  world.file = recording([16384, -16384]);
  await vi.advanceTimersByTimeAsync(300);
  // Half a sample is on the disk: it waits for its other half.
  world.file = recording([16384, -16384, 8192, 8192]).slice(0, -1);
  await vi.advanceTimersByTimeAsync(300);
  world.file = recording([16384, -16384, 8192, 8192]);
  await vi.advanceTimersByTimeAsync(600);
  expect(world.fed).toEqual([0.5, -0.5, 0.25, 0.25]);
  world.listeners.get("onPartial")?.({ settled: "Завтра", live: "мне" });
  expect(seen).toEqual([{ settled: "Завтра", live: "мне" }]);
  end();
  await vi.advanceTimersByTimeAsync(300);
  expect(world.finish).toHaveBeenCalledOnce();
  expect(world.listeners.size).toBe(0);
});
it("goes without words when the engine does not start, and leaves the recording alone", async () => {
  world.start.mockRejectedValue(new Error("memory"));
  const { end } = showLiveText("take.wav", "uk-UA", () => undefined);
  world.file = recording([1, 2]);
  await vi.advanceTimersByTimeAsync(900);
  end();
  await vi.advanceTimersByTimeAsync(0);
  expect([world.fed, world.finish.mock.calls.length, world.listeners.size]).toEqual([[], 0, 0]);
});
it("does nothing for a language the pack does not know", () => { showLiveText("take.wav", "it-IT", () => undefined).end(); expect(world.start).not.toHaveBeenCalled(); });

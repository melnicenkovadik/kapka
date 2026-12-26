import { describe, expect, it } from "vitest";
import { addSample, fitsMemory, inGb, minutesLeft, minutesOnWifi, missingSpace, PHONE_MODELS, recommended } from "./phone-models";

const [small] = PHONE_MODELS;
const e2b = PHONE_MODELS.find((model) => model.id === "gemma4-e2b");

describe("models on the phone", () => {
  it("says how long a download takes in whole minutes", () => {
    expect(minutesOnWifi(428_970_080)).toBe(1);
    expect(minutesOnWifi(1_282_439_264)).toBe(3);
  });
  it("asks to free only what is missing", () => {
    if (small === undefined) throw new Error("empty registry");
    expect(missingSpace(small, 0, 10e9)).toBe(0);
    expect(missingSpace(small, 0, 0)).toBe(small.bytes + 0.5e9);
    expect(missingSpace(small, small.bytes, 0.5e9)).toBe(0);
  });
  it("accepts an 8 GB phone that reports a little less, not a 6 GB one", () => {
    if (e2b === undefined) throw new Error("no E2B");
    expect(fitsMemory(e2b, 7.9e9)).toBe(true);
    expect(fitsMemory(e2b, 7.5 * 1024 ** 3)).toBe(true);
    expect(fitsMemory(e2b, 5.7 * 1024 ** 3)).toBe(false);
  });
  it("has unique ids, https links and full checksums", () => {
    expect(new Set(PHONE_MODELS.map((model) => model.id)).size).toBe(PHONE_MODELS.length);
    PHONE_MODELS.forEach((model) => { expect(new Set(model.urls.map((url) => new URL(url).host)).size).toBeGreaterThan(1); model.urls.forEach((url) => { expect(url).toMatch(/^https:\/\/.+\.gguf$/); }); expect(model.sha256).toMatch(/^[0-9a-f]{64}$/); });
  });
  it("recommends the strongest that fits", () => {
    const none = () => 0;
    expect(recommended(64e9, 100e9, none)?.id).toBe("gemma4-e2b");
    expect(recommended(5.7e9, 100e9, none)?.id).toBe("qwen3.5-2b");
    expect(recommended(64e9, 2e9, none)?.id).toBe("qwen3.5-2b");
    expect(recommended(64e9, 0.1e9, (model) => (model.id === "qwen3.5-2b" ? model.bytes : 0))?.id).toBe("qwen3.5-2b");
    expect(recommended(2e9, 100e9, none)).toBeNull();
  });
  it("writes sizes the local way", () => {
    expect(inGb(428_970_080, "en-US")).toBe("0.43");
    expect(inGb(428_970_080, "uk-UA")).toBe("0,43");
    expect(inGb(120e9, "en-US")).toBe("120");
  });
});

describe("how long a download still takes", () => {
  const walk = (points: [number, number][]) => points.reduce((samples, [at, have]) => addSample(samples, { at: at * 1000, have }), [] as ReturnType<typeof addSample>);
  it("goes by the real speed", () => expect(minutesLeft(walk([[0, 0], [10, 100]]), 6100)).toBe(10));
  it("is silent until the speed is known", () => {
    expect(minutesLeft(walk([]), 100)).toBeNull();
    expect(minutesLeft(walk([[0, 0], [2, 50]]), 6100)).toBeNull();
    expect(minutesLeft(walk([[0, 50], [10, 50]]), 6100)).toBeNull();
  });
  it("forgets the speed of half a minute ago", () => expect(minutesLeft(walk([[0, 0], [40, 10], [50, 20]]), 620)).toBe(10));
  it("begins anew when the file does", () => expect(minutesLeft(walk([[0, 500], [6, 10]]), 6100)).toBeNull());
  it("less than a minute is zero", () => expect(minutesLeft(walk([[0, 0], [10, 100]]), 200)).toBe(0));
});

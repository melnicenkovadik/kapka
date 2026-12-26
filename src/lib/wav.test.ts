import { describe, expect, it } from "vitest";
import { joinWav, wavDurationMs } from "./wav";

const wav = (samples: number, rate = 16000, filler = 0): Uint8Array => {
  const fillerSize = filler === 0 ? 0 : 8 + filler;
  const out = new Uint8Array(44 + fillerSize + samples * 2);
  const view = new DataView(out.buffer);
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, out.length - 8, true); text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  if (filler > 0) { text(36, "FLLR"); view.setUint32(40, filler, true); }
  text(36 + fillerSize, "data"); view.setUint32(40 + fillerSize, samples * 2, true);
  out.fill(7, 44 + fillerSize);
  return out;
};

describe("wav", () => {
  it("measures length, filler chunk or not", () => {
    expect(wavDurationMs(wav(16000))).toBe(1000);
    expect(wavDurationMs(wav(8000, 16000, 100))).toBe(500);
    expect(wavDurationMs(new Uint8Array(10))).toBe(0);
  });
  it("joins takes and skips empty ones", () => {
    const joined = joinWav([wav(16000, 16000, 100), wav(0), wav(8000)]);
    expect(joined === null ? 0 : wavDurationMs(joined)).toBe(1500);
    expect(joined?.at(-1)).toBe(7);
  });
  it("recovers a take whose header was never finished", () => {
    const cut = wav(16000);
    new DataView(cut.buffer).setUint32(40, 0, true);
    expect(wavDurationMs(cut)).toBe(1000);
    const fixed = joinWav([cut]);
    expect(fixed === null ? 0 : new DataView(fixed.buffer).getUint32(40, true)).toBe(32000);
  });
  it("refuses different formats", () => expect(joinWav([wav(100), wav(100, 44100)])).toBeNull());
  it("refuses something that is not a wav", () => expect(joinWav([wav(100), new Uint8Array(50)])).toBeNull());
});

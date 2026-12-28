type Wav = { format: Uint8Array; data: Uint8Array; byteRate: number };

const tag = (bytes: Uint8Array, at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));

const parse = (bytes: Uint8Array): Wav | null => {
  if (bytes.length < 44 || tag(bytes, 0) !== "RIFF" || tag(bytes, 8) !== "WAVE") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: Uint8Array | null = null;
  // iOS puts filler chunks before the sound, so walk the chunks instead of trusting byte 44.
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    if (tag(bytes, at) === "fmt ") format = bytes.subarray(at + 8, at + 8 + size);
    if (tag(bytes, at) === "data" && format !== null) {
      // A recording cut off by a crash still says "0 bytes" here. Sound is always the last chunk, so read to the end.
      return { format, data: bytes.subarray(at + 8), byteRate: new DataView(format.buffer, format.byteOffset).getUint32(8, true) };
    }
    at += 8 + size + (size % 2);
  }
  return null;
};

/** Where the sound begins in a file that is still being written: its first few kilobytes are enough. Null while there is no such place yet. */
export const wavSoundStart = (head: Uint8Array): number | null => {
  const wav = parse(head);
  return wav === null ? null : wav.data.byteOffset - head.byteOffset;
};
/** 16-bit sound as numbers from -1 to 1. */
export const toSamples = (bytes: Uint8Array): Float32Array => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from({ length: Math.floor(bytes.length / 2) }, (_, index) => view.getInt16(index * 2, true) / 32768);
};

export const wavDurationMs = (bytes: Uint8Array): number => {
  const wav = parse(bytes);
  return wav === null || wav.byteRate === 0 ? 0 : Math.round((wav.data.length / wav.byteRate) * 1000);
};

/** One file out of several takes (every pause starts a new one). Null when they cannot be glued losslessly. */
export const joinWav = (files: Uint8Array[]): Uint8Array | null => {
  const parts = files.map(parse);
  const takes = parts.filter((part): part is Wav => part !== null && part.data.length > 0);
  const first = takes[0];
  if (first === undefined || parts.includes(null)) return null;
  if (takes.some((take) => take.format.join() !== first.format.join())) return null;
  const length = takes.reduce((sum, take) => sum + take.data.length, 0);
  const head = 20 + first.format.length + 8;
  const out = new Uint8Array(head + length);
  const view = new DataView(out.buffer);
  const write = (at: number, text: string) => [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, out.length - 8, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, first.format.length, true);
  out.set(first.format, 20);
  write(head - 8, "data");
  view.setUint32(head - 4, length, true);
  let at = head;
  for (const take of takes) {
    out.set(take.data, at);
    at += take.data.length;
  }
  return out;
};

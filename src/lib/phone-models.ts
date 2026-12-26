/**
 * Models that can run on the phone. `node scripts/check-downloads.mjs` asks every address for the file, its size and its sum; a store build does it by itself.
 * To add one: a GGUF file, its exact size and SHA-256, and the memory of the smallest phone it should be offered on.
 * The first address names one version of the repository, so a file that its owner replaces later is still the same here. ModelScope is another company with a copy of the same repository.
 */
const from = (repository: string, version: string, file: string): readonly string[] =>
  [`https://huggingface.co/${repository}/resolve/${version}/${file}`, `https://modelscope.cn/models/${repository}/resolve/master/${file}`];
const GB = 1e9;

/** Of five. The light ones lost reminders that the rules find; Gemma 4 E4B takes 4.6 GB and is no better than E2B. All left the list, see qa/ACTIONS-EVAL.md. */
export type Strength = 3 | 4;
export type PhoneModel = {
  id: string;
  /** Technical name, small print only. People choose by strength. */
  name: string;
  strength: Strength;
  /** The same file everywhere. The next one is asked when the one before has no answer. */
  urls: readonly string[];
  bytes: number;
  sha256: string;
  /** Weak at folders: leaves them to the rules when they have found one, and does not run "Tidy up" at all (qa/ACTIONS-EVAL.md). */
  isSmall?: true;
  /** Memory of the phone as advertised, in GB. Only the figure for E2B has a source, the others are a cautious guess from the size, so they are never shown. */
  minMemory: number;
};

export const PHONE_MODELS: readonly PhoneModel[] = [
  { id: "qwen3.5-2b", name: "Qwen3.5 2B", strength: 3, urls: from("unsloth/Qwen3.5-2B-GGUF", "f6d5376be1edb4d416d56da11e5397a961aca8ae", "Qwen3.5-2B-Q4_K_M.gguf"), bytes: 1_280_835_840, sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223", isSmall: true, minMemory: 6 },
  { id: "gemma4-e2b", name: "Gemma 4 E2B", strength: 4, urls: from("ggml-org/gemma-4-E2B-it-GGUF", "2a8538c2e2d4687953a86c422c7c623cfd022880", "gemma-4-E2B-it-Q4_0.gguf"), bytes: 2_841_481_184, sha256: "8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52", minMemory: 8 },
];

export const findModel = (id: string | null): PhoneModel | undefined => PHONE_MODELS.find((model) => model.id === id);

/** Phones report a little less than the box says: an "8 GB" iPhone answers with about 7.9. */
export const fitsMemory = (model: PhoneModel, memoryBytes: number): boolean => memoryBytes >= model.minMemory * GB * 0.9;

/** Keeps the phone usable while a model lands on it. */
const SPARE = 0.5 * GB;
/** How much to free before the rest of the model fits, or 0. */
export const missingSpace = (model: PhoneModel, have: number, free: number): number => Math.max(0, model.bytes - have + SPARE - free);

/** The strongest one that fits the memory and the free space. */
export const recommended = (memoryBytes: number, free: number, have: (model: PhoneModel) => number): PhoneModel | null =>
  PHONE_MODELS.findLast((model) => fitsMemory(model, memoryBytes) && (have(model) >= model.bytes || missingSpace(model, have(model), free) === 0)) ?? null;

/** How much had arrived and when. */
export type Sample = { at: number; have: number };
const WINDOW_MS = 30_000;
/** The last half a minute: an old speed says nothing about a new network. */
export const addSample = (samples: readonly Sample[], next: Sample): Sample[] => [...samples.filter(({ at, have }) => at > next.at - WINDOW_MS && have <= next.have), next];
/** By the real speed. Null while it is not known, 0 for less than a minute. */
export const minutesLeft = (samples: readonly Sample[], total: number): number | null => {
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined || last.at - first.at < 5000 || last.have <= first.have) return null;
  const ms = ((total - last.have) * (last.at - first.at)) / (last.have - first.have);
  return ms < 60_000 ? 0 : Math.round(ms / 60_000);
};

/** Wi-Fi at home gives about 7 MB a second. */
export const minutesOnWifi = (bytes: number): number => Math.max(1, Math.round(bytes / 7e6 / 60));

/** "0.43", "12" in the person's own format. */
export const inGb = (bytes: number, locale: string): string =>
  new Intl.NumberFormat(locale, { minimumFractionDigits: bytes < 10 * GB ? 2 : 0, maximumFractionDigits: bytes < 10 * GB ? 2 : 0 }).format(bytes / GB);

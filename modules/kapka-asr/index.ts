import { requireOptionalNativeModule, type NativeModule } from "expo";

export type AsrErrorCode =
  | "ERR_ASR_MODEL_MISSING"
  | "ERR_ASR_MODEL_CORRUPT"
  | "ERR_ASR_AUDIO_UNREADABLE"
  | "ERR_ASR_LANGUAGE_REQUIRED"
  | "ERR_ASR_LANGUAGE_UNSUPPORTED"
  | "ERR_ASR_NO_SPEECH"
  | "ERR_ASR_OUT_OF_MEMORY"
  | "ERR_ASR_STORAGE"
  | "ERR_ASR_CANCELLED"
  | "ERR_ASR_STREAM_STATE"
  | "ERR_ASR_UNKNOWN";

export type AsrOptions = {
  /** "uk", "uk-UA"... The engine takes exactly one. Without it the language is guessed, which needs the `tinylid` file. */
  language?: string;
  /** Nobody chose `language`: when the `tinylid` file is there and hears another language of the pack for sure, that one is taken. Only for files. */
  mayDiffer?: boolean;
  /** Default: silero_vad.onnx(.gz) in the folder of the model. The engine does not start without it. */
  vadPath?: string;
  /** Default: tinylid.bin(.gz) in the folder of the model. */
  lidPath?: string;
};
/** Times are in seconds from the start of the recording. An hour that was not heard for sure has " (?)" after it: "о 1:30 (?) зустріч". */
export type AsrSegment = { text: string; start: number; end: number };
export type AsrResult = { text: string; language: string; segments: AsrSegment[] };
/** `settled` only grows, `live` is replaced every time. */
export type AsrPartial = { settled: string; live: string };

declare class KapkaAsr extends NativeModule<{ onPartial(text: AsrPartial): void; onStreamError(error: { code: AsrErrorCode }): void }> {
  /** Unpacks a downloaded .gz beside itself and returns the raw file; the .gz can be deleted after. The other calls do it when needed. */
  unpackModel(path: string): Promise<string>;
  /** Never resolves with empty text: silence is ERR_ASR_NO_SPEECH. */
  transcribeFile(modelPath: string, audioPath: string, options: AsrOptions): Promise<AsrResult>;
  startStream(modelPath: string, options: AsrOptions & { language: string }): Promise<void>;
  /** 16 kHz mono samples from -1 to 1. The text comes in `onPartial`. */
  feed(samples: Float32Array): void;
  finishStream(): Promise<AsrResult>;
  /** Stops everything running or waiting: files reject with ERR_ASR_CANCELLED, the live recognition is dropped. */
  cancel(): Promise<void>;
}

/** Null on platforms without the native side (Android, web): callers must handle that. */
export const kapkaAsr = requireOptionalNativeModule<KapkaAsr>("KapkaAsr");

export const isAvailable = (): boolean => kapkaAsr !== null;

const codeOf = (error: unknown): string | null =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : null;

/** Null when the error did not come from this module. */
export const asrErrorCode = (error: unknown): AsrErrorCode | null => {
  const code = codeOf(error);
  // WHY: every code of the module has this prefix, see AsrError in ios/AsrEngine.swift.
  return code?.startsWith("ERR_ASR_") === true ? (code as AsrErrorCode) : null;
};

const REVISION = "7a22af6ecb5b28aab96afb92be6b528b079a4d7d";
/** The second address is the repository of the engine itself. */
const hosted = (fileName: string): { fileName: string; urls: readonly string[] } => ({
  fileName, urls: [`https://huggingface.co/TelegramMessenger/TinyASR/resolve/${REVISION}/models/${fileName}`, `https://github.com/dkaraush/tinyasr/raw/39021c5372df3d311c9968583c60331e03ab097b/models/${fileName}`],
});

/** `bytes` and `sha256` are of the download, `rawBytes` is what it takes once unpacked. */
export const MODELS = {
  "en-ru-uk": {
    ...hosted("en-ru-uk.tzf.gz"), languages: ["en", "ru", "uk"],
    bytes: 33_400_935, rawBytes: 38_257_705, sha256: "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53",
  },
  /** Finds speech in the sound. Required by every pack. */
  silero_vad: {
    ...hosted("silero_vad.onnx.gz"),
    bytes: 1_936_861, rawBytes: 2_204_103, sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
  },
  /** Hears which language is spoken. Needed when `language` is not given, and for `mayDiffer`. */
  tinylid: {
    ...hosted("tinylid.bin.gz"),
    bytes: 3_877_996, rawBytes: 4_443_098, sha256: "40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876",
    /** The second address has the same file packed by another gzip. */
    repacked: { bytes: 3_878_012, sha256: "3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79" },
  },
} as const;

import { asrErrorCode, kapkaAsr } from "@modules/kapka-asr";
import { kapkaNative } from "@modules/kapka-native";
import { AudioModule, AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, type RecordingOptions } from "expo-audio";
import { ApplicationReleaseType, getIosApplicationReleaseTypeAsync } from "expo-application";
import { randomUUID } from "expo-crypto";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { Platform } from "react-native";
import { appleMayHear, getSettings } from "@/db/settings";
import { asSaid, curlApostrophes, joinSpeech } from "@/lib/speech-text";
import { showLiveText } from "./live-speech";
import { canPhoneHear, speechModelUri } from "./phone-speech";

export type SpeechProblem = "permission" | "unavailable" | "failed";
export type SpeechOptions = {
  locale: string;
  /** Folder for the sound; the file grows on disk while the person speaks. */
  directory: string;
  /** For sound that the recorder keeps outside `directory`. */
  onTake: (uri: string) => void;
  onText: (text: { settled: string; live: string }) => void;
  /** Loudness 0..1, about ten times a second. */
  onLevel: (level: number) => void;
  onProblem: (problem: SpeechProblem) => void;
  /** The engine stopped by itself (silence, time limit); the caller decides whether to go on. */
  onEnd: () => void;
};
export type SpeechSession = {
  /** Resolves with the recorded take once the file is complete. */
  stop(): Promise<{ uri: string | null; text: string }>;
  cancel(): Promise<void>;
};
export type SpeechEngine = {
  id: "system" | "phone" | "demo";
  isAvailable(): Promise<boolean>;
  start(options: SpeechOptions): Promise<SpeechSession>;
  transcribeFile(uri: string, locale: string): Promise<string>;
};

const RATE = 16_000;
const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

/** WHY our own module: the speech library calls every language of Apple "installed", and quietly uses Apple's servers for those that are not. */
const hearsInside = (locale: string): boolean => kapkaNative === null || kapkaNative.hearsOnDevice(locale);
/** iOS may recognise this language: inside the phone, or through Apple when the person has allowed it. */
const mayUseSystem = (locale: string): boolean => hearsInside(locale) || appleMayHear(locale) === true;
/** Nothing on this phone knows the language, and the person has not said yet what to do about it. */
export const mustAskAboutApple = async (locale: string): Promise<boolean> =>
  appleMayHear(locale) === undefined && !hearsInside(locale) && !canPhoneHear(locale) && !(await isScripted()) && !(await isSimulator());

/** Names the recogniser would otherwise mishear: the words of the person and what they wrote about themselves with a capital letter. */
const hints = (): string[] => {
  const { words, about } = getSettings();
  return [...new Set([...words, ...(about.match(/(?<=[^.!?\s]\s+)\p{Lu}[\p{L}'’-]+/gu) ?? [])])].slice(0, 100);
};

/** Ends the reading of a file by Apple's recogniser, if there is one. */
let stopFile: (() => Promise<void>) | null = null;
const startSystem = async (options: SpeechOptions): Promise<SpeechSession> => {
  await stopFile?.();
  const requiresOnDeviceRecognition = hearsInside(options.locale);
  let settled = "";
  let live = "";
  let uri: string | null = null;
  let finish: (() => void) | null = null;
  let ended = false;
  let cancelled = false;
  const subscriptions = [
    ExpoSpeechRecognitionModule.addListener("result", (event) => {
      const text = event.results[0]?.transcript ?? "";
      if (event.isFinal) {
        settled = joinSpeech(settled, text);
        live = "";
      } else live = text;
      if (!cancelled) options.onText({ settled, live });
    }),
    ExpoSpeechRecognitionModule.addListener("volumechange", (event) => options.onLevel(clamp((event.value + 2) / 12))),
    ExpoSpeechRecognitionModule.addListener("audioend", (event) => { uri = event.uri ?? uri; }),
    ExpoSpeechRecognitionModule.addListener("error", (event) => {
      if (event.error === "not-allowed") options.onProblem("permission");
      else if (event.error === "language-not-supported" || event.error === "service-not-allowed") options.onProblem("unavailable");
      // Silence and time limits are normal pauses in a long dictation; `end` follows them.
      else if (event.error !== "no-speech" && event.error !== "speech-timeout" && event.error !== "aborted") options.onProblem("failed");
    }),
    ExpoSpeechRecognitionModule.addListener("end", () => {
      ended = true;
      settled = joinSpeech(settled, live);
      live = "";
      if (finish !== null) finish();
      else if (!cancelled) options.onEnd();
    }),
  ];
  const close = () => subscriptions.forEach((subscription) => subscription.remove());
  ExpoSpeechRecognitionModule.start({
    lang: options.locale, interimResults: true, continuous: true, addsPunctuation: true, requiresOnDeviceRecognition, contextualStrings: hints(),
    volumeChangeEventOptions: { enabled: true, intervalMillis: 90 },
    recordingOptions: {
      persist: true, outputDirectory: options.directory, outputFileName: `take-${randomUUID()}.wav`,
      outputSampleRate: RATE, outputEncoding: "pcmFormatInt16",
    },
  });
  const settle = async (request: () => void) => {
    if (!ended) {
      const done = new Promise<void>((resolve) => { finish = resolve; });
      request();
      await Promise.race([done, wait(4000)]);
    }
    close();
  };
  return {
    stop: async () => {
      await settle(() => ExpoSpeechRecognitionModule.stop());
      return { uri, text: joinSpeech(settled, live) };
    },
    cancel: async () => {
      cancelled = true;
      await settle(() => ExpoSpeechRecognitionModule.abort());
    },
  };
};

const WAV: RecordingOptions = {
  isMeteringEnabled: true, directory: "document", extension: ".wav", sampleRate: RATE, numberOfChannels: 1, bitRate: 256_000,
  ios: { extension: ".wav", outputFormat: IOSOutputFormat.LINEARPCM, audioQuality: AudioQuality.HIGH, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  android: { extension: ".m4a", outputFormat: "mpeg4", audioEncoder: "aac" },
  web: {},
};

/** Only the sound: the text comes from the file, see `phoneSpeech`. */
const startSoundOnly = async (options: SpeechOptions): Promise<SpeechSession> => {
  if (!(await requestRecordingPermissionsAsync()).granted) {
    options.onProblem("permission");
    return { stop: async () => ({ uri: null, text: "" }), cancel: async () => undefined };
  }
  await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
  // eslint-disable-next-line import/namespace -- the class lives in the native module, the rule cannot see it
  const recorder = new AudioModule.AudioRecorder(WAV);
  await recorder.prepareToRecordAsync();
  recorder.record();
  if (recorder.uri !== null) options.onTake(recorder.uri);
  // Metering is in decibels: -50 is a quiet room, 0 is the loudest.
  const timer = setInterval(() => options.onLevel(clamp(((recorder.getStatus().metering ?? -50) + 50) / 50)), 90);
  const stop = async () => {
    clearInterval(timer);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    return { uri: recorder.uri, text: "" };
  };
  return { stop, cancel: async () => { await stop(); } };
};

const systemFile = async (uri: string, locale: string): Promise<string> => {
  if (!mayUseSystem(locale)) throw new Error(`${locale} is not on this phone`);
  const permission = await ExpoSpeechRecognitionModule.requestSpeechRecognizerPermissionsAsync();
  if (!permission.granted) throw new Error("permission");
  const requiresOnDeviceRecognition = hearsInside(locale);
  // WHY: there is one recogniser for the whole app, and all who listen to it get every word. A file that was still being read took the words of the next recording for its own.
  await stopFile?.();
  return new Promise((resolve, reject) => {
    let text = "";
    let live = "";
    let failure: Error | null = null;
    let release: (() => void) | null = null;
    const finish = () => {
      subscriptions.forEach((subscription) => subscription.remove());
      if (stopFile === stop) stopFile = null;
      const result = joinSpeech(text, live);
      // Half of a recording is not its text: whoever asked tries again later.
      if (release !== null) reject(new Error("The recogniser was needed for something else"));
      else if (failure !== null && result === "") reject(failure);
      else resolve(result);
      release?.();
    };
    const stop = async () => {
      const done = new Promise<void>((resolveDone) => { release = resolveDone; });
      ExpoSpeechRecognitionModule.abort();
      await Promise.race([done, wait(1000)]);
      if (stopFile === stop) finish();
    };
    const subscriptions = [
      ExpoSpeechRecognitionModule.addListener("result", (event) => {
        const part = event.results[0]?.transcript ?? "";
        if (event.isFinal) {
          text = joinSpeech(text, part);
          live = "";
        } else live = part;
      }),
      ExpoSpeechRecognitionModule.addListener("error", (event) => {
        if (event.error !== "no-speech") failure = new Error(event.message === "" ? event.error : event.message);
      }),
      ExpoSpeechRecognitionModule.addListener("end", finish),
    ];
    stopFile = stop;
    ExpoSpeechRecognitionModule.start({ lang: locale, interimResults: true, continuous: true, addsPunctuation: true, requiresOnDeviceRecognition, contextualStrings: hints(), audioSource: { uri } });
  });
};

export const systemSpeech: SpeechEngine = {
  id: "system",
  isAvailable: async () => ExpoSpeechRecognitionModule.isRecognitionAvailable() && (await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted,
  start: startSystem,
  transcribeFile: systemFile,
};
/** Telegram's tinyasr inside the phone: no network and no Apple servers. */
export const phoneSpeech: SpeechEngine = {
  id: "phone",
  isAvailable: async () => (await requestRecordingPermissionsAsync()).granted,
  start: async (options) => {
    let live: { end: () => void } | null = null;
    const sound = await startSoundOnly({ ...options, onTake: (uri) => { options.onTake(uri); live = showLiveText(uri, options.locale, options.onText); } });
    const ended = <T>(result: Promise<T>): Promise<T> => { live?.end(); return result; };
    return { stop: () => ended(sound.stop()), cancel: () => ended(sound.cancel()) };
  },
  transcribeFile: async (uri, locale) => {
    if (kapkaAsr === null) throw new Error("No speech engine in this build");
    try {
      return asSaid((await kapkaAsr.transcribeFile(speechModelUri(), uri, { language: locale, mayDiffer: getSettings().speechLocale === null })).text);
    } catch (error) {
      if (asrErrorCode(error) === "ERR_ASR_NO_SPEECH") return "";
      throw error;
    }
  },
};
/** Empty in a build for people: src/qa is not in it. WHY the condition in full: the bundler cuts out only what it sees as a constant. */
const script = (locale: string): string =>
  __DEV__ || process.env.EXPO_PUBLIC_QA === "1" ? curlApostrophes((require("@/qa/script") as typeof import("@/qa/script")).phrase(locale, getSettings().filming)) : "";

/** Feeds a script word by word through the same path as real speech. The microphone still records when it can. */
export const demoSpeech: SpeechEngine = {
  id: "demo",
  isAvailable: async () => true,
  start: async (options) => {
    const sound = await startSoundOnly({ ...options, onLevel: () => undefined, onProblem: () => undefined });
    const words = script(options.locale).split(" ");
    let said = 0;
    const text = () => words.slice(0, said).join(" ");
    const timer = setInterval(() => {
      if (said < words.length) said += 1;
      const settled = words.slice(0, Math.max(0, said - 2)).join(" ");
      options.onText(said === words.length ? { settled: text(), live: "" } : { settled, live: words.slice(Math.max(0, said - 2), said).join(" ") });
      options.onLevel(said < words.length ? 0.3 + Math.random() * 0.6 : 0.05);
    }, 280);
    const stop = async () => {
      clearInterval(timer);
      return { ...(await sound.stop()), text: text() };
    };
    return { stop, cancel: async () => { await stop(); } };
  },
  transcribeFile: async (_, locale) => script(locale),
};

/** Speech recognition does not work in the simulator, so it gets the script; phones never fall back to it by themselves. */
export const isSimulator = async (): Promise<boolean> =>
  Platform.OS === "ios" && (await getIosApplicationReleaseTypeAsync()) === ApplicationReleaseType.SIMULATOR;

/** Pages and switches that are not for people who got the app from Apple. */
export const isQa = async (): Promise<boolean> => __DEV__ || (process.env.EXPO_PUBLIC_QA === "1" && (await isSimulator()));
/** WHY not the setting alone: it may be on in a backup or from an older build, and then the app would write made-up words for ever. */
export const isScripted = async (): Promise<boolean> => getSettings().demoSpeech && (await isQa());

/**
 * Who turns sound into words, the best one first, the others for when it cannot. For a new recording and for a saved one.
 * Apple's recogniser inside the phone, then Kapka's own pack, then Apple's servers. A pack that was chosen in the settings comes first.
 */
export const speechOrder = (locale: string): SpeechEngine[] => {
  if (!canPhoneHear(locale)) return [systemSpeech];
  return getSettings().speechEngine !== "phone" && hearsInside(locale) ? [systemSpeech, phoneSpeech] : [phoneSpeech, systemSpeech];
};

export type PickedSpeech = { engine: SpeechEngine; /** False: the words on the screen are a draft, and the text is read from the sound after saving, or not at all. */ live: boolean };
export const pickSpeech = async (locale: string): Promise<PickedSpeech> => {
  const { filming, speechEngine } = getSettings();
  const forced = (await isScripted()) || (filming && (await isSimulator()));
  // Unlike Apple's recogniser this one works in the simulator too.
  if (!forced && speechEngine === "phone" && canPhoneHear(locale)) return { engine: phoneSpeech, live: false };
  if (forced || (await isSimulator())) return { engine: demoSpeech, live: true };
  if (speechOrder(locale)[0] === systemSpeech && mayUseSystem(locale) && (await systemSpeech.isAvailable())) return { engine: systemSpeech, live: true };
  return { engine: phoneSpeech, live: false };
};

/** Microphone and recognition together, asked on the first run after an explanation. */
export const askSpeech = async (): Promise<{ granted: boolean }> => {
  const microphone = await requestRecordingPermissionsAsync();
  if (!microphone.granted) return { granted: false };
  return { granted: (await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted };
};

import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { joinSpeech } from "@/lib/speech-text";
import { captureRecording, readAgain, type Picture } from "@/services/capture";
import { deleteDraft, draftFolder, readDraft, saveDraftState } from "@/services/files";
import { phoneSpeech, pickSpeech, type SpeechEngine, type SpeechProblem, type SpeechSession } from "@/services/speech";

export type RecorderState = "starting" | "recording" | "paused" | "saving" | "blocked";
const BARS = 46;

export type Recorder = {
  state: RecorderState; engine: SpeechEngine["id"]; /** False when the text appears only after saving. */ live: boolean; problem: SpeechProblem | null;
  text: { settled: string; live: string }; bars: number[]; level: SharedValue<number>; ms: number;
  pause: () => Promise<void>; resume: () => Promise<void>; save: (pictures: Picture[]) => Promise<string | null>;
  /** Stops for good. The recording stays on the phone as a draft, and its id comes back. */
  close: () => Promise<string>;
  /** The same, and a draft without a recording goes away. */
  drop: () => Promise<void>;
};

/** Every pause closes one take and every resume opens the next; all of them are already files on disk. */
export const useRecorder = (locale: string, typed: string): Recorder => {
  const [draftId] = useState(randomUUID);
  const [state, setState] = useState<RecorderState>("starting");
  const [picked, setPicked] = useState<{ engine: SpeechEngine; live: boolean } | null>(null);
  const [problem, setProblem] = useState<SpeechProblem | null>(null);
  const [text, setText] = useState({ settled: "", live: "" });
  const [bars, setBars] = useState<number[]>(() => Array<number>(BARS).fill(0));
  const [ms, setMs] = useState(0);
  const level = useSharedValue(0);
  const session = useRef<SpeechSession | null>(null);
  const store = useRef({ base: "", takes: [] as string[], startedAt: 0, closed: false, spoken: "", shown: "", take: "", locale });
  /** After a change of the language: the words on the screen are not all there are, and the text is made of the whole sound after saving. */
  const [isLate, setLate] = useState(false);
  const late = useRef(false);
  const turn = useRef(Promise.resolve());
  const begin = useRef<(engine: SpeechEngine, live: boolean) => Promise<void>>(async () => undefined);

  const persist = useCallback(() => {
    if (!store.current.closed) saveDraftState(draftId, { startedAt: store.current.startedAt, text: store.current.spoken, typed, takes: store.current.takes });
  }, [draftId, typed]);

  const finishTake = useCallback(async () => {
    const current = session.current;
    session.current = null;
    if (current === null) return;
    const { text: said } = await current.stop();
    if (!late.current) store.current.base = joinSpeech(store.current.base, said);
    store.current.spoken = store.current.base;
    // Words that are only a draft stay on the screen over a pause.
    store.current.shown = joinSpeech(store.current.shown, said === "" ? store.current.take : said);
    store.current.take = "";
    setText({ settled: store.current.shown, live: "" });
    persist();
  }, [persist]);

  useEffect(() => {
    begin.current = async (engine, live) => {
      setState("starting");
      setPicked({ engine, live });
      const startedAt = Date.now();
      const onProblem = (reason: SpeechProblem) => {
        if (store.current.closed) return;
        if (reason === "permission") {
          setProblem(reason);
          setState("blocked");
          return;
        }
        // Recognition is missing or broke: keep the voice, the text can be made later.
        if (engine.id === "system") {
          setProblem(reason);
          const failed = session.current;
          session.current = null;
          void (async () => {
            await failed?.stop();
            await begin.current(phoneSpeech, false);
          })();
        } else setState("paused");
      };
      const next = await engine.start({
        locale, directory: draftFolder(draftId).uri,
        onTake: (uri) => { store.current.takes.push(uri); persist(); },
        onText: (said) => {
          store.current.take = joinSpeech(said.settled, said.live);
          setText({ settled: joinSpeech(store.current.shown, said.settled), live: said.live });
          // The phone's own engine reads the whole sound after saving, so its draft must not become the text of the note.
          if (engine.id === "phone" || late.current) return;
          store.current.spoken = joinSpeech(store.current.base, store.current.take);
          persist();
        },
        onLevel: (value) => {
          level.set(withTiming(value, { duration: 90 }));
          setBars((previous) => [...previous.slice(1), value]);
        },
        onProblem,
        onEnd: () => {
          // The system stops listening after silence or a time limit. Go on by itself, unless it cannot hold even a second.
          void (async () => {
            await finishTake();
            if (store.current.closed) return;
            if (AppState.currentState === "active" && Date.now() - startedAt > 1500) await begin.current(engine, live);
            else setState("paused");
          })();
        },
      });
      if (store.current.closed) {
        await next.cancel();
        return;
      }
      session.current = next;
      setState((current) => (current === "blocked" ? current : "recording"));
    };
  }, [draftId, finishTake, level, locale, persist]);

  /** WHY: Ukrainian heard as English is no words at all, and it stayed in the note after the person had put the language right. The sound is on the disk, so it is read once more. */
  const hearAgain = useCallback(async (engine: SpeechEngine) => {
    if (store.current.locale === locale) return;
    store.current.locale = locale;
    if (readDraft(draftId).bytes.length === 0) return;
    // Words of the wrong language must not be saved meanwhile: a draft without words is read from its sound.
    late.current = true;
    store.current.base = "";
    store.current.spoken = "";
    persist();
    const said = await readAgain(draftId, locale);
    if (store.current.closed) return;
    // The phone's own engine reads the whole sound after saving anyway.
    late.current = said === null || engine.id === "phone";
    setLate(said === null);
    store.current.shown = said ?? "";
    store.current.base = late.current ? "" : (said ?? "");
    store.current.spoken = store.current.base;
    setText({ settled: store.current.shown, live: "" });
    persist();
  }, [draftId, locale, persist]);

  // Starts at once and again when the language changes.
  useEffect(() => {
    if (store.current.startedAt === 0) {
      store.current.startedAt = Date.now();
      if (typed !== "") persist();
    }
    let isCurrent = true;
    // One after another: two readers of the recogniser at once would hear each other's words.
    turn.current = turn.current.then(async () => {
      if (!isCurrent) return;
      if (session.current !== null) setState("starting");
      await finishTake();
      const { engine, live } = await pickSpeech(locale);
      if (isCurrent && !store.current.closed) await hearAgain(engine);
      if (isCurrent && !store.current.closed) await begin.current(engine, live);
    }).catch((error: unknown) => {
      console.warn("recorder", error);
      setProblem("failed");
      setState("blocked");
    });
    return () => { isCurrent = false; };
  }, [locale, typed, finishTake, hearAgain, persist]);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => setMs((value) => value + 200), 200);
    return () => clearInterval(timer);
  }, [state]);

  useEffect(() => {
    const kept = store.current;
    // Leaving the screen by a gesture or a link keeps the recording as a draft that Home offers to save.
    return () => {
      if (kept.closed) return;
      const current = session.current;
      session.current = null;
      void current?.stop();
    };
  }, []);

  const pause = async () => {
    setState("paused");
    level.set(withTiming(0));
    await finishTake();
  };
  const resume = async () => {
    if (picked !== null) await begin.current(picked.engine, picked.live);
  };
  const save = async (pictures: Picture[]) => {
    setState("saving");
    await finishTake();
    store.current.closed = true;
    const draft = readDraft(draftId);
    if (draft.bytes.length === 0 && store.current.spoken === "" && typed === "" && pictures.length === 0) {
      deleteDraft(draftId);
      return null;
    }
    return captureRecording(draftId, undefined, pictures);
  };
  const close = useCallback(async () => {
    await finishTake();
    store.current.closed = true;
    return draftId;
  }, [draftId, finishTake]);
  const drop = useCallback(async () => {
    const { bytes, text: said } = readDraft(await close());
    if (bytes.length === 0 && said === "") deleteDraft(draftId);
  }, [close, draftId]);
  return { state, engine: picked?.engine.id ?? "system", live: (picked?.live ?? true) && !isLate, problem, text, bars, level, ms, pause, resume, save, close, drop };
};

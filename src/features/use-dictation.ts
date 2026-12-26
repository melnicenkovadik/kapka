import { Directory, File, Paths } from "expo-file-system";
import { useEffect, useRef, useState } from "react";
import { i18n, speechLocale } from "@/i18n";
import { joinSpeech } from "@/lib/speech-text";
import { canPhoneHear } from "@/services/phone-speech";
import { pickSpeech, type SpeechEngine, type SpeechSession } from "@/services/speech";
import { toast } from "@/ui/toast";

type Running = { engine: SpeechEngine; live: boolean; session: SpeechSession; takes: string[] };

/** Speech into a text field. The sound is thrown away once it has become text. */
export const useDictation = (onText: (text: string) => void, onDone: (text: string) => void = onText) => {
  const [state, setState] = useState<"off" | "on" | "reading">("off");
  const running = useRef<Running | null>(null);
  const isGone = useRef(false);
  const spoken = useRef("");
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  const clean = ({ takes }: Running, uri: string | null) =>
    [...takes, ...(uri === null ? [] : [uri])].forEach((take) => { const file = new File(take); if (file.exists) file.delete(); });
  const away = (error: unknown) => {
    console.warn("dictation", error);
    if (!isGone.current) setState("off");
    toast(i18n().t("dictateAway"));
  };

  const stop = async () => {
    const current = running.current;
    if (current === null) return;
    running.current = null;
    if (!current.live) setState("reading");
    const { uri, text } = await current.session.stop();
    const said = current.live || uri === null ? text : await current.engine.transcribeFile(uri, speechLocale()).finally(() => clean(current, uri));
    if (current.live) clean(current, uri);
    if (isGone.current) return;
    spoken.current = "";
    if (said.trim() !== "") done.current(said.trim());
    setState("off");
  };
  const start = async () => {
    const { engine, live } = await pickSpeech(speechLocale());
    // The sound is thrown away here, so without recognition there is nothing to start.
    if (engine.id === "phone" && !canPhoneHear(speechLocale())) return away("no recognition");
    setState("on");
    spoken.current = "";
    const folder = new Directory(Paths.cache, "dictation");
    if (!folder.exists) folder.create({ intermediates: true });
    const takes: string[] = [];
    const session = await engine.start({
      locale: speechLocale(), directory: folder.uri, onTake: (uri) => takes.push(uri),
      onText: ({ settled, live: words }) => {
        if (isGone.current) return;
        spoken.current = joinSpeech(settled, words);
        onText(spoken.current);
      },
      onLevel: () => undefined,
      onProblem: (problem) => { running.current = null; if (spoken.current !== "") done.current(spoken.current); spoken.current = ""; away(problem); },
      onEnd: () => void stop().catch(away),
    });
    if (isGone.current) await session.cancel();
    else running.current = { engine, live, session, takes };
  };

  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      const current = running.current;
      running.current = null;
      // Leaving the screen in the middle of a sentence keeps what was said.
      if (spoken.current !== "") done.current(spoken.current);
      void current?.session.cancel().then(() => clean(current, null));
    };
  }, []);
  return { state, toggle: () => void (state === "on" ? stop() : start()).catch(away) };
};

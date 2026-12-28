import { kapkaAsr } from "@modules/kapka-asr";
import { File, FileMode } from "expo-file-system";
import { asSaid } from "@/lib/speech-text";
import { toSamples, wavSoundStart } from "@/lib/wav";
import { canPhoneHear, speechModelUri } from "./phone-speech";

const EVERY = 300;
/** The recorder puts filler before the sound, up to four kilobytes. */
const HEAD = 8192;
/** Ten seconds of sound at once: after a slow start the reading catches up in steps. */
const PIECE = 320_000;

/**
 * Words on the screen while the recorder writes `uri`, 16 kHz, 16 bit, mono. Only to be seen: the text of the note is read from the whole file afterwards, and that hears hours better.
 * WHY from the file and not from the microphone: a second listener can change or stop the recording, and the sound is what must never be lost.
 * Whatever goes wrong here ends the words and nothing else.
 */
export const showLiveText = (uri: string, locale: string, onText: (text: { settled: string; live: string }) => void): { end: () => void } => {
  const asr = kapkaAsr;
  if (asr === null || !canPhoneHear(locale)) return { end: () => undefined };
  let isOver = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let at: number | null = null;
  const rest = () => { clearInterval(timer); subscriptions.forEach((subscription) => subscription.remove()); };
  const subscriptions = [
    asr.addListener("onPartial", ({ settled, live }) => { if (!isOver) onText({ settled: asSaid(settled), live: asSaid(live) }); }),
    asr.addListener("onStreamError", ({ code }) => { console.warn("live text", code); rest(); }),
  ];
  const read = () => {
    const file = new File(uri);
    if (!file.exists) return;
    const handle = file.open(FileMode.ReadOnly);
    try {
      at ??= wavSoundStart(handle.readBytes(HEAD));
      const left = at === null ? 0 : (handle.size ?? 0) - at;
      if (at === null || left < 2) return;
      handle.offset = at;
      const bytes = handle.readBytes(Math.min(left - (left % 2), PIECE));
      at += bytes.length;
      asr.feed(toSamples(bytes));
    } finally {
      handle.close();
    }
  };
  const started = asr.startStream(speechModelUri(), { language: locale }).then(() => {
    if (!isOver) timer = setInterval(() => { try { read(); } catch (error) { console.warn("live text", error); rest(); } }, EVERY);
    return true;
  }, (error: unknown) => { console.warn("live text", error); rest(); return false; });
  return {
    end: () => {
      isOver = true;
      rest();
      // WHY not `cancel`: it would also stop the text of a note that was saved a moment ago. Silence is an error here, and nobody waits for the answer.
      void started.then((isOn) => (isOn ? asr.finishStream() : null)).catch(() => undefined);
    },
  };
};

import { initLlama, type LlamaContext } from "llama.rn";
import { AppState } from "react-native";
import { placeNote, sortNote, type Ask, type Question as TaskQuestion } from "@/lib/note-tasks";
import { phoneEdit, type EditQuestion } from "@/lib/phone-edit";
import type { PhoneModel } from "@/lib/phone-models";
import { AiError, type TextModel } from "@/kapka-ai";
import { showProblem } from "@/ui/toast";
import { engineFailed, engineRests, engineStarts, engineWorked, isBlown } from "./engine-fuse";
import { modelPath } from "./phone-models";
import { countLeaves, isOnScreen, onScreen } from "./screen";

/** Question and answer share this window. Twice as much would take another half a gigabyte of memory. */
const WINDOW = 4096;
const IDLE_MS = 60_000;

export class TooLong extends Error {}
/** The engine stopped, not the model: it did not load, or graphics memory ran out, or the app went to the background, where iOS stops graphics work. */
export class EngineStopped extends Error {}

let loaded: { id: string; context: Promise<LlamaContext> } | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let waiting = 0;
/** Requests go one after another: the model has one head. What nobody waits for ("Tidy up") lets every other one go first. */
type Turn = { isLater: boolean; run: () => Promise<void> };
const turns: Turn[] = [];
let isBusy = false;
const takeTurns = async (): Promise<void> => {
  if (isBusy) return;
  isBusy = true;
  while (turns.length > 0) {
    // WHY a pause: a note is sorted by several questions, and the next one comes only after this answer. It has to be here before a turn is given away.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [turn] = turns.splice(Math.max(0, turns.findIndex(({ isLater }) => !isLater)), 1);
    await turn?.run();
  }
  isBusy = false;
};
const inTurn = <T>(work: () => Promise<T>, isLater = false): Promise<T> =>
  new Promise((resolve, reject) => {
    turns.push({ isLater, run: () => work().then(resolve, reject) });
    void takeTurns();
  });

const unload = async (): Promise<void> => {
  clearTimeout(idle);
  const old = loaded;
  loaded = null;
  if (old !== null) await (await old.context).release();
};
/** Frees the memory, after the current answer if there is one. */
export const unloadPhoneModel = (): void => { inTurn(unload).catch(showProblem); };
/** The model that answers right now. iOS may close an app that is not in front whenever it likes, so only what happens in front of the person counts against the model. */
let working: string | null = null;
const markStart = (): void => { if (working !== null && AppState.currentState === "active") engineStarts(working); };
AppState.addEventListener("change", (state) => { if (state === "active") markStart(); else if (working !== null) engineRests(working); });
AppState.addEventListener("memoryWarning", unloadPhoneModel);
AppState.addEventListener("change", (state) => { if (state === "background" && waiting === 0) unloadPhoneModel(); });

const load = async (model: PhoneModel): Promise<LlamaContext> => {
  if (loaded?.id !== model.id) {
    await unload();
    loaded = { id: model.id, context: initLlama({ model: modelPath(model), n_ctx: WINDOW, n_gpu_layers: 99 }) };
  }
  try {
    return await loaded.context;
  } catch (error) {
    loaded = null;
    throw new EngineStopped("load", { cause: error });
  }
};

type Question = Omit<TaskQuestion, "schema"> & Partial<Pick<TaskQuestion, "schema"> & Pick<EditQuestion, "temperature" | "penalty_repeat">> & { signal?: AbortSignal; isLater?: boolean };

const answerOnce = async (model: PhoneModel, { system, examples, input, schema, temperature = 0, penalty_repeat = 1.05, signal }: Question): Promise<string> => {
  const stopped = () => { if (signal?.aborted === true) throw new AiError("cancelled"); };
  stopped();
  clearTimeout(idle);
  const context = await load(model);
  stopped();
  const { tokens } = await context.tokenize([system, ...examples.map(({ content }) => content), input].join("\n"));
  // An edited text can be as long as the original, so the question may take only a part of the window.
  const { tokens: own } = await context.tokenize(input);
  if (tokens.length + own.length + 200 > WINDOW) throw new TooLong();
  const stop = () => { context.stopCompletion().catch(showProblem); };
  signal?.addEventListener("abort", stop);
  try {
    const result = await context.completion({
      messages: [{ role: "system", content: system }, ...examples, { role: "user", content: input }],
      jinja: true, enable_thinking: false, reasoning_format: "none",
      ...(schema === undefined ? {} : { response_format: { type: "json_schema", json_schema: { strict: true, schema } } }),
      n_predict: WINDOW - tokens.length - 100, temperature, penalty_repeat,
    }).catch((error: unknown) => { throw new EngineStopped("completion", { cause: error }); });
    stopped();
    // A half of a text must never take the place of the whole one. The types say `stopped_limit` is a number, the native side sends a boolean.
    if (result.context_full || result.truncated || result.interrupted || Boolean(result.stopped_limit)) throw new TooLong();
    // `text` is raw: Gemma puts its JSON between ``` marks there. `content` is the answer itself.
    // WHY by the mark of the end: a failure of the graphics in the middle is not an error for the library. It gives back what it has by then, nothing or half a text, with no other mark.
    if (!result.stopped_eos && !Boolean(result.stopped_word)) throw new EngineStopped("cut off");
    const content = result.content ?? "";
    if (content.trim() === "") throw new AiError("bad_output");
    return content;
  } finally {
    signal?.removeEventListener("abort", stop);
    idle = setTimeout(unloadPhoneModel, IDLE_MS);
  }
};

/** One word is asked for, and what comes back is how much likelier "yes" is than "no", see `oneByOne` in lib/ask-all.ts. */
const judgeOnce = async (model: PhoneModel, question: string, signal?: AbortSignal): Promise<number> => {
  const stopped = () => { if (signal?.aborted === true) throw new AiError("cancelled"); };
  stopped();
  clearTimeout(idle);
  const context = await load(model);
  stopped();
  try {
    const { completion_probabilities: words } = await context.completion({
      messages: [{ role: "user", content: question }], jinja: true, enable_thinking: false, reasoning_format: "none",
      // WHY not after sampling: at temperature 0 only the winner is left there, with a probability of 1.
      n_predict: 1, temperature: 0, n_probs: 20, post_sampling_probs: false,
    }).catch((error: unknown) => { throw new EngineStopped("completion", { cause: error }); });
    stopped();
    const top = words?.[0]?.probs ?? [];
    // A failure of the graphics is not an error for the library, see `answerOnce`.
    if (top.length === 0) throw new EngineStopped("cut off");
    const sureOf = (word: string): number => Math.max(NEVER, ...top.filter(({ tok_str, prob }) => prob > 0 && tok_str.trim().toLowerCase() === word).map(({ prob }) => Math.log(prob)));
    return sureOf("yes") - sureOf("no");
  } finally {
    idle = setTimeout(unloadPhoneModel, IDLE_MS);
  }
};
/** For a word that is not even among the twenty likeliest. */
const NEVER = -20;

/** WHY the model is loaded anew: after one failure of the graphics the loaded one refuses every next question at once, and "Tidy up" got four empty answers in a second. */
const answer = async <T>(model: PhoneModel, once: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
  for (let tries = 1; ; ) {
    // Away from the screen the graphics do not work, and an app that holds gigabytes is the first one that iOS closes.
    if (!isOnScreen()) await unload();
    await onScreen();
    // Asked here and not once at the start: "Tidy up" has its next questions in the line already.
    if (isBlown(model.id)) throw new EngineStopped("does not work on this phone");
    const before = countLeaves();
    working = model.id;
    markStart();
    try {
      const content = await once();
      engineWorked(model.id);
      return content;
    } catch (error) {
      engineRests(model.id);
      if (signal?.aborted === true) throw new AiError("cancelled");
      if (!(error instanceof EngineStopped)) throw error;
      console.warn("phone model", error.message, error.cause);
      await unload();
      if (countLeaves() !== before) continue;
      if (tries === 2) {
        engineFailed(model.id);
        throw error;
      }
      tries += 1;
    } finally {
      working = null;
    }
  }
};

const inLine = <T>(model: PhoneModel, once: () => Promise<T>, { signal, isLater }: Pick<Question, "signal" | "isLater">): Promise<T> => {
  waiting += 1;
  return inTurn(() => answer(model, once, signal), isLater).finally(() => { waiting -= 1; });
};
/** What "Ask Kapka" over all notes needs, see lib/ask-all.ts. A search may last for minutes, and a note that was just said is not to wait for its end. */
export const phoneMind = (model: PhoneModel, signal?: AbortSignal): { ask: Ask; sureOf: (question: string) => Promise<number> } => ({
  ask: (question) => inLine(model, () => answerOnce(model, { ...question, signal }), { signal }),
  sureOf: (question) => inLine(model, () => judgeOnce(model, question, signal), { signal, isLater: true }),
});
export const phoneTextModel = (model: PhoneModel): TextModel => {
  const ask = (question: Question): Promise<string> => inLine(model, () => answerOnce(model, question), question);
  return {
    engine: `local/${model.id}`,
    structure: (request, options) => sortNote((question) => ask({ ...question, signal: options?.signal }), { ...request, now: new Date(request.now) }, model.isSmall === true),
    place: (request, options) => placeNote((question) => ask({ ...question, ...options }), { ...request, now: new Date(request.now) }),
    edit: async (request, options) => {
      const text = await phoneEdit((question) => ask({ ...question, signal: options?.signal }), request);
      if (text === null) throw new AiError("bad_output");
      return text;
    },
  };
};

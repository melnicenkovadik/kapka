import { findModel, type PhoneModel } from "@/lib/phone-models";
import { getSettings, type AiSource, type Settings } from "@/db/settings";
import type { Translate } from "@/i18n";
import { AiError, createOwnKeyModel, VENDOR_MODELS, type AiErrorCode, type CallOptions, type TextModel } from "@/kapka-ai";
import type { IconName } from "@/ui/text";
import { BRIDGE_ENGINE, bridgeModel, isBridgeOpen } from "./bridge";
import { isBlown } from "./engine-fuse";
import { isPro } from "./entitlement";
import { isKeyVendor, patchKey, readKey, VENDOR_NAMES } from "./keys";
import { EngineStopped, phoneTextModel, TooLong } from "./phone-ai";
import { hasPhoneModels } from "./phone-fit";
import { activePhoneModel } from "./phone-models";

/** Why the chosen source gave no answer. "quota" is money at the vendor, "too_long" is the small window of a model on the phone, "engine" is a model that did not start or was stopped. */
export type AiProblem = AiErrorCode | "too_long" | "engine";

/** The chosen model that failed too often in a row to be started again by itself. */
export const brokenEngine = (): PhoneModel | null => {
  const { aiSource, phoneModel } = getSettings();
  const model = aiSource === "model" && isPro() ? activePhoneModel(phoneModel) : null;
  return model !== null && isBlown(model.id) ? model : null;
};

/** Also the way through the internet in the first seven days. */
export type ReadySource = AiSource | "bridge";
/** What can really work now without our server: a missing key, consent, model or Kapka Pro, or a model that fails every time, means the rules. */
export const ownSource = (settings: Settings = getSettings(), hasPro = isPro()): AiSource => {
  const { aiSource, keys, keyVendor } = settings;
  if (aiSource === "model" && !hasPro) return "rules";
  if (aiSource === "key") return keys[keyVendor]?.consentAt == null ? "rules" : "key";
  const model = aiSource === "model" ? activePhoneModel(settings.phoneModel) : null;
  return model === null || isBlown(model.id) ? "rules" : "model";
};
/** What one note goes to. In the first seven days, after a yes, the internet comes before the model in the phone. */
export const readySource = (settings: Settings = getSettings(), hasPro = isPro()): ReadySource =>
  settings.aiSource === "model" && hasPro && isBridgeOpen() ? "bridge" : ownSource(settings, hasPro);
/** What many notes at once go to: the phone first, because our server has a limit for a day. */
const sourceForMany = (settings: Settings, hasPro: boolean): ReadySource => {
  const own = ownSource(settings, hasPro);
  return own === "rules" ? readySource(settings, hasPro) : own;
};

/** What the switch "Sort notes with AI" shows: the choice of the person, whether it works at this moment or not. */
export const isAiOn = ({ aiSource }: Settings, hasPro: boolean): boolean => aiSource === "key" || (aiSource === "model" && hasPro && hasPhoneModels);

/**
 * "Tidy up" moves many notes at once, so a guess is worse than nothing: only a model that knows folders may do it.
 * TODO[TIDY]: for the small model try a yes or no question about each pair of a note and a folder.
 */
export const canTidy = (settings: Settings = getSettings(), hasPro = isPro()): boolean => {
  const source = sourceForMany(settings, hasPro);
  return source === "key" || source === "bridge" || (source === "model" && activePhoneModel(settings.phoneModel)?.isSmall !== true);
};

/** The internet first, and when it does not answer, the model in the phone. `engine` and `place` belong to the one that answered last. */
const bridgeOr = (spare: TextModel): TextModel => {
  let now = bridgeModel;
  const run = async <T>(call: (model: TextModel) => Promise<T>, options?: CallOptions): Promise<T> => {
    if (now === spare) return call(spare);
    try {
      return await call(bridgeModel);
    } catch (error) {
      if (options?.signal?.aborted === true) throw error;
      console.warn("bridge", error);
      now = spare;
      return call(spare);
    }
  };
  return {
    get engine() { return now.engine; },
    get place() { return now.place; },
    structure: (request, options) => run((model) => model.structure(request, options), options),
    edit: (request, options) => run((model) => model.edit(request, options), options),
  };
};

/** The model behind the chosen source, or null when only the offline rules are left. */
export const activeModel = async ({ isForMany = false }: { isForMany?: boolean } = {}): Promise<TextModel | null> => {
  const settings = getSettings();
  const { keyVendor, keys } = settings;
  const source = isForMany ? sourceForMany(settings, isPro()) : readySource();
  if (source === "key") {
    const key = await readKey(keyVendor);
    if (key === null) return null;
    return watched(keyVendor, createOwnKeyModel({ vendor: keyVendor, key, model: keys[keyVendor]?.model }), () => createOwnKeyModel({ vendor: keyVendor, key }));
  }
  const model = ownSource() === "model" ? activePhoneModel() : null;
  if (source === "bridge") return model === null ? bridgeModel : bridgeOr(phoneTextModel(model));
  return model === null ? null : phoneTextModel(model);
};

/** Remembers how the key behaves, so its screen can say "the balance is empty" before the person asks. */
const watched = (vendor: keyof typeof VENDOR_NAMES, model: TextModel, fallback: () => TextModel): TextModel => {
  const run = async <T>(call: (model: TextModel) => Promise<T>): Promise<T> => {
    try {
      const result = await call(model);
      if (getSettings().keys[vendor]?.state !== "works") patchKey(vendor, { state: "works" });
      return result;
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      if (error.code === "model_not_found" && model.engine !== `${vendor}/${VENDOR_MODELS[vendor][0].id}`) {
        // The vendor retired the chosen model: go back to the default one, and remember that.
        patchKey(vendor, { model: VENDOR_MODELS[vendor][0].id });
        return call(fallback());
      }
      if (error.code === "invalid_key" || error.code === "quota" || error.code === "no_access") patchKey(vendor, { state: error.code });
      throw error;
    }
  };
  return { engine: model.engine, structure: (request, options) => run((one) => one.structure(request, options)), edit: (request, options) => run((one) => one.edit(request, options)),
    answer: (question, options) => run((one) => { if (one.answer === undefined) throw new AiError("bad_output"); return one.answer(question, options); }) };
};

export const problemOf = (error: unknown): AiProblem => {
  if (error instanceof AiError) return error.code;
  return error instanceof TooLong ? "too_long" : error instanceof EngineStopped ? "engine" : "bad_output";
};

const vendorOf = (engine: string): string => engine.split("/")[0] ?? "";
/** "AI on this phone", "Anthropic, your key": the same words wherever a result says who made it. */
export const engineName = (engine: string, t: Translate): string => {
  const vendor = vendorOf(engine);
  if (engine === BRIDGE_ENGINE) return t("engine_bridge");
  if (isKeyVendor(vendor)) return t("engine_key", { vendor: VENDOR_NAMES[vendor] });
  const model = findModel(engine.slice(vendor.length + 1));
  if (model !== undefined) return t("engine_local", { name: t(`strength_${model.strength}`) });
  // Notes sorted by the cloud of the first builds.
  if (engine === "cloud") return t("ai");
  return t(engine === "heuristic" ? "engine_rules" : "engine_model");
};
/** Under a note: which of the models on the phone it was matters to nobody there. */
export const sortedBy = (engine: string, t: Translate): string => (engine.startsWith("local/") ? t("engine_model") : engineName(engine, t));
export const engineIcon = (engine: string): IconName =>
  isKeyVendor(vendorOf(engine)) ? "key" : engine === BRIDGE_ENGINE ? "globe" : engine === "heuristic" ? "drop" : "device";
/** Which engine the next request will go to. */
export const nextEngine = (settings: Settings, hasPro = isPro()): string => {
  const source = readySource(settings, hasPro);
  return source === "key" ? settings.keyVendor : source === "bridge" ? BRIDGE_ENGINE : source === "model" ? `local/${settings.phoneModel}` : "heuristic";
};

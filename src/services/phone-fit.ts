import { kapkaNative } from "@modules/kapka-native";
import { fitsMemory, PHONE_MODELS, type PhoneModel } from "@/lib/phone-models";

// TODO[LOCAL-LLM-ANDROID]: memory size and SHA-256 come from the iOS module, so Android is not offered any model yet.
export const canRun = (model: PhoneModel): boolean => kapkaNative !== null && fitsMemory(model, kapkaNative.memoryBytes);
/** False when nothing can run here: then the source is not offered, and Kapka Pro is not sold, because the model does all of it. */
export const hasPhoneModels = PHONE_MODELS.some(canRun);

import { router } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { getSettings } from "@/db/settings";
import { VENDOR_LINKS } from "@/kapka-ai";
import type { PlainKey, Translate } from "@/i18n";
import { brokenEngine, readySource, type AiProblem } from "@/services/ai";
import { VENDOR_NAMES } from "@/services/keys";
import { showProblem } from "@/ui/toast";

/** The name people know the current source by. */
export const sourceName = (t: Translate): string => {
  const { aiSource, keyVendor } = getSettings();
  return aiSource === "key" ? VENDOR_NAMES[keyVendor] : t(readySource() === "bridge" ? "aiSource" : "source_model");
};
export const problemText = (problem: AiProblem, t: Translate): string => (problem === "engine" && brokenEngine() !== null ? t("engineOff") : t(`problem_${problem}`, { name: sourceName(t) }));

/** What helps besides trying again. Null when only time or another try can help. */
export const problemFix = (problem: AiProblem): { label: PlainKey; run: () => void } | null => {
  if (problem === "quota") return { label: "topUp", run: () => { openBrowserAsync(VENDOR_LINKS[getSettings().keyVendor].billing).catch(showProblem); } };
  if (problem === "invalid_key" || problem === "no_access") return { label: "checkKey", run: () => router.push("/settings/key") };
  // Its page has the card with everything that can be done.
  if (problem === "engine" && brokenEngine() !== null) return { label: "whatToDo", run: () => router.push("/settings/models") };
  return null;
};

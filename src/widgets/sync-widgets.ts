import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { widgetsDirectory } from "expo-widgets";
import { SLIME_PICTURES } from "@/assets/slime-pictures";
import { effectiveTime, listOpen } from "@/db/reminders";
import { getSettings } from "@/db/settings";
import { i18n } from "@/i18n";
import { addDays, startOfDay } from "@/lib/dates";
import { getProgress } from "@/services/progress";
import { paletteOf } from "@/theme/theme";
import { homeWidget, lockWidget, type KapkaWidgetProps } from "./widgets";

/** How many reminders ahead the widget can show without the app being opened. */
const AHEAD = 8;

const picture = async (name: string): Promise<string> => {
  const module = SLIME_PICTURES[name];
  if (module === undefined) return "";
  const target = new File(widgetsDirectory, `slime-${name}.png`);
  if (!target.exists) {
    const asset = await Asset.fromModule(module).downloadAsync();
    if (asset.localUri === null) return "";
    await new File(asset.localUri).copy(target);
  }
  return target.uri;
};
const colors = (dark: boolean) => {
  const c = paletteOf(getSettings().style, dark);
  return { bg: c.bg, surface: c.surface, text: c.text, muted: c.textMuted, accent: c.accent, onAccent: c.accentText, record: c.record };
};

let last = "";
/** A timeline: when one reminder passes, the widget moves on to the next by itself. */
export const syncWidgets = async (): Promise<void> => {
  const { t, dayTime } = i18n();
  const { level, progress, stage } = getProgress();
  const { style, lock, slimeColor } = getSettings();
  const look = slimeColor !== "style" ? slimeColor : style;
  const now = Date.now();
  const base = {
    slime: await picture(`${look}-${String(stage).padStart(2, "0")}`), level: t("level", { n: level }), levelNumber: String(level), levelWord: t("levelWord"), progress,
    voice: t("recordVoice"), text: t("newTextNote"), light: colors(false), dark: colors(true),
  };
  const next = listOpen().filter((item) => !item.isExample).flatMap((item) => {
    const at = effectiveTime(item);
    const end = at === null ? 0 : item.allDay && item.snoozedUntil === null ? addDays(startOfDay(at), 1).getTime() : at;
    return at !== null && end > now ? [{ item, at, end }] : [];
  }).slice(0, AHEAD);
  const entry = (index: number): KapkaWidgetProps => {
    const row = next[index];
    if (row === undefined) return { ...base, nextLabel: t("nothingPlanned"), nextTitle: "", nextTime: "", nextUrl: "kapka://planner/today" };
    // A locked app keeps its words off the home screen too.
    return { ...base, nextLabel: "", nextTitle: lock ? t("hiddenReminder") : row.item.title, nextTime: dayTime(row.at, row.item.allDay && row.item.snoozedUntil === null), nextUrl: `kapka://reminder/${row.item.id}` };
  };
  const timeline = Array.from({ length: next.length + 1 }, (_, index) => ({ date: new Date(index === 0 ? now : (next[index - 1]?.end ?? now)), props: entry(index) }));
  // iOS limits how often widgets may refresh, so do it only when something visible changed.
  const mark = JSON.stringify(timeline.map(({ date, props }, index) => [index === 0 ? 0 : date.getTime(), props]));
  if (mark === last) return;
  homeWidget.updateTimeline(timeline);
  lockWidget.updateTimeline(timeline);
  last = mark;
};

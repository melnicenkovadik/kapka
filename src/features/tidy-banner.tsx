import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { useLive } from "@/db/client";
import { noteChanges } from "@/db/mirror";
import { countLoose } from "@/db/notes";
import { problemFix, problemText } from "@/features/ai-problem";
import { useI18n } from "@/i18n";
import { forgetLastTidy, isAllInPlace, startTidy, stopTidy, undoTidy, useLastTidy, useTidy } from "@/services/tidy";
import { useTheme } from "@/theme/theme";
import { Bar, IconButton, Mini } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

/** How far "Tidy up" is, then what it came to. That stays until it is closed or until the next one. */
export const TidyBanner = () => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const tidy = useTidy();
  const last = useLastTidy();
  const loose = useLive(countLoose);
  const box = { marginHorizontal: 16, marginBottom: 10, paddingVertical: 10, paddingHorizontal: 14, gap: 8, borderRadius: r.lg, backgroundColor: c.accentSoft };
  if (tidy !== null) return (
    <View style={[box, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
      <View style={{ flex: 1, gap: 6 }}>
        <Txt weight="600" tabular>{t("tidyRunning", { done: tidy.done, n: tidy.total })}</Txt>
        <Bar progress={tidy.total === 0 ? 0 : tidy.done / tidy.total} back="surface" />
      </View>
      <Mini title={t("stop")} onPress={stopTidy} />
    </View>
  );
  if (last === null) return null;
  const { count, missed, problem, isStopped, batchId } = last;
  const hasList = last.isAsked !== true || (batchId !== null && noteChanges(batchId).length > 0);
  const isGood = count > 0 || isAllInPlace(last);
  // Looked at, and no folder fits: that is not "everything in its place".
  const isLeft = count === 0 && isGood && loose > 0;
  const why = problem === null ? undefined : problemText(problem, t);
  const title = count > 0 ? t("notesChanged", { n: count }) : isStopped || isLeft ? t("nothingYet") : isGood ? t("allInPlace") : problem !== null ? t("tidyFailed") : t("notSorted", { n: missed });
  const text = isStopped ? t("tidyStopped", { done: last.done, n: last.total }) : count > 0 && missed > 0 ? [t("notSorted", { n: missed }), why].filter((part) => part !== undefined).join(". ") : isGood ? (count > 0 ? undefined : [t("reviewed", { n: last.seen }), ...(isLeft ? [`${t("noFolder")}: ${loose}`] : [])].join(". ")) : why;
  const fix = problem === null ? null : problemFix(problem);
  const undo = () => { toast(t(undoTidy(last).left > 0 ? "undonePart" : "tidyUndone")); };
  return (
    <View style={[box, { paddingRight: 4 }]}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Pressable onPress={() => router.push("/tidy")} disabled={!isGood || isLeft || last.isAsked === true} accessibilityRole={isGood && !isLeft && last.isAsked !== true ? "button" : undefined} style={{ flex: 1, minHeight: 44, justifyContent: "center", gap: 2 }}>
          <Txt weight="600">{title}</Txt>
          {text === undefined ? null : <Txt v="caption">{text}</Txt>}
        </Pressable>
        <IconButton icon="x" size={18} label={t("close")} onPress={forgetLastTidy} />
      </View>
      {isAllInPlace(last) ? null : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingRight: 10 }}>
          {count > 0 ? <>{hasList ? <Mini solid title={t("seeChanges")} onPress={() => router.push({ pathname: "/tidy", params: { list: "1" } })} /> : null}<Mini title={t("undoAll")} onPress={undo} /></> : null}
          {missed === 0 && count > 0 ? null : <Mini solid={count === 0} title={t(fix?.label ?? "tryAgain")} onPress={fix?.run ?? (() => { startTidy().catch(showProblem); })} />}
        </View>
      )}
    </View>
  );
};

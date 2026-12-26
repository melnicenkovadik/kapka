import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, AppState, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "@/db/client";
import { listFolders } from "@/db/folders";
import { noteChanges, type NoteChange } from "@/db/mirror";
import { useSettings } from "@/db/settings";
import { DownloadStrip } from "@/features/home-cards";
import { withPro } from "@/features/pro";
import { useI18n } from "@/i18n";
import { inGb } from "@/lib/phone-models";
import { stageForLevel } from "@/lib/xp";
import { canTidy } from "@/services/ai";
import { usePro } from "@/services/entitlement";
import { activateModel, spaceForTidy, startDownload, tidyModel, usePhoneModels } from "@/services/phone-models";
import { cheer } from "@/services/plans";
import { useProgress } from "@/services/progress";
import { startTidy, undoTidy, undoTidyOf, useLastTidy, type LastTidy } from "@/services/tidy";
import { useTheme } from "@/theme/theme";
import { Button, Empty, IconButton, Screen, Tint, TopBar } from "@/ui/kit";
import { FOOT_AT, Slime } from "@/ui/slime";
import { Txt, type IconName } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

/** The chosen source is too weak at folders, so it is not asked at all. */
const Needs = () => {
  const { t, tag } = useI18n();
  const { items } = usePhoneModels();
  const model = tidyModel;
  const state = items.find((item) => item.model.id === model?.id)?.state;
  const [missing, setMissing] = useState(spaceForTidy);
  useEffect(() => { const subscription = AppState.addEventListener("change", (next) => { if (next === "active") setMissing(spaceForTidy()); }); return () => subscription.remove(); }, []);
  const gb = (bytes: number): string => new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(Math.ceil(bytes / 1e8) / 10);
  const button = model === null ? <Button title={t("source_key")} onPress={() => router.push("/settings/key")} />
    : state?.at === "ready" ? <Button title={t("useIt")} onPress={withPro("aiOnPhone", () => activateModel(model))} />
    : missing > 0 ? <><Txt center color="textMuted">{t("freeUp", { n: gb(missing) })}</Txt><Button title={t("checkAgain")} onPress={() => setMissing(spaceForTidy())} /></>
    : <Button title={`${t("download")}, ${t("inGb", { n: inGb(model.bytes, tag) })}`} onPress={withPro("aiOnPhone", () => startDownload(model, { isOneTap: true }))} />;
  return (
    <View style={{ flex: 1, justifyContent: "center", gap: 20, padding: 24 }}>
      <Txt v="heading" center>{model === null ? t("tidyNeedsKey") : t("tidyNeeds", { name: t(`strength_${model.strength}`) })}</Txt>
      {state !== undefined && "have" in state ? <View style={{ marginHorizontal: -16 }}><DownloadStrip /></View> : button}
    </View>
  );
};

/** What was changed, by folders. Each note can go back on its own. */
const Changes = ({ last }: { last: LastTidy }) => {
  const { t } = useI18n();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { batchId } = last;
  const changes = useLive(useCallback(() => (batchId === null ? [] : noteChanges(batchId)), [batchId]));
  const folders = useLive(listFolders);
  const of = (id: string): NoteChange[] => changes.filter(({ folderId }) => folderId === id);
  // Only a tag or the text: the note stands where it was.
  const stayed = changes.filter(({ folderId }) => folderId == null || !folders.some(({ id }) => id === folderId));
  const groups = [...folders.map((folder) => ({ ...folder, rows: of(folder.id) })), { id: "", name: t("sameFolder"), icon: "text", color: "accent", rows: stayed }].filter(({ rows }) => rows.length > 0);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      {groups.map(({ id, name, icon, color, rows }) => (
        <View key={id} style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 4 }}>
            <Tint icon={icon as IconName} color={color} />
            <Txt v="heading" accessibilityRole="header" style={{ flex: 1 }}>{name}</Txt>
            <Txt color="textMuted" tabular>{rows.length}</Txt>
          </View>
          {rows.map((row, at) => (
            <View key={row.id} style={{ flexDirection: "row", alignItems: "center", borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.border }}>
              <Pressable onPress={() => router.push(`/note/${row.noteId}`)} accessibilityRole="button" style={{ flex: 1, paddingVertical: 10, minHeight: 56, justifyContent: "center" }}>
                <Txt weight="600" numberOfLines={1}>{row.title}</Txt>
                {row.tags.length === 0 ? null : <Txt v="label" weight="600" color="accent">{row.tags.map((tag) => `+ #${tag}`).join("  ")}</Txt>}
                {row.hasText ? <Txt v="label" color="textMuted">{t("textFixed")}</Txt> : null}
              </Pressable>
              <IconButton icon="undo" size={20} label={`${t("undo")}: ${row.title}`} onPress={() => { if (changes.length === 1) router.back(); undoTidyOf(last, row); }} />
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
};

/** How long Kapka is in the air: it lands, smiles and the phone shakes at the same moment. */
const LANDS = 620;
/** A young slime is small in its picture, an old one fills it. */
const GROWN = [1.6, 1.35, 1.15];
const Joy = ({ last }: { last: LastTidy }) => {
  const { t } = useI18n();
  const { level } = useProgress();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const [landed, setLanded] = useState(still);
  const title = last.count > 0 ? t("inPlace", { n: last.count }) : t("allInPlace");
  const text = last.count > 0 || last.seen === 0 ? undefined : t("reviewed", { n: last.seen });
  useEffect(() => {
    const timer = setTimeout(() => { setLanded(true); cheer(); }, still ? 0 : LANDS);
    return () => clearTimeout(timer);
  }, [still]);
  useEffect(() => { AccessibilityInfo.announceForAccessibility([title, text].filter((part) => part !== undefined).join(". ")); }, [title, text]);
  const undo = () => { const { left } = undoTidy(last); router.back(); toast(t(left > 0 ? "undonePart" : "tidyUndone")); };
  const side = Math.min(300, height * 0.35);
  const grown = GROWN[stageForLevel(level) - 1] ?? 1;
  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
        <View style={{ width: side, height: side, marginBottom: 8 }}>
          <Slime level={level} size={side * grown} mood={landed ? "proud" : "happy"} jump={1} burst={side} onPoke={() => undefined}
            containerStyle={{ position: "absolute", left: (side * (1 - grown)) / 2, top: side * (1 - grown) * FOOT_AT }} />
        </View>
        <Txt v="display" center accessibilityRole="header">{title}</Txt>
        {text === undefined ? null : <Txt center color="textMuted">{text}</Txt>}
      </ScrollView>
      <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: insets.bottom + 12 }}>
        {last.count === 0 ? null : <Button kind="ghost" title={t("undoAll")} onPress={undo} />}
        <Button title={t("ready")} onPress={() => router.back()} />
      </View>
    </>
  );
};

/** Opened from the banner on Folders, and when there is no model for the work. The work itself needs no page. */
export default function TidyUp() {
  const { t } = useI18n();
  const { list } = useLocalSearchParams<{ list?: string }>();
  const last = useLastTidy();
  // "Undo all" forgets it while the page is still closing.
  const [opened] = useState(last);
  const settings = useSettings();
  const canRun = canTidy(settings, usePro());
  const isWaiting = opened === null;
  // It starts by itself when the model arrives or the key begins to work.
  useEffect(() => {
    if (!isWaiting || !canRun) return;
    startTidy().catch(showProblem);
    router.back();
  }, [isWaiting, canRun]);
  return (
    <Screen>
      <TopBar close title={t(list === undefined ? "tidyUp" : "changes")} />
      {opened === null ? (canRun ? null : <Needs />) : list === undefined ? <Joy last={opened} /> : last === null ? <Empty title={t("nothingYet")} /> : <Changes last={last} />}
    </Screen>
  );
}

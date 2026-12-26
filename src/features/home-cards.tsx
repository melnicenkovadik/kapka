import { router } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Pressable, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLive } from "@/db/client";
import { markSeen, unseenBatch, type Batch } from "@/db/mirror";
import { listNotes } from "@/db/notes";
import { useSettings } from "@/db/settings";
import { closeMissed, useMissed } from "@/features/ai-start";
import { EngineCard } from "@/features/engine-card";
import { openPrices, withPro } from "@/features/pro";
import { useNow } from "@/features/use-now";
import { duration, useI18n } from "@/i18n";
import type { Offer } from "@/lib/actions";
import { DAY } from "@/lib/dates";
import { inGb } from "@/lib/phone-models";
import { brokenEngine } from "@/services/ai";
import { useAgreed } from "@/services/bridge";
import { captureRecording } from "@/services/capture";
import { closeOffers, openOffers } from "@/services/pipeline";
import { closeTrialOver, useTrialOver } from "@/services/entitlement";
import { deleteDraft, listDrafts, readDraft } from "@/services/files";
import { hasPhoneModels } from "@/services/phone-fit";
import { useAssistants } from "@/services/mirror";
import { activePhoneModel, closeArrival, getArrival, pauseDownload, seeArrival, startDownload, turnOnPhoneAi, usePhoneModels } from "@/services/phone-models";
import { cheer } from "@/services/plans";
import { stopTidy, useTidy, type Tidy } from "@/services/tidy";
import { useTheme } from "@/theme/theme";
import { Banner, Bar, IconButton, Mini } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Icon, Txt, type IconName } from "@/ui/text";

const Card = ({ icon, lead, title, text, onPress, children, below }: { icon?: IconName; lead?: ReactNode; title: string; text?: string; onPress?: () => void; children: ReactNode; below?: ReactNode }) => {
  const { c, r } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginTop: 8, paddingVertical: 10, paddingLeft: 14, paddingRight: 6, borderRadius: r.lg, backgroundColor: c.accentSoft }}>
      {icon === undefined ? lead : <Icon name={icon} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Pressable onPress={onPress} disabled={onPress === undefined} accessibilityRole={onPress === undefined ? undefined : "button"} style={{ gap: 3 }}>
          <Txt weight="600" style={{ lineHeight: 21 }}>{title}</Txt>
          {text === undefined ? null : <Txt v="label">{text}</Txt>}
        </Pressable>
        {below}
      </View>
      {children}
    </View>
  );
};

/** The model on its way: how long is left, by its real speed. `isPlain`: in the first run there is nowhere to go yet. */
export const DownloadStrip = ({ isPlain = false }: { isPlain?: boolean }) => {
  const { t, tag } = useI18n();
  const { items, minutes } = usePhoneModels();
  const item = items.find(({ state }) => state.at === "downloading" || state.at === "checking" || state.at === "waiting") ?? items.find(({ state }) => "have" in state);
  if (item === undefined || !("have" in item.state)) return null;
  const { model, state } = item;
  const total = inGb(model.bytes, tag);
  const amount = t("modelProgress", { have: inGb(state.have, tag), total });
  const bar = <View style={{ marginTop: 5 }}><Bar progress={state.have / model.bytes} back="surface" /></View>;
  const go = () => startDownload(model);
  const open = () => router.push("/settings/models");
  const small = { alignSelf: "flex-start", marginTop: 6 } as const;
  const card = (title: string, text: string | undefined, below: ReactNode, button: ReactNode = null) =>
    <Card lead={<Slime level={1} size={92} containerStyle={{ marginTop: -46, marginBottom: -13, marginHorizontal: -20 }} />} title={title} text={text} below={below} onPress={isPlain ? undefined : () => router.push("/settings/ai")}>{button ?? <View style={{ width: 8 }} />}</Card>;
  switch (state.at) {
    case "downloading": return card(t("aiMoving"), minutes === null ? amount : minutes === 0 ? t("littleMore") : t("minutesLeft", { n: minutes }), bar, <IconButton icon="pause" label={t("pauseIt")} onPress={() => pauseDownload(model)} />);
    case "paused": return card(t("aiPaused"), amount, bar, <IconButton icon="play" label={t("resumeIt")} onPress={withPro("aiOnPhone", go)} />);
    case "waiting": return card(t(state.isOffline ? "aiWaitsNet" : "aiWaitsWifi"), t("inGb", { n: total }), state.isOffline ? null : <Mini title={t("useMobile")} back="surface" style={small} onPress={() => { pauseDownload(model); startDownload(model, { mayUseMobile: true }); }} />);
    case "checking": return card(t("almostDone"), undefined, bar);
    default: return card(t("downloadStopped"), undefined, <Mini title={t("checkIt")} back="surface" style={small} onPress={isPlain ? go : open} />);
  }
};

/** AI is on the phone. The same card in the same place, celebrating once: it goes with the next note, after a day or with its cross. */
const ArrivedCard = ({ seenAt }: { seenAt: number | null }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const isAgreed = useAgreed();
  const { isOn: hasCopy } = useAssistants();
  const isFront = useIsFocused();
  const [isNew] = useState(seenAt === null);
  useEffect(() => { if (seenAt === null && isFront) { seeArrival(); cheer(); } }, [seenAt, isFront]);
  // With the assistants, which have a copy of the notes on the server, neither sentence is true.
  const text = hasCopy ? undefined : t(isAgreed ? "textStaysHere" : "sortsNow");
  return (
    <Animated.View entering={FadeIn.duration(200)} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginTop: 8, paddingVertical: 14, paddingLeft: 10, paddingRight: 6, borderRadius: r.lg, backgroundColor: c.mark }}>
      <Slime level={21} mood="proud" size={132} jump={isNew && isFront ? 1 : 0} containerStyle={{ marginTop: -62, marginBottom: -18, marginHorizontal: -24 }} />
      <View accessible style={{ flex: 1, gap: 3 }}>
        <Txt weight="600" color="markText" style={{ lineHeight: 21 }}>{t("phoneAiReady")}</Txt>
        {text === undefined ? null : <Txt v="label" color="markText">{text}</Txt>}
      </View>
      <IconButton icon="x" color="markText" label={t("close")} onPress={closeArrival} />
    </Animated.View>
  );
};
const useArrival = (): ReturnType<typeof getArrival> => {
  const now = useNow();
  const { aiSource } = useSettings();
  const arrival = useLive(getArrival);
  const last = useLive(() => listNotes({ limit: 1, byDate: true })[0]?.createdAt ?? 0);
  if (arrival === null || aiSource !== "model") return null;
  return arrival.seenAt !== null && (last > arrival.seenAt || now > arrival.seenAt + DAY) ? null : arrival;
};

/** The store did not answer in the first run. Asked once more, here. */
const MissedCard = () => {
  const { t } = useI18n();
  const turnOn = withPro("aiOnPhone", () => { closeMissed(); turnOnPhoneAi(); });
  return (
    <Card icon="device" title={t("aiMissing")} below={<Mini solid title={t("turnOn")} onPress={turnOn} style={{ alignSelf: "flex-start", marginTop: 4 }} />}>
      <IconButton icon="x" label={t("close")} onPress={closeMissed} />
    </Card>
  );
};

const AssistantCard = ({ batch }: { batch: Batch }) => {
  const { t } = useI18n();
  const open = () => router.push(`/changes/${batch.id}`);
  const applied = batch.changes.filter(({ status }) => status === "applied");
  return (
    <Card icon="chat" title={t("changesBy", { name: batch.assistant, n: applied.length })} text={applied.length === 1 ? applied[0]?.summary : undefined} onPress={open}>
      <Mini solid title={t("seeChanges")} onPress={open} />
      <IconButton icon="x" label={t("close")} onPress={() => markSeen(batch)} />
    </Card>
  );
};

/** Plans that Kapka was not sure of in a note saved with no screen after it. */
const OffersCard = ({ id, offers }: { id: string; offers: Offer[] }) => {
  const { t, planTime } = useI18n();
  const open = () => router.push(`/sorted/${id}`);
  const text = offers.slice(0, 2).map(({ title, dueAt, allDay }) => `${title}. ${dueAt === null ? t("noDate") : planTime(dueAt, allDay)}`).join("\n");
  return (
    <Card icon="bell" title={t("offersTitle", { n: offers.length })} text={text} onPress={open}>
      <Mini solid title={t("seeChanges")} onPress={open} />
      <IconButton icon="x" label={t("close")} onPress={() => closeOffers(id)} />
    </Card>
  );
};

const TidyCard = ({ done, total }: Tidy) => {
  const { t } = useI18n();
  return (
    <Card icon="broom" title={t("tidyRunning", { done, n: total })} onPress={() => router.navigate("/folders")} below={<View style={{ marginTop: 3 }}><Bar progress={total === 0 ? 0 : done / total} back="surface" /></View>}>
      <Mini title={t("stop")} onPress={stopTidy} style={{ marginRight: 8 }} />
    </Card>
  );
};

/** Recordings and texts that a crash, a dead battery or iOS left behind. Empty ones are cleared away, so they never hide a real one. */
const loadDrafts = (): string[] => listDrafts().filter((id) => {
  const { bytes, text, typed = "", page } = readDraft(id);
  if (bytes.length > 0 || text !== "" || typed !== "" || (page !== undefined && (page.body.trim() !== "" || page.pictures.length > 0))) return true;
  deleteDraft(id);
  return false;
});
const Rescue = ({ id, onDone }: { id: string; onDone: () => void }) => {
  const { t, dayTime } = useI18n();
  const draft = readDraft(id);
  const isText = draft.bytes.length === 0;
  const words = (draft.page?.body ?? "").trim().replace(/\s+/g, " ");
  return (
    <View style={{ marginTop: 8 }}>
      <Banner
        icon={isText ? "pencil" : "mic"} title={t(isText ? "rescueText" : "rescueTitle")} text={`${dayTime(draft.startedAt, false)}${isText ? (words === "" ? "" : `: ${words.length > 60 ? `${words.slice(0, 60)}…` : words}`) : `, ${duration(draft.durationMs)}`}`}
        action={t("save")} onAction={() => { const note = captureRecording(id); onDone(); router.push(`/sorted/${note}`); }}
        second={t("delete")} onSecond={() => Alert.alert(t("discardTitle"), t("discardText"), [{ text: t("cancel"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: () => { deleteDraft(id); onDone(); } }])}
      />
    </View>
  );
};

/** One card at a time, the most urgent one. */
export const HomeCard = () => {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState(loadDrafts);
  const batch = useLive(unseenBatch);
  const asked = useLive(() => openOffers(Date.now()))[0];
  const isTrialOver = useTrialOver();
  const { items } = usePhoneModels();
  const tidy = useTidy();
  const isBroken = useLive(brokenEngine) !== null;
  const arrival = useArrival();
  const isMissed = useMissed() && hasPhoneModels && activePhoneModel() === null;
  const draft = drafts[0];
  if (draft !== undefined) return <Rescue key={draft} id={draft} onDone={() => setDrafts(loadDrafts())} />;
  if (asked !== undefined) return <OffersCard key={asked.id} {...asked} />;
  if (batch !== null) return <AssistantCard batch={batch} />;
  if (tidy !== null) return <TidyCard {...tidy} />;
  if (items.some(({ state }) => "have" in state)) return <DownloadStrip />;
  if (isBroken) return <EngineCard />;
  if (arrival !== null) return <ArrivedCard seenAt={arrival.seenAt} />;
  if (isMissed) return <MissedCard />;
  if (!isTrialOver || !hasPhoneModels) return null;
  return (
    <Card icon="device" title={t("trialOverTitle")} text={t("trialOverText")} onPress={() => openPrices()} below={<Mini solid title={t("turnBackOn")} onPress={() => openPrices()} style={{ alignSelf: "flex-start", marginTop: 4 }} />}>
      <IconButton icon="x" label={t("close")} onPress={closeTrialOver} />
    </Card>
  );
};

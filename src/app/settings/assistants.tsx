import { setStringAsync } from "expo-clipboard";
import { Redirect, router, useFocusEffect } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useLive } from "@/db/client";
import { isUndone, listBatches } from "@/db/mirror";
import { Panel } from "@/features/choose-folder";
import { legalUrl } from "@/features/legal";
import { openLock, openPrices } from "@/features/pro";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { ApiError } from "@/services/api";
import type { Connection, LinkCode } from "@/services/contract";
import { usePro } from "@/services/entitlement";
import { ASSISTANTS_ON, disconnect, listConnections, makeLinkCode, syncMirror, turnOffAssistants, turnOnAssistants, useAssistants } from "@/services/mirror";
import { Banner, Button, List, Mini, Note, Row, Section, Status } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { toast } from "@/ui/toast";

const LOOK_MS = 15_000;
const WAIT_MS = 4000;
const problemKey = (code: string) => (code === "mirror_full" ? "problem_mirror_full" : code === "too_many_connections" ? "problem_too_many" : code === "cloud_required" ? "locked_assistants" : "problem_mirror");

function Assistants() {
  const { t, dayMonth, when } = useI18n();
  const isPro = usePro();
  const { isOn, isLeaving, problem } = useAssistants();
  const batches = useLive(listBatches);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [isAsking, setAsking] = useState(false);
  const [isConnecting, setConnecting] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const works = isOn && isPro && !isBusy;

  const tell = (error: unknown): void => {
    console.warn("assistants", error);
    toast(t(problemKey(error instanceof ApiError ? error.code : "")));
  };
  // The assistant works on another screen while this one is open, so it looks again by itself.
  useFocusEffect(useCallback(() => {
    if (!works) return;
    const look = () => { syncMirror().then(listConnections).then(setConnections, (error: unknown) => console.warn("connections", error)); };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [works]));

  const agree = () => {
    setAsking(false);
    setBusy(true);
    turnOnAssistants().catch(tell).finally(() => setBusy(false));
  };
  const toggle = () => {
    if (!isOn) return isPro ? setAsking(true) : openLock("assistants", () => setAsking(true));
    Alert.alert(t("assistantsOffTitle"), t("assistantsOffText"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("turnOff"), style: "destructive", onPress: () => { setConnections([]); turnOffAssistants().then((isGone) => { if (isGone) toast(t("assistantsGone")); }, tell); } },
    ]);
  };
  const remove = ({ id, name }: Connection) => Alert.alert(t("disconnectTitle", { name }), undefined, [
    { text: t("cancel"), style: "cancel" },
    { text: t("disconnect"), style: "destructive", onPress: () => { disconnect(id).then(() => { setConnections((known) => known.filter((item) => item.id !== id)); toast(t("disconnected", { name })); }, tell); } },
  ]);
  return (
    <SettingsPage title={t("assistants")}>
      {isOn && !isPro ? <Banner icon="cloud" title={t("inPro", { name: t("assistants") })} action={t("prices")} onAction={openPrices} /> : null}
      <List><Row icon="chat" title={t("assistantsAccess")} isOn={isOn} disabled={isBusy} onPress={toggle} /></List>
      {isOn || isBusy || isLeaving ? null : <Note>{t("assistantsText")}</Note>}
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        {isBusy ? <Status color="accent" text={t("mirrorSending")} />
          : isLeaving ? <Status icon="wifi" color="warning" text={t("assistantsLeaving")} />
          : isOn && isPro && problem !== null ? <Status icon="alert" color="warning" text={t(problemKey(problem))} action={t("retry")} onAction={() => void syncMirror()} /> : null}
      </View>
      {works ? (
        <>
          {connections.length === 0 ? null : (
            <>
              <Section title={t("connected")} />
              <List plain>
                {connections.map((item) => <Row key={item.id} hasButtons title={item.name} sub={[item.host, dayMonth(item.createdAt)].filter((text) => text !== null).join(", ")} trail={<Mini title={t("disconnect")} onPress={() => remove(item)} />} />)}
              </List>
            </>
          )}
          <Button title={t("connectAssistant")} onPress={() => setConnecting(true)} style={{ marginHorizontal: 16, marginTop: 12 }} />
        </>
      ) : null}
      {batches.length === 0 ? null : (
        <>
          <Section title={t("changes")} />
          <List plain>
            {batches.map((batch) => <Row key={batch.id} title={t("changesBy", { name: batch.assistant, n: batch.changes.length })} sub={isUndone(batch) ? t("undoneAll") : batch.changes.at(-1)?.summary} value={when(batch.at)} chevron onPress={() => router.push(`/changes/${batch.id}`)} />)}
          </List>
        </>
      )}
      <Agreement isOpen={isAsking} onClose={() => setAsking(false)} onAgree={agree} />
      <Panel isOpen={isConnecting} title={t("connectTitle")} onClose={() => setConnecting(false)}>
        <Connecting onClose={() => setConnecting(false)} onFail={tell} onDone={(all, added) => { setConnections(all); setConnecting(false); toast(t("assistantConnected", { name: added.name })); }} />
      </Panel>
    </SettingsPage>
  );
}

/** Shown before anything leaves the phone. */
const Agreement = ({ isOpen, onClose, onAgree }: { isOpen: boolean; onClose: () => void; onAgree: () => void }) => {
  const { t, lang } = useI18n();
  return (
    <Panel isOpen={isOpen} title={t("mirrorTitle")} onClose={onClose}>
      <ScrollView style={{ flexGrow: 0 }}>
        <List>
          <Row icon="cloud" wrap title={t("mirrorWhat")} sub={t("mirrorWhatText")} />
          <Row icon="chat" wrap title={t("mirrorWho")} sub={t("mirrorWhoText")} />
          <Row icon="undo" wrap title={t("mirrorOff")} sub={t("mirrorOffText")} />
          <Row icon="lock" title={t("privacyPolicy")} chevron onPress={() => void openBrowserAsync(legalUrl("privacy", lang))} />
        </List>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
        <Button kind="ghost" title={t("notNow")} onPress={onClose} style={{ flex: 1 }} />
        <Button title={t("allow")} onPress={onAgree} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
};

type ConnectingProps = { onClose: () => void; onFail: (error: unknown) => void; onDone: (all: Connection[], added: Connection) => void };
/** The address and the code, until the assistant shows up in the list. */
const Connecting = ({ onClose, onFail, onDone }: ConnectingProps) => {
  const { t, time } = useI18n();
  const [link, setLink] = useState<LinkCode | null>(null);
  const [isOver, setOver] = useState(false);
  const known = useRef<ReadonlySet<string> | null>(null);
  const report = useRef({ onClose, onFail, onDone });
  useEffect(() => { report.current = { onClose, onFail, onDone }; });

  const ask = useCallback(() => (known.current === null ? listConnections() : Promise.resolve(null)).then((all) => {
    if (all !== null) known.current = new Set(all.map(({ id }) => id));
    return makeLinkCode();
  }).then((made) => {
    setLink(made);
    setOver(false);
  }).catch((error: unknown) => {
    report.current.onClose();
    report.current.onFail(error);
  }), []);
  useEffect(() => { void ask(); }, [ask]);
  useEffect(() => {
    if (link === null) return;
    const timer = setInterval(() => {
      if (Date.now() >= link.expiresAt) setOver(true);
      listConnections().then((all) => {
        const added = all.find(({ id }) => known.current?.has(id) === false);
        if (added !== undefined) report.current.onDone(all, added);
      }, (error: unknown) => console.warn("connections", error));
    }, WAIT_MS);
    return () => clearInterval(timer);
  }, [link]);

  const copy = (text: string) => () => { void setStringAsync(text).then(() => toast(t("copied"))); };
  if (link === null) return <View style={{ paddingHorizontal: 16 }}><Status color="accent" text={t("codeMaking")} /></View>;
  return (
    <>
      <Txt style={{ paddingHorizontal: 16 }}>{t("connectText")}</Txt>
      <List>
        <Row icon="link" hasButtons wrap title={link.url} trail={<Mini title={t("copy")} onPress={copy(link.url)} />} />
        <Row icon="key" hasButtons title={link.code} sub={isOver ? t("codeOver") : t("codeUntil", { time: time(link.expiresAt) })} isDone={isOver} trail={isOver ? <Mini solid title={t("newCode")} onPress={() => void ask()} /> : <Mini title={t("copy")} onPress={copy(link.code)} />} />
      </List>
      <View style={{ paddingHorizontal: 16 }}>{isOver ? null : <Status color="accent" text={t("connectWaiting")} />}</View>
      <Button kind="ghost" title={t("close")} onPress={onClose} style={{ marginHorizontal: 16 }} />
    </>
  );
};

/** Parked: it is in no menu, and a link must not open it either. */
export default function AssistantsPage() {
  return ASSISTANTS_ON ? <Assistants /> : <Redirect href="/settings" />;
}

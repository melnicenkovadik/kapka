import { useCalendars, useLocales } from "expo-localization";
import * as QuickActions from "expo-quick-actions";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { rollEvents } from "@/db/reminders";
import { expiredTrash, purgeNotes, resetStuckSorting } from "@/db/notes";
import { useSettings } from "@/db/settings";
import { phoneOf, setPhone, useI18n } from "@/i18n";
import { useLive } from "@/db/client";
import { DAY } from "@/lib/dates";
import { ownSource, readySource } from "@/services/ai";
import { hearWaiting } from "@/services/capture";
import { useSpeechPack } from "@/services/phone-speech";
import { sortWaiting } from "@/services/pipeline";
import { kapkaNative } from "@modules/kapka-native";
import { clearTemporary, deleteMedia } from "@/services/files";
import { dropOrphanKeys } from "@/services/keys";
import { listenNotifications } from "@/services/notifications";
import { countClosed } from "@/services/engine-fuse";
import { resumeDownloads } from "@/services/phone-models";
import { ASSISTANTS_ON, startMirror } from "@/services/mirror";
import { startStore } from "@/services/store";
import { startSync, syncNow } from "@/services/sync";
import { resumeSuggest } from "@/services/suggest";
import { resumeTidy } from "@/services/tidy";

const TRASH_DAYS = 30;
const purgeTrash = (): void => {
  const ids = expiredTrash(Date.now() - TRASH_DAYS * DAY);
  if (ids.length > 0) deleteMedia(purgeNotes(ids));
};

const run = (id: string): void => {
  if (id === "today") router.navigate({ pathname: "/planner", params: { stamp: String(Date.now()) } });
  else router.push(`/capture/${id === "voice" ? "voice" : "text"}` as Href);
};

/** Work that belongs to no screen. `isOpen` is false until the first run is over and the app is unlocked. */
export const useStartup = (isOpen: boolean): void => {
  const { t, lang } = useI18n();
  const { onboarded } = useSettings();
  const { is24, region, firstDay } = phoneOf(useCalendars()[0], useLocales()[0]);
  useEffect(() => {
    countClosed();
    resetStuckSorting();
    purgeTrash();
    rollEvents(Date.now());
    // Tidying up must never stop the app from opening.
    try { clearTemporary(); } catch (error: unknown) { console.warn("temporary files", error); }
    startStore();
    resumeDownloads();
    dropOrphanKeys().catch((error: unknown) => console.warn("keys", error));
    const stop = startSync();
    const stopMirror = ASSISTANTS_ON ? startMirror() : () => undefined;
    // The buttons on a notification work even while the app is locked; only opening a plan has to wait.
    const stopNotifications = listenNotifications((id) => {
      const href: Href = id === null ? "/planner" : `/reminder/${id}`;
      if (isReady) router.push(href);
      else waitingHref = href;
    });
    // Time passes while the app sleeps: the week of notifications ahead has to move with it.
    const subscription = AppState.addEventListener("change", (state) => { if (state !== "active") return;
      rollEvents(Date.now());
      void syncNow(); });
    return () => {
      stop();
      stopMirror();
      stopNotifications();
      subscription.remove();
    };
  }, []);
  // Notifications and widgets carry the hour and the date as text.
  useEffect(() => { if (setPhone({ is24, region, firstDay })) void syncNow(); }, [is24, region, firstDay]);
  // At every start, and again when the speech pack or the model arrives: what was not finished goes on.
  const canHear = useSpeechPack().at === "ready";
  useEffect(() => { hearWaiting().catch((error: unknown) => console.warn("unheard", error)); }, [canHear]);
  // WHY both: the internet may stay the first choice while the model arrives, and a note that waited for it must not wait on.
  const source = useLive(() => `${readySource()} ${ownSource()}`);
  useEffect(() => { sortWaiting().then(resumeTidy).then(resumeSuggest).catch((error: unknown) => console.warn("waiting notes", error)); }, [source]);
  useEffect(() => {
    QuickActions.setItems([
      { id: "voice", title: t("recordVoice"), icon: "symbol:mic.fill" },
      { id: "text", title: t("newTextNote"), icon: "symbol:square.and.pencil" },
      { id: "today", title: t("today"), icon: "symbol:calendar" },
    ]).catch((error: unknown) => console.warn("quick actions", error));
  }, [t, lang]);
  useEffect(() => {
    if (!onboarded) return;
    // A locked app still records at once; the rest waits for its owner.
    const start = (id: string | null): void => {
      const isNow = isOpen || id === "voice";
      waitingAction = isNow ? null : id;
      if (isNow && id !== null) run(id);
    };
    // iOS keeps the action in our own module, see QuickActionKeeper.swift; elsewhere the library has it.
    const asked = kapkaNative !== null ? kapkaNative.takeQuickAction() : isInitialDone ? null : (QuickActions.initial?.id ?? null);
    isInitialDone = true;
    start(asked ?? waitingAction);
    const actions = QuickActions.addListener(({ id }) => {
      kapkaNative?.takeQuickAction();
      start(id);
    });
    isReady = isOpen;
    if (isOpen && waitingHref !== null) router.push(waitingHref);
    if (isOpen) waitingHref = null;
    return () => {
      isReady = false;
      actions.remove();
    };
  }, [isOpen, onboarded]);
};
let isInitialDone = false;
let isReady = false;
let waitingAction: string | null = null;
let waitingHref: Href | null = null;

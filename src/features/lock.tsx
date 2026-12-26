import * as LocalAuthentication from "expo-local-authentication";
import { usePathname } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useSettings } from "@/db/settings";
import { i18n, useI18n } from "@/i18n";
import { useProgress } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { AboveAll } from "@/ui/above-all";
import { Button, Paper } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Txt } from "@/ui/text";

/** Face ID with the phone passcode as the fallback. */
export const confirmOwner = async (): Promise<boolean> =>
  (await LocalAuthentication.authenticateAsync({ promptMessage: i18n().t("unlockPrompt"), cancelLabel: i18n().t("cancel") })).success;
export const canLock = async (): Promise<boolean> => (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

/** Leaving for less than this keeps the app open: the photo picker or a short call is not leaving. */
const GRACE_MS = 30_000;

/** How long the recorder slides in; until then the notes behind it would show. */
const SLIDE_MS = 600;
/** Time for a link from a widget or the Action button to arrive before Face ID is asked. */
const LINK_MS = 400;

/** The recorder works without unlocking: it shows only the recording itself. Everything it leads to is locked again. */
export const useLock = (): { isLocked: boolean; isCovered: boolean; unlock: () => void } => {
  const { lock } = useSettings();
  const [isLocked, setLocked] = useState(lock);
  const [isCovered, setCovered] = useState(false);
  const leftAt = useRef<number | null>(null);
  const isAsking = useRef(false);
  const unlock = useCallback(() => {
    if (isAsking.current) return;
    isAsking.current = true;
    confirmOwner().then((isOwner) => { if (isOwner) setLocked(false); }, (error: unknown) => console.warn("lock", error)).finally(() => { isAsking.current = false; });
  }, []);
  useEffect(() => {
    if (!lock) return;
    const subscription = AppState.addEventListener("change", (state) => {
      // The Face ID window itself makes the app inactive; it is not a reason to cover or lock.
      if (isAsking.current) return;
      setCovered(state !== "active");
      if (state === "background") leftAt.current = Date.now();
      if (state === "active" && leftAt.current !== null) {
        if (Date.now() - leftAt.current > GRACE_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [lock]);
  const isRecorder = usePathname() === "/capture/voice";
  const [hasSlidIn, setSlidIn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlidIn(isRecorder), isRecorder ? SLIDE_MS : 0);
    return () => clearTimeout(timer);
  }, [isRecorder]);
  const isShut = lock && isLocked;
  useEffect(() => {
    if (!isShut || isRecorder) return;
    const timer = setTimeout(() => { if (AppState.currentState === "active") unlock(); }, LINK_MS);
    return () => clearTimeout(timer);
  }, [isShut, isRecorder, unlock]);
  return { isLocked: isShut && !(isRecorder && hasSlidIn), isCovered: lock && isCovered, unlock };
};

export const LockScreen = ({ onUnlock }: { onUnlock?: () => void }) => {
  const { t } = useI18n();
  const { c } = useTheme();
  const { level } = useProgress();
  return (
    <AboveAll>
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 }]}>
      <Paper />
      <Slime level={level} mood="sleepy" size={190} />
      {onUnlock === undefined ? null : <><Txt v="title" center>{t("locked")}</Txt><Button icon="face" title={t("unlock")} onPress={onUnlock} style={{ marginTop: 8, minWidth: 220 }} /></>}
    </View>
    </AboveAll>
  );
};

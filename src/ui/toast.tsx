import { useEffect, useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { i18n } from "@/i18n";
import { useTheme } from "@/theme/theme";
import { AboveAll } from "./above-all";
import { Txt } from "./text";

type Toast = { id: number; text: string; action?: string; onAction?: () => void };
let current: Toast | null = null;
let queued: Toast | null = null;
const watchers = new Set<() => void>();
const set = (next: Toast | null): void => {
  current = next;
  watchers.forEach((watcher) => watcher());
};
/** A plain message waits its turn, so it never takes "Undo" away. */
export const toast = (text: string, action?: string, onAction?: () => void): void => {
  const next = { id: Date.now(), text, action, onAction };
  if (current?.action !== undefined && action === undefined) queued = next;
  else set(next);
};
/** News that can wait: it never takes away the answer to what the person has just done. */
export const toastAfter = (text: string): void => {
  const next = { id: Date.now(), text };
  if (current === null) set(next); else queued = next;
};
/** For anything unexpected: plain words for the person, details for the log. */
export const showProblem = (error: unknown): void => {
  console.warn("problem", error);
  toast(i18n().t("failed"));
};
const finish = (): void => {
  const next = queued;
  queued = null;
  set(next);
};

const LIFE = 5000;
export const ToastHost = () => {
  const { c, r } = useTheme();
  const insets = useSafeAreaInsets();
  const shown = useSyncExternalStore((watcher) => { watchers.add(watcher); return () => watchers.delete(watcher); }, () => current);
  const id = shown?.id;
  useEffect(() => {
    if (id === undefined) return;
    const timer = setTimeout(finish, LIFE);
    return () => clearTimeout(timer);
  }, [id]);
  if (shown === null) return null;
  return (
    <AboveAll>
    <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, bottom: Math.max(insets.bottom - 10, 12) + 72 }}>
      <Animated.View key={shown.id} entering={FadeInDown.duration(200)} exiting={FadeOutDown.duration(150)} accessibilityLiveRegion="polite"
        style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: r.lg, backgroundColor: c.text }}>
        <Txt weight="500" color="bg" style={{ flex: 1 }}>{shown.text}</Txt>
        {shown.action === undefined ? null : (
          <Pressable hitSlop={12} accessibilityRole="button" onPress={() => { shown.onAction?.(); finish(); }}>
            <Txt weight="700" color="bg" style={{ textDecorationLine: "underline" }}>{shown.action}</Txt>
          </Pressable>
        )}
      </Animated.View>
    </View>
    </AboveAll>
  );
};

import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { router } from "expo-router";
import { Alert, Keyboard, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getSettings } from "@/db/settings";
import { useI18n } from "@/i18n";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Icon, Txt, type IconName } from "@/ui/text";
import { pickPictures } from "./pictures";

const TABS = {
  index: { icon: "home", label: "home" }, planner: { icon: "calendar", label: "planner" },
  folders: { icon: "folder", label: "folders" }, settings: { icon: "gear", label: "settings" },
} as const satisfies Record<string, { icon: IconName; label: string }>;
type Tab = keyof typeof TABS;
const isTab = (name: string): name is Tab => name in TABS;

type T = ReturnType<typeof useI18n>["t"];
export const addPictures = (t: T, onDone: (id: string) => void): void =>
  Alert.alert(t("addPicture"), undefined, [
    { text: t("fromLibrary"), onPress: () => void pickPictures("library", onDone) },
    ...(Platform.OS === "web" ? [] : [{ text: t("fromCamera"), onPress: () => void pickPictures("camera", onDone) }]),
    { text: t("cancel"), style: "cancel" as const },
  ]);
const chooseKind = (t: T): void =>
  Alert.alert(t("newNote"), undefined, [
    { text: t("filter_voice"), onPress: () => router.push("/capture/voice") }, { text: t("filter_text"), onPress: () => router.push("/capture/text") },
    { text: t("photo"), onPress: () => addPictures(t, (id) => router.push(`/sorted/${id}`)) }, { text: t("cancel"), style: "cancel" },
  ]);

const HEIGHT = 60;
/** The page fades out here, before it reaches the glass: rows seen through it made its labels hard to read. */
export const FADE = 40;
/** How far the bar stands above the edge of the screen. */
export const useBarOffset = (): number => Math.max(useSafeAreaInsets().bottom - 10, 12);
/** The space a list keeps at its end, or its last row hides under the bar. */
export const useBarInset = (): number => HEIGHT + useBarOffset() + FADE;

/** The one shape of everything that floats over a page. Glass where the system has it, a plain surface elsewhere. */
export const useCapsule = (): ViewStyle => {
  const { c, shadow } = useTheme();
  return { height: HEIGHT, borderRadius: HEIGHT / 2, backgroundColor: isLiquidGlassAvailable() ? undefined : c.tabBar, borderWidth: isLiquidGlassAvailable() ? 0 : StyleSheet.hairlineWidth, borderColor: c.border, shadowColor: "#000", shadowOffset: { width: 0, height: shadow.y }, shadowRadius: shadow.blur / 2, shadowOpacity: shadow.opacity };
};
export const Glass = () => {
  const { dark } = useTheme();
  return isLiquidGlassAvailable() ? <GlassView colorScheme={dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, { borderRadius: HEIGHT / 2 }]} /> : null;
};

const fade = (isOn: boolean) => ({ opacity: isOn ? 1 : 0, transform: [{ scale: isOn ? 1 : 0.92 }], transitionProperty: ["opacity", "transform"] as ("opacity" | "transform")[], transitionDuration: 120 });

/** Stands apart from the capsule, at its right. */
export const RoundButton = ({ icon, label, onPress, more }: { icon: IconName; label: string; onPress: () => void; /** On a long press. */ more?: { label: string; run: () => void } }) => {
  const { c } = useTheme();
  const capsule = useCapsule();
  return (
    <Pressable onPress={onPress} onLongPress={more?.run} accessibilityRole="button" accessibilityLabel={label} accessibilityActions={more === undefined ? undefined : [{ name: "longpress", label: more.label }]} onAccessibilityAction={more?.run}
      style={(state) => [capsule, { width: HEIGHT, borderWidth: 0, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", transform: [{ scale: state.pressed ? 0.94 : 1 }] }]}>
      <Icon name={icon} color="accentText" filled={icon === "drop"} />
    </Pressable>
  );
};

/** Only while the keyboard is there: a page that is one big field has no other place to tap. */
export const HideKeyboard = ({ style }: { style?: StyleProp<ViewStyle> }) => {
  const { t } = useI18n();
  const { c, shadow } = useTheme();
  const isTyping = useKeyboardState((state) => state.isVisible);
  if (!isTyping) return null;
  return (
    <Pressable onPress={() => Keyboard.dismiss()} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("hideKeyboard")}
      style={(state) => [{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, shadowColor: "#000", shadowOffset: { width: 0, height: shadow.y }, shadowRadius: shadow.blur / 2, shadowOpacity: shadow.opacity, transform: [{ scale: state.pressed ? 0.94 : 1 }] }, style]}>
      <Icon name="keyboard" />
    </Pressable>
  );
};

/** The tabs and "+", floating over the page. Screens over the tabs, such as a folder, show the same bar. */
export const Bars = ({ active, onTab }: { active: Tab | undefined; onTab: (tab: Tab) => void }) => {
  const { t } = useI18n();
  const { c } = useTheme();
  const capsule = useCapsule();
  const bottom = useBarOffset();
  const isTyping = useKeyboardState((state) => state.isVisible);
  if (isTyping) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
      <LinearGradient pointerEvents="none" colors={[`${c.bg}00`, c.bg, c.bg]} locations={[0, FADE / (FADE + HEIGHT + bottom), 1]} style={{ height: FADE + HEIGHT + bottom }} />
      <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, bottom, flexDirection: "row", gap: 8 }}>
        <View accessibilityRole="tablist" style={[capsule, { flex: 1, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 }]}>
          <Glass />
          {(Object.keys(TABS) as Tab[]).map((name) => {
            const { icon, label } = TABS[name];
            const isOn = name === active;
            return (
              <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: isOn }} accessibilityLabel={t(label)} style={{ minWidth: 58, height: HEIGHT, alignItems: "center", justifyContent: "center", gap: 2 }}
                onPress={() => { if (!isOn && getSettings().haptics) void Haptics.selectionAsync(); onTab(name); }}>
                <View style={{ width: 24, height: 24 }}>
                  <Animated.View style={fade(!isOn)}><Icon name={icon} color="tabInactive" /></Animated.View>
                  <Animated.View style={[StyleSheet.absoluteFill, fade(isOn)]}><Icon name={icon} color="tabActive" filled /></Animated.View>
                </View>
                <Txt maxFontSizeMultiplier={1.3} numberOfLines={1} weight={isOn ? "700" : "500"} color={isOn ? "tabActive" : "tabInactive"} style={{ fontSize: 11, lineHeight: 14 }}>{t(label)}</Txt>
              </Pressable>
            );
          })}
        </View>
        <RoundButton icon="plus" label={t("recordVoice")} onPress={() => { tap(); router.push("/capture/voice"); }} more={{ label: t("newNote"), run: () => { tap(); chooseKind(t); } }} />
      </View>
    </View>
  );
};

/** For pages over the tabs. */
export const PageBars = ({ active }: { active?: Tab }) => <Bars active={active} onTab={(tab) => router.dismissTo(tab === "index" ? "/" : `/${tab}`)} />;

export const TabBar = ({ state, navigation }: BottomTabBarProps) => {
  const active = state.routes[state.index]?.name;
  const onTab = (tab: Tab) => {
    const route = state.routes.find(({ name }) => name === tab);
    if (route === undefined) return;
    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (tab !== active && !event.defaultPrevented) navigation.navigate(tab);
  };
  return <Bars active={active !== undefined && isTab(active) ? active : undefined} onTab={onTab} />;
};

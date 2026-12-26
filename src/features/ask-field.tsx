import { useEffect } from "react";
import { View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { useDictation } from "@/features/use-dictation";
import { useI18n } from "@/i18n";
import { useProgress } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { IconButton } from "@/ui/kit";
import { LinesInput } from "@/ui/lines-input";
import { Slime } from "@/ui/slime";
import { textStyle } from "@/ui/text";

type AskFieldProps = { value: string; onChange: (text: string) => void; onSend: () => void; dictation: ReturnType<typeof useDictation>; placeholder: string; disabled?: boolean };
/** Words for Kapka, typed or said. What was said waits in the field until it is sent. */
export const AskField = ({ value, onChange, onSend, dictation, placeholder, disabled = false }: AskFieldProps) => {
  const { t } = useI18n();
  const theme = useTheme();
  const { c } = theme;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", minHeight: 58, padding: 6, paddingLeft: 14, borderRadius: 29, borderWidth: 1, borderColor: dictation.state === "on" ? c.record : c.border, backgroundColor: c.elevated, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
      <LinesInput value={value} onChangeText={onChange} editable={!disabled} maxLength={1000} maxFontSizeMultiplier={1.6} placeholder={placeholder} placeholderTextColor={c.textMuted} selectionColor={c.accent} keyboardAppearance={theme.dark ? "dark" : "light"} accessibilityLabel={value === "" ? undefined : placeholder} submitBehavior="blurAndSubmit" returnKeyType="send" onSubmitEditing={onSend}
        style={[textStyle(theme, "body"), { flex: 1, minHeight: 44, maxHeight: 130, color: c.text, lineHeight: undefined, paddingVertical: 12 }]} />
      <IconButton icon={dictation.state === "on" ? "stop" : "mic"} color={dictation.state === "on" ? "record" : "text"} label={t(dictation.state === "on" ? "dictateStop" : "dictate")} disabled={disabled || dictation.state === "reading"} onPress={dictation.toggle} />
      <IconButton solid icon="go" label={t("send")} disabled={disabled || value.trim() === "" || dictation.state !== "off"} onPress={onSend} />
    </View>
  );
};

/** While Kapka thinks it squashes slowly to 0.94 and back. */
export const BusySlime = () => {
  const { level } = useProgress();
  const still = useReducedMotion();
  const squash = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    squash.set(withRepeat(withTiming(0.94, { duration: 800, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => { cancelAnimation(squash); squash.set(1); };
  }, [still, squash]);
  const look = useAnimatedStyle(() => ({ transformOrigin: ["50%", "85.8%", 0], transform: [{ scaleY: squash.get() }, { scaleX: 2 - squash.get() }] }));
  return <Animated.View style={look}><Slime level={level} mood="happy" size={104} alive={false} containerStyle={{ marginVertical: -22, marginRight: -6 }} /></Animated.View>;
};

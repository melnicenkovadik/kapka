import { useRef, type ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useTheme } from "@/theme/theme";
import { Icon, Txt, type IconName } from "./text";

export type SwipeAction = { icon: IconName; label: string; color: "accent" | "danger" | "success"; run: () => void };
const WIDTH = 88;
/** WHY: the library closes a row with a spring so damped that it creeps for over a second, and the button stays in sight. This one stops without a bounce in a quarter of a second. */
const SPRING = { mass: 1, stiffness: 500, damping: 45 };

/** The buttons are glued to the edge of the row, so they come and go exactly with the finger. */
const Side = ({ actions, at, sign, onDone }: { actions: SwipeAction[]; at: SharedValue<number>; sign: 1 | -1; onDone: () => void }) => {
  const { c } = useTheme();
  const width = WIDTH * actions.length;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() - sign * width }] }));
  const edge = actions[0];
  return (
    <Animated.View style={[{ flexDirection: "row", width }, style]}>
      {/* A full swipe pulls the row further than the button is wide. */}
      {sign === 1 && edge !== undefined ? <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: -1000, width: 1001, backgroundColor: c[edge.color] }} /> : null}
      {actions.map(({ icon, label, color, run }) => (
        <Pressable key={label} onPress={() => { onDone(); run(); }} accessibilityRole="button" accessibilityLabel={label} style={{ width: WIDTH, backgroundColor: c[color], alignItems: "center", justifyContent: "center", gap: 2 }}>
          <Icon name={icon} color="accentText" />
          <Txt v="caption" color="accentText" weight="600">{label}</Txt>
        </Pressable>
      ))}
    </Animated.View>
  );
};

/** `full`: a swipe to the right across half of the screen runs the first action at once. */
export const SwipeRow = ({ left, right, full = false, children }: { left: SwipeAction[]; right: SwipeAction[]; full?: boolean; children: ReactNode }) => {
  const { width } = useWindowDimensions();
  const swipe = useRef<SwipeableMethods>(null);
  const pulled = useRef<SharedValue<number> | null>(null);
  const close = () => swipe.current?.close();
  const actions = [...left, ...right];
  const onOpen = () => {
    if (!full || (pulled.current?.get() ?? 0) < width / 2) return;
    close();
    left[0]?.run();
  };
  return (
    <View accessibilityActions={actions.map(({ label }) => ({ name: label, label }))} onAccessibilityAction={({ nativeEvent }) => actions.find(({ label }) => label === nativeEvent.actionName)?.run()}>
      <ReanimatedSwipeable
        ref={swipe} friction={1} leftThreshold={WIDTH / 2} rightThreshold={WIDTH / 2} overshootLeft={full} overshootRight={false} animationOptions={SPRING}
        onSwipeableWillOpen={onOpen}
        renderLeftActions={left.length === 0 ? undefined : (_, at) => { pulled.current = at; return <Side actions={left} at={at} sign={1} onDone={close} />; }}
        renderRightActions={(_, at) => <Side actions={right} at={at} sign={-1} onDone={close} />}
      >
        {children}
      </ReanimatedSwipeable>
    </View>
  );
};

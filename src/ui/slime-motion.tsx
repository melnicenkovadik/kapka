import { kapkaNative } from "@modules/kapka-native";
import { NavigationContext } from "expo-router/react-navigation";
import { use, useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { makeMutable, SensorType, useAnimatedReaction, useAnimatedSensor, useFrameCallback, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { swingOn, type Swing } from "@/lib/spring";

const G = 9.81;
/** Below this a hand trembles or a table is not quite level. */
const DEAD = 0.03;

/** For the simulator, which has no sensors: Developer → "Tilt Kapka" moves it for a while. */
const pretended = makeMutable(0);
export const pretendTilt = (): void => {
  const swing = (to: number) => withTiming(to, { duration: 900 });
  pretended.set(withDelay(3000, withSequence(swing(0.6), withDelay(700, swing(-0.6)), withDelay(700, swing(0.6)), withDelay(700, swing(0)))));
};

const REST: Swing = { at: 0, speed: 0 };
/** Beyond this the face shows it, and the peaks can be felt in the hand. */
const STRONG = 0.45;
const TAP_EVERY = 160;
type FeelProps = {
  /** -1 (left) to 1 (right), follows gravity. */
  lean: SharedValue<number>;
  /** The body on its spring: sideways and up and down. */
  side: SharedValue<Swing>; squash: SharedValue<Swing>;
  onShaken: (isShaken: boolean) => void; onPeak: () => void;
};
/**
 * Reads the phone's movement while it is on screen. Everything runs on the UI thread.
 * A component, not a hook: the sensors stop only when it is taken away.
 */
export const Feel = ({ lean, side, squash, onShaken, onPeak }: FeelProps) => {
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: 16 });
  // On iOS this one counts gravity in, so the difference of the two is what the hand does.
  const { sensor: all } = useAnimatedSensor(SensorType.ACCELEROMETER, { interval: 16 });
  const isShaken = useSharedValue(false);
  const lastTap = useSharedValue(0);
  useFrameCallback(({ timeSincePreviousFrame, timestamp }) => {
    const seconds = (timeSincePreviousFrame ?? 16) / 1000;
    const [gravity, now, before, upright] = [sensor.get(), all.get(), side.get(), squash.get()];
    const next = swingOn(before, now.x - gravity.x, seconds);
    const tall = swingOn(upright, now.y - gravity.y, seconds);
    if (next.at !== before.at) side.set(next);
    if (tall.at !== upright.at) squash.set(tall);
    const far = Math.max(Math.abs(next.at), Math.abs(tall.at));
    if (far > STRONG && !isShaken.get()) {
      isShaken.set(true);
      scheduleOnRN(onShaken, true);
    } else if (far < 0.08 && Math.abs(next.speed) + Math.abs(tall.speed) < 1 && isShaken.get()) {
      isShaken.set(false);
      scheduleOnRN(onShaken, false);
    }
    const isTurn = (before.speed > 0) !== (next.speed > 0) && Math.abs(next.at) > STRONG;
    if (isTurn && timestamp - lastTap.get() > TAP_EVERY) {
      lastTap.set(timestamp);
      scheduleOnRN(onPeak);
    }
  });
  useAnimatedReaction(() => sensor.get().x / G + pretended.get(), (side) => {
    const to = Math.abs(side) < DEAD ? 0 : Math.max(-1, Math.min(1, side));
    const next = lean.get() + (to - lean.get()) * 0.15;
    // Without this it would creep for ever and never let the screen rest.
    if (Math.abs(next - lean.get()) > 0.0008) lean.set(next);
  });
  useEffect(() => () => { lean.set(withSpring(0)); side.set(REST); squash.set(REST); }, [lean, side, squash]);
  return null;
};

/** True while the screen with the slime is the one in front and the app is open. Outside navigation only the app counts. */
export const useInFront = (): boolean => {
  const navigation = use(NavigationContext);
  return useSyncExternalStore((look) => {
    const app = AppState.addEventListener("change", look);
    const stops = navigation === undefined ? [] : [navigation.addListener("focus", look), navigation.addListener("blur", look)];
    return () => { app.remove(); stops.forEach((stop) => stop()); };
  }, () => AppState.currentState === "active" && (navigation?.isFocused() ?? true));
};

export const useShake = (isOn: boolean, run: () => void): void => {
  useEffect(() => {
    if (!isOn || kapkaNative === null) return;
    const listener = kapkaNative.addListener("onShake", run);
    return () => listener.remove();
  }, [isOn, run]);
};

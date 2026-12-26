import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, type ReactElement } from "react";
import { Appearance } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { getReminder } from "@/db/reminders";
import { useSettings } from "@/db/settings";
import { LevelUp } from "@/features/level-up";
import { LockScreen, useLock } from "@/features/lock";
import { Onboarding } from "@/features/onboarding";
import { useStartup } from "@/features/startup";
import { ThemeProvider, useTheme } from "@/theme/theme";
import { ToastHost } from "@/ui/toast";

void SplashScreen.preventAutoHideAsync();

export { CrashScreen as ErrorBoundary } from "@/features/crash";

/** A link such as kapka://note/1 opens on top of the tabs, so "back" has somewhere to go. */
export const unstable_settings = { initialRouteName: "(tabs)" };

/** iOS shows a page pushed over an open sheet as a card below the clock, so every page measures its own insets. */
const OwnInsets = ({ options, children }: { options: { presentation?: string }; children: ReactElement }) => (options.presentation === undefined ? <SafeAreaProvider>{children}</SafeAreaProvider> : children);

/** An event is a few lines and needs half a screen; a reminder has a form. */
const isEvent = (params: object | undefined): boolean => params !== undefined && "id" in params && typeof params.id === "string" && getReminder(params.id)?.kind === "event";

const App = () => {
  const { c, dark } = useTheme();
  const { onboarded } = useSettings();
  const { isLocked, isCovered, unlock } = useLock();
  useStartup(!isLocked);
  useEffect(() => { void SplashScreen.hideAsync(); }, []);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(c.bg); }, [c.bg]);
  const sheet = { presentation: "modal" as const, contentStyle: { backgroundColor: c.elevated } };
  const half = { presentation: "formSheet" as const, sheetGrabberVisible: true, sheetCornerRadius: 32, contentStyle: { backgroundColor: c.elevated } };
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      {!onboarded ? <Onboarding /> : <Stack screenLayout={OwnInsets} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="quick-add" options={{ ...half, sheetAllowedDetents: [0.45, 0.9] }} />
        <Stack.Screen name="reminder/[id]" options={({ route }) => (isEvent(route.params) ? { ...half, sheetAllowedDetents: [0.62, 1] } : sheet)} />
        <Stack.Screen name="folder/edit" options={sheet} />
        <Stack.Screen name="folder/suggest" options={{ presentation: "fullScreenModal" }} />
        <Stack.Screen name="folder/arrange" options={sheet} />
        <Stack.Screen name="search" options={{ animation: "fade" }} />
        <Stack.Screen name="settings" />
        <Stack.Screen name="capture/voice" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        <Stack.Screen name="capture/text" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        <Stack.Screen name="sorted/[id]" options={{ animation: "fade" }} />
        <Stack.Screen name="tidy" options={{ presentation: "fullScreenModal" }} />
        <Stack.Screen name="ask-all" options={{ presentation: "fullScreenModal" }} />
        <Stack.Screen name="ask/[id]" options={{ ...half, sheetAllowedDetents: [0.86, 1] }} />
        <Stack.Screen name="lockpro" options={{ ...half, sheetAllowedDetents: "fitToContents" }} />
        <Stack.Screen name="paywall" options={{ presentation: "fullScreenModal" }} />
      </Stack>}
      <LevelUp />
      <ToastHost />
      {isLocked ? <LockScreen onUnlock={unlock} /> : isCovered ? <LockScreen /> : null}
    </>
  );
};

export default function RootLayout() {
  const { appearance } = useSettings();
  // Native parts (keyboard, alerts, date pickers, sheets) follow the choice made in the app.
  useEffect(() => { Appearance.setColorScheme(appearance === "system" ? "unspecified" : appearance); }, [appearance]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ThemeProvider><App /></ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

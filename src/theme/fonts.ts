import type { FontSource } from "expo-font";
import type { StyleId } from "@/db/settings";

// WHY: the packages' index files pull in every weight; single files keep the app small.
export const FONTS: Record<StyleId, Record<string, FontSource>> = {
  a: {
    "a-display": require("@expo-google-fonts/geologica/600SemiBold/Geologica_600SemiBold.ttf"),
    "a-body-400": require("@expo-google-fonts/golos-text/400Regular/GolosText_400Regular.ttf"),
    "a-body-500": require("@expo-google-fonts/golos-text/500Medium/GolosText_500Medium.ttf"),
    "a-body-600": require("@expo-google-fonts/golos-text/600SemiBold/GolosText_600SemiBold.ttf"),
    "a-body-700": require("@expo-google-fonts/golos-text/700Bold/GolosText_700Bold.ttf"),
    "a-mono": require("@expo-google-fonts/jetbrains-mono/600SemiBold/JetBrainsMono_600SemiBold.ttf"),
  },
  b: {
    "b-display": require("@expo-google-fonts/unbounded/700Bold/Unbounded_700Bold.ttf"),
    "b-body-400": require("@expo-google-fonts/onest/400Regular/Onest_400Regular.ttf"),
    "b-body-500": require("@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf"),
    "b-body-600": require("@expo-google-fonts/onest/600SemiBold/Onest_600SemiBold.ttf"),
    "b-body-700": require("@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf"),
    "b-mono": require("@expo-google-fonts/martian-mono/600SemiBold/MartianMono_600SemiBold.ttf"),
  },
  c: {
    "c-display": require("@expo-google-fonts/fira-sans-condensed/700Bold/FiraSansCondensed_700Bold.ttf"),
    "c-body-400": require("@expo-google-fonts/fira-sans/400Regular/FiraSans_400Regular.ttf"),
    "c-body-500": require("@expo-google-fonts/fira-sans/500Medium/FiraSans_500Medium.ttf"),
    "c-body-600": require("@expo-google-fonts/fira-sans/600SemiBold/FiraSans_600SemiBold.ttf"),
    "c-body-700": require("@expo-google-fonts/fira-sans/700Bold/FiraSans_700Bold.ttf"),
    "c-mono": require("@expo-google-fonts/ibm-plex-mono/600SemiBold/IBMPlexMono_600SemiBold.ttf"),
  },
};

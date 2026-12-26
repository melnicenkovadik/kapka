import { Platform } from "react-native";

export const RC_KEY = Platform.select({ ios: process.env.EXPO_PUBLIC_RC_IOS_KEY, android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY }) ?? "";
/** Without a key purchases go to the test store. */
export const HAS_STORE = RC_KEY !== "";

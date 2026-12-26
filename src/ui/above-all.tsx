import type { ReactNode } from "react";
import { Platform } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

/** WHY: iOS draws modal screens above the root view, so a plain view there would stay hidden under them. */
export const AboveAll = ({ children }: { children: ReactNode }) =>
  Platform.OS === "ios" ? <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{children}</FullWindowOverlay> : children;

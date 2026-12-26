import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from "expo-alternate-app-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, View } from "react-native";
import icons from "@/assets/app-icons.json";
import { iconName } from "@/features/icon-name";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Banner } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { showProblem } from "@/ui/toast";

const PICTURES: Record<string, number> = {
  ink: require("@assets/icons/ink.png"), moss: require("@assets/icons/moss.png"), compote: require("@assets/icons/compote.png"), paper: require("@assets/icons/paper.png"),
  night: require("@assets/icons/night.png"), listener: require("@assets/icons/listener.png"), tide: require("@assets/icons/tide.png"),
};
/** The icon the app comes with, see app.config.ts. */
const DEFAULT = "ink";
type NativeName = Parameters<typeof setAlternateAppIcon>[0];
/** WHY: the build plugin writes icons with a capital letter ("ink" becomes "Ink") and iOS compares names exactly. */
const nativeName = (id: string) => (id === DEFAULT ? null : id.charAt(0).toUpperCase() + id.slice(1)) as NativeName;

export default function AppIcon() {
  const { t, lang } = useI18n();
  const { c } = useTheme();
  const [current, setCurrent] = useState(() => (getAppIconName() ?? DEFAULT).toLowerCase());
  // iOS refuses a second change while its own message about the first one is open.
  const [isBusy, setBusy] = useState(false);
  const choose = (id: string) => {
    if (id === current) return;
    tap();
    setBusy(true);
    // The first icon is the app's own one: iOS calls it "no alternate icon".
    setAlternateAppIcon(nativeName(id)).then(() => setCurrent(id), showProblem).finally(() => setBusy(false));
  };
  return (
    <SettingsPage title={t("appIcon")}>
      {supportsAlternateIcons ? null : <Banner icon="alert" title={t("iconsUnavailable")} />}
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, rowGap: 16 }}>
        {icons.map(({ id }) => {
          const name = iconName(id, lang);
          const isOn = current === id;
          return (
            <Pressable key={id} disabled={!supportsAlternateIcons || isBusy} onPress={() => choose(id)} accessibilityRole="radio" accessibilityState={{ checked: isOn }} accessibilityLabel={name} style={{ width: "33.33%", alignItems: "center", gap: 6 }}>
              <View style={{ padding: 4, borderRadius: 26, borderWidth: 3, borderColor: isOn ? c.accent : "transparent" }}><Image source={PICTURES[id]} style={{ width: 84, height: 84, borderRadius: 19 }} /></View>
              <Txt v="label" weight={isOn ? "600" : "500"}>{name}</Txt>
            </Pressable>
          );
        })}
      </View>
    </SettingsPage>
  );
}

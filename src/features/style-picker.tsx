import { Pressable, Text, View } from "react-native";
import { updateSettings, type StyleId } from "@/db/settings";
import { useI18n } from "@/i18n";
import { paletteOf, styleName, useTheme } from "@/theme/theme";
import { SlimeArt } from "@/ui/slime";

const STYLES: StyleId[] = ["a", "b", "c"];

export const StylePicker = () => {
  const { lang } = useI18n();
  const { c, r, dark, style } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
      {STYLES.map((id) => {
        const palette = paletteOf(id, dark);
        const isOn = id === style;
        const name = styleName(id, lang);
        return (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: isOn }} accessibilityLabel={name} onPress={() => updateSettings({ style: id })} style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 96, borderRadius: r.md, borderWidth: isOn ? 2.5 : 1, borderColor: isOn ? c.accent : c.border, backgroundColor: palette.bg, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              <SlimeArt level={11} size={92} style={id} palette={palette} />
            </View>
            <Text style={{ textAlign: "center", color: c.text, fontFamily: `${style}-body-${isOn ? "700" : "500"}`, fontSize: 14 }} maxFontSizeMultiplier={1.4}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

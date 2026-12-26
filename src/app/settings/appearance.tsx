import { updateSettings, useSettings } from "@/db/settings";
import { Options, SettingsPage } from "@/features/settings-page";
import { StylePicker } from "@/features/style-picker";
import { useI18n } from "@/i18n";
import { tap } from "@/services/plans";
import { List, Row, Section } from "@/ui/kit";

export default function Appearance() {
  const { t } = useI18n();
  const { appearance, haptics, slimeFeels } = useSettings();
  return (
    <SettingsPage title={t("appearance")}>
      <Section first title={t("theme")} />
      <Options value={appearance} onChange={(value) => updateSettings({ appearance: value })} options={(["system", "light", "dark"] as const).map((value) => ({ value, title: t(`appearance_${value}`) }))} />
      <Section title={t("style")} />
      <StylePicker />
      <Section title={t("touch")} />
      <List plain>
        <Row title={t("haptics")} isOn={haptics} onPress={() => { updateSettings({ haptics: !haptics }); tap(); }} />
        <Row title={t("slimeFeels")} isOn={slimeFeels} onPress={() => updateSettings({ slimeFeels: !slimeFeels })} />
      </List>
    </SettingsPage>
  );
}

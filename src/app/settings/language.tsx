import { updateSettings, useSettings } from "@/db/settings";
import { Options, SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { LANGUAGES } from "@/i18n/langs";

export default function Language() {
  const { t } = useI18n();
  const { language } = useSettings();
  return (
    <SettingsPage title={t("language")}>
      <Options value={language} onChange={(value) => updateSettings({ language: value })} options={[{ value: "system", title: t("likePhone") }, ...LANGUAGES]} />
    </SettingsPage>
  );
}

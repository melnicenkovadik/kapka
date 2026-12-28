import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { SettingsPage } from "@/features/settings-page";
import { legalUrl, SOURCE_URL } from "@/features/legal";
import { useI18n } from "@/i18n";
import { HAS_BRIDGE } from "@/services/bridge";
import { hasPhoneModels } from "@/services/phone-fit";
import { showProblem } from "@/ui/toast";
import { Button, List, Note, Row } from "@/ui/kit";
import { Icon } from "@/ui/text";

const QUESTIONS = ["voice", "lost", "sorting", "dates", "private", "subscription", "slime", "widgets", "calendar", "actions", "move", "pro"] as const;
const SHOWN = QUESTIONS.filter((id) => id !== "pro" || hasPhoneModels);

export default function Help() {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState<(typeof QUESTIONS)[number] | null>(null);
  return (
    <SettingsPage title={t("help")}>
      <List plain>{SHOWN.map((id) => (
        <Row key={id} wrap title={t(`faq_${id}`)} sub={open === id ? t(id === "private" && HAS_BRIDGE ? "faq_private_bridge" : `faq_${id}_text`) : undefined} trail={<Icon name={open === id ? "up" : "down"} size={18} color="textFaint" />} onPress={() => setOpen(open === id ? null : id)} />
      ))}</List>
      <Button slim kind="ghost" title={t("contact")} onPress={() => { openBrowserAsync(legalUrl("support", lang)).catch(showProblem); }} style={{ margin: 16, marginBottom: 0 }} />
      <Button slim kind="ghost" title={t("sourceCode")} onPress={() => { openBrowserAsync(SOURCE_URL).catch(showProblem); }} style={{ margin: 16, marginTop: 8 }} />
      <Note>{t("iconLicence")}</Note>
    </SettingsPage>
  );
}

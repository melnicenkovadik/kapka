import { ScrollView, View } from "react-native";
import { openBrowserAsync } from "expo-web-browser";
import { useI18n } from "@/i18n";
import { agreeKey } from "@/services/ask-all";
import { patchKey, VENDOR_NAMES, type KeyVendor } from "@/services/keys";
import { Button, List, Row } from "@/ui/kit";
import { Txt } from "@/ui/text";
import { Panel } from "./choose-folder";
import { legalUrl } from "./legal";

/** Shown before anything leaves the phone. Closing it any other way than "Allow" means no. */
export const Consent = ({ to, isOpen, onClose, onAgree }: { to: KeyVendor; isOpen: boolean; onClose: () => void; onAgree: () => void }) => {
  const { t, lang } = useI18n();
  const agree = () => {
    patchKey(to, { consentAt: Date.now() });
    agreeKey(to);
    onAgree();
    onClose();
  };
  const name = VENDOR_NAMES[to];
  return (
    <Panel isOpen={isOpen} title={t("consentTitle", { name })} onClose={onClose}>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
        <Txt style={{ paddingHorizontal: 16 }}>{t("consentText", { name })}</Txt>
        <List>
          <Row icon="key" wrap title={t("consentWho", { provider: name })} sub={t("consentWhoKey")} />
          <Row icon="text" wrap title={t("consentWhat")} sub={t("consentWhatKey")} />
          <Row icon="list" wrap title={t("consentWhy")} sub={t("consentWhyKey")} />
          <Row icon="undo" wrap title={t("consentRevoke")} sub={t("consentRevokeText")} />
          <Row icon="lock" title={t("privacyPolicy")} chevron onPress={() => void openBrowserAsync(legalUrl("privacy", lang))} />
        </List>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
        <Button kind="ghost" title={t("notNow")} onPress={onClose} style={{ flex: 1 }} />
        <Button title={t("allow")} onPress={agree} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
};

import { View } from "react-native";
import { useLive } from "@/db/client";
import { turnOffAi } from "@/db/settings";
import { useI18n } from "@/i18n";
import { inGb } from "@/lib/phone-models";
import { brokenEngine } from "@/services/ai";
import { forgetEngine } from "@/services/engine-fuse";
import { activateModel, downloadAgain, lighterThan, switchTo, usePhoneModels } from "@/services/phone-models";
import { useTheme } from "@/theme/theme";
import { Mini } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";

/** The model did not work three times in a row. It is not started any more until one of these is chosen. Null when all is well or its replacement is on the way. */
export const EngineCard = () => {
  const { t, tag } = useI18n();
  const { c, r } = useTheme();
  const { items } = usePhoneModels();
  const model = useLive(brokenEngine);
  if (model === null || items.some(({ state }) => "have" in state)) return null;
  const lighter = lighterThan(model);
  const big = { minHeight: 44 };
  return (
    <View style={{ gap: 10, marginHorizontal: 16, marginTop: 8, marginBottom: 10, padding: 14, borderRadius: r.lg, backgroundColor: c.accentSoft }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Icon name="alert" />
        <View style={{ flex: 1, gap: 3 }}>
          <Txt weight="600" style={{ lineHeight: 21 }}>{t("engineOff")}</Txt>
          <Txt v="label">{t("engineOffText")}</Txt>
        </View>
      </View>
      <Mini solid title={t("tryAgain")} onPress={() => activateModel(model)} style={big} />
      {lighter === null ? null : <Mini back="surface" title={t("engineLighter", { n: inGb(lighter.bytes, tag) })} onPress={() => switchTo(lighter, model)} style={big} />}
      <Mini back="surface" title={t("engineAgain", { n: inGb(model.bytes, tag) })} onPress={() => downloadAgain(model)} style={big} />
      <Mini title={t("engineRules")} onPress={() => { turnOffAi(); forgetEngine(model.id); }} style={big} back="transparent" />
    </View>
  );
};

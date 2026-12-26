import { useState } from "react";
import { View } from "react-native";
import type { Note } from "@/db/notes";
import { useI18n } from "@/i18n";
import { engineIcon, sortedBy } from "@/services/ai";
import { agreeToBridge, BRIDGE_ENGINE, mayAgree, useAgreed } from "@/services/bridge";
import { usePhoneModels } from "@/services/phone-models";
import { useIsWaiting } from "@/services/pipeline";
import { tap } from "@/services/plans";
import { Button, Mini, Row } from "@/ui/kit";
import { Icon, Txt, type IconName } from "@/ui/text";
import { Panel } from "./choose-folder";

/** Who sorted the note, or that AI is still to come. `before`: the time, which it stands next to in the note. Right after saving, a note without AI has nothing to say here. */
export const SortedBy = ({ note: { id, engine, sortState }, before, isAtOnce = false }: { note: Note; before?: string; isAtOnce?: boolean }) => {
  const { t } = useI18n();
  const isComing = usePhoneModels().items.some(({ state }) => "have" in state);
  const isWaiting = useIsWaiting(id) && isComing && sortState === "sorted";
  const isSilent = engine === null || (isAtOnce && engine === "heuristic");
  const who = isWaiting ? t("aiWillSort") : isSilent ? null : engine === BRIDGE_ENGINE && isComing ? t("byBridge") : sortedBy(engine, t);
  const text = [before ?? null, who].filter((part) => part !== null).join(". ");
  if (text === "") return null;
  const icon: IconName = isWaiting ? "clock" : engineIcon(engine ?? "");
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 4, ...(isAtOnce ? { paddingHorizontal: 16, paddingBottom: 10 } : {}) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
        {isAtOnce ? <Icon name={icon} size={16} /> : null}
        <Txt v={isAtOnce ? "label" : "caption"} color={isAtOnce ? "text" : "textMuted"} style={{ flexShrink: 1 }}>{text}</Txt>
      </View>
      {isWaiting ? <SortNow /> : null}
    </View>
  );
};

/** "Now" beside "AI will sort it once it is downloaded": the same yes as in the first run. Nothing when it cannot be said any more. */
const SortNow = () => {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const isAgreed = useAgreed();
  if (isAgreed || !mayAgree()) return null;
  return (
    <>
      <Mini title={t("now")} onPress={() => setOpen(true)} />
      <Panel isOpen={isOpen} title={t("bridgeSwitch")} onClose={() => setOpen(false)}>
        <Row icon="globe" wrap title={t("engine_bridge")} sub={t("bridgeGoes")} />
        <View style={{ paddingHorizontal: 16 }}><Button title={t("agree")} onPress={() => { tap(); setOpen(false); agreeToBridge(); }} /></View>
      </Panel>
    </>
  );
};

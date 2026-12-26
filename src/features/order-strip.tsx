import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLive } from "@/db/client";
import type { Note } from "@/db/notes";
import { isSameTag } from "@/lib/tags";
import { useI18n } from "@/i18n";
import { makeMissing, orderOf, redoOrders, undoOrders } from "@/services/orders";
import { leaveOrder } from "@/services/pipeline";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Mini } from "@/ui/kit";
import { Icon, Txt, type IconName } from "@/ui/text";

const Strip = ({ icon, text, action, onAction }: { icon: IconName; text: string; action: string; onAction: () => void }) => {
  const { c, r } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 6, paddingVertical: 8, paddingLeft: 14, paddingRight: 8, minHeight: 52, borderRadius: r.md, backgroundColor: c.accentSoft }}>
      <Icon name={icon} size={20} />
      <Txt v="label" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}>{text}</Txt>
      <Mini title={action} onPress={() => { tap(); onAction(); }} />
    </View>
  );
};

/** "Folder and tag, as you asked": says that the sentence which is gone from the text was carried out and not lost. */
export const OrderStrip = ({ note, inset = 16 }: { note: Note; inset?: number }) => {
  const { t } = useI18n();
  const { id } = note;
  const order = useLive(useCallback(() => orderOf(id), [id]));
  // Seen once, on whichever screen comes first.
  const [wasSeen] = useState(() => orderOf(id)?.isSeen === true);
  useEffect(() => () => leaveOrder(id), [id]);
  if (order === null || wasSeen) return null;
  const hasFolder = order.folderId !== null && (!order.isOn || note.folderId === order.folderId);
  const hasTags = order.tags.length > 0 && (!order.isOn || order.tags.some((tag) => note.tags.some((own) => isSameTag(own, tag))));
  const n = order.tags.length;
  const text = order.isOn ? (hasFolder && hasTags ? t("askedBoth", { n }) : t(hasFolder ? "askedFolder" : "askedTag", { n })) : hasFolder && hasTags ? t("noneBoth", { n }) : t(hasFolder ? "noFolder" : "noTag", { n });
  return (
    <View style={{ paddingHorizontal: inset, paddingTop: inset === 0 ? 0 : 10, gap: 8 }}>
      {hasFolder || hasTags ? <Strip icon={order.isOn ? "check" : "undo"} text={text} action={t(order.isOn ? "undo" : "doIt")} onAction={() => (order.isOn ? undoOrders : redoOrders)(id)} /> : null}
      {order.missing === null ? null : <Strip icon="folder" text={t("noSuchFolder", { name: order.missing })} action={t("createIt")} onAction={() => makeMissing(id)} />}
    </View>
  );
};

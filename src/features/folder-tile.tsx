import { useCallback } from "react";
import { Pressable, View } from "react-native";
import { useLive } from "@/db/client";
import { latestTitles } from "@/db/notes";
import { useI18n } from "@/i18n";
import { labelColor, tinted, useTheme } from "@/theme/theme";
import { Icon, Txt, type IconName } from "@/ui/text";

type Props = { /** Null: notes without a folder. */ folder: { id: string; name: string; icon: string; color: string } | null; count: number; /** One column with big letters: then nothing is cut to a height. */ isFree: boolean; onPress: () => void; onEdit?: () => void };
const TAB = 11;
const LINE = 1.5;
/** A folder of cardboard: a tab and a body of one colour. */
export const FolderTile = ({ folder, count, isFree, onPress, onEdit }: Props) => {
  const { t } = useI18n();
  const theme = useTheme();
  const { c, r, dark } = theme;
  const id = folder?.id ?? null;
  const titles = useLive(useCallback(() => latestTitles(id), [id]));
  const name = folder?.name ?? t("noFolder");
  const ink = labelColor(folder?.color ?? "textMuted", theme);
  const fill = folder === null ? c.bg : tinted(ink, c.bg, dark ? 0.24 : 0.15);
  const edge = folder === null ? { borderWidth: LINE, borderColor: c.border } : null;
  return (
    <Pressable onPress={onPress} onLongPress={onEdit} accessibilityRole="button" accessibilityLabel={`${name}, ${t("notesCount", { n: count })}`}
      accessibilityActions={onEdit === undefined ? undefined : [{ name: "edit", label: t("editFolder") }]} onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === "edit") onEdit?.(); }}
      style={(state) => ({ width: isFree ? "100%" : "48%", flexGrow: 1, maxWidth: isFree ? "100%" : "50%", transform: [{ scale: state.pressed ? 0.97 : 1 }] })}>
      <View style={[{ width: "44%", height: TAB + LINE, marginBottom: -LINE, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: fill, zIndex: 1 }, edge, { borderBottomWidth: 0 }]} />
      <View style={[{ backgroundColor: fill, borderRadius: r.lg, borderTopLeftRadius: 0, paddingTop: 12, paddingBottom: 13, paddingHorizontal: 14, gap: 4 }, isFree ? null : { height: 131 }, edge]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <Icon name={(folder?.icon ?? "inbox") as IconName} paint={ink} /><Txt v="label" tabular>{count}</Txt>
        </View>
        <Txt weight="600" numberOfLines={isFree ? undefined : 1} style={{ fontSize: 17, lineHeight: 22 }}>{name}</Txt>
        <View>{titles.map((title, at) => <Txt key={at} color="textMuted" numberOfLines={1} style={{ fontSize: 14, lineHeight: 19 }}>{title}</Txt>)}</View>
      </View>
    </Pressable>
  );
};

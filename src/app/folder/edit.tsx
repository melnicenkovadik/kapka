import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { createFolder, deleteFolder, getFolder, listFolders, updateFolder } from "@/db/folders";
import { useI18n } from "@/i18n";
import { FOLDER_ICONS } from "@/lib/suggest";
import { cheer } from "@/services/plans";
import { labelColor, useTheme } from "@/theme/theme";
import { Button, Field, IconButton, Screen, Tint, TopBar } from "@/ui/kit";
import { Txt } from "@/ui/text";

const FOLDER_COLORS = ["accent", "accent2", "success", "warning", "textMuted", "text"] as const;

export default function EditFolder() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useI18n();
  const theme = useTheme();
  const { c, r } = theme;
  const [folder] = useState(() => (id === undefined ? null : getFolder(id)));
  const [name, setName] = useState(folder?.name ?? "");
  const [icon, setIcon] = useState<string>(folder?.icon ?? "folder");
  const [color, setColor] = useState(folder?.color ?? "accent");
  const isTaken = listFolders().some((other) => other.id !== folder?.id && other.name.toLowerCase() === name.trim().toLowerCase());
  const save = () => {
    if (folder === null) createFolder({ name: name.trim(), icon, color });
    else updateFolder(folder.id, { name: name.trim(), icon, color });
    cheer();
    router.back();
  };
  const remove = () => {
    if (folder === null) return;
    Alert.alert(t("deleteFolderTitle", { name: folder.name }), t("deleteFolderText"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("delete"), style: "destructive", onPress: () => { deleteFolder(folder.id); router.dismissTo("/folders"); } },
    ]);
  };
  return (
    <Screen sheet>
      <TopBar close title={t(folder === null ? "newFolder" : "editFolder")} right={folder === null ? undefined : <IconButton icon="trash" color="danger" label={t("delete")} onPress={remove} />} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 16 }}>
        <Field value={name} onChangeText={setName} placeholder={t("folderName")} autoFocus={folder === null} maxLength={40} returnKeyType="done" error={isTaken ? t("folderTaken") : undefined} />
        <Txt v="label" color="textMuted">{t("icon")}</Txt>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {FOLDER_ICONS.map((value) => (
            <Pressable key={value} onPress={() => setIcon(value)} accessibilityRole="radio" accessibilityLabel={t(`icon_${value}`)} accessibilityState={{ checked: icon === value }}
              style={{ width: 48, height: 48, borderRadius: r.md, alignItems: "center", justifyContent: "center", backgroundColor: icon === value ? c.accentSoft : c.surface, borderWidth: 1.5, borderColor: icon === value ? c.text : "transparent" }}>
              <Tint icon={value} color={color} size={23} />
            </Pressable>
          ))}
        </View>
        <Txt v="label" color="textMuted">{t("color")}</Txt>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {FOLDER_COLORS.map((value) => (
            <Pressable key={value} hitSlop={4} onPress={() => setColor(value)} accessibilityRole="radio" accessibilityLabel={t(`color_${value}`)} accessibilityState={{ checked: color === value }}
              style={{ width: 40, height: 40, borderRadius: 20, borderWidth: color === value ? 3 : 0, borderColor: c.text, padding: 3 }}>
              <View style={{ flex: 1, borderRadius: 20, backgroundColor: labelColor(value, theme) }} />
            </Pressable>
          ))}
        </View>
        <Button title={t("save")} disabled={name.trim() === "" || isTaken} onPress={save} style={{ marginTop: 8 }} />
        {folder === null ? null : <Button kind="ghost" title={t("arrangeFolders")} onPress={() => router.replace("/folder/arrange")} />}
      </ScrollView>
    </Screen>
  );
}

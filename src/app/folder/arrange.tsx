import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import { useLive } from "@/db/client";
import { listFolders, moveFolder } from "@/db/folders";
import { useI18n } from "@/i18n";
import { tap } from "@/services/plans";
import { Button, IconButton, List, Row, Screen, Tint, TopBar } from "@/ui/kit";
import type { IconName } from "@/ui/text";

export default function ArrangeFolders() {
  const { t } = useI18n();
  const folders = useLive(listFolders);
  const move = (id: string, by: -1 | 1) => { tap(); moveFolder(id, by); };
  return (
    <Screen sheet>
      <TopBar close title={t("arrangeFolders")} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32, gap: 16 }}>
        <List>
          {folders.map((folder, index) => (
            <Row key={folder.id} hasButtons lead={<Tint icon={folder.icon as IconName} color={folder.color} />} title={folder.name}
              trail={(
                <View style={{ flexDirection: "row" }}>
                  <IconButton icon="up" disabled={index === 0} label={`${t("moveUp")}: ${folder.name}`} onPress={() => move(folder.id, -1)} />
                  <IconButton icon="down" disabled={index === folders.length - 1} label={`${t("moveDown")}: ${folder.name}`} onPress={() => move(folder.id, 1)} />
                  <IconButton icon="pencil" size={20} label={`${t("edit")}: ${folder.name}`} onPress={() => router.push({ pathname: "/folder/edit", params: { id: folder.id } })} />
                </View>
              )} />
          ))}
        </List>
        <Button kind="ghost" icon="plus" title={t("newFolder")} onPress={() => router.push("/folder/edit")} style={{ marginHorizontal: 16 }} />
      </ScrollView>
    </Screen>
  );
}

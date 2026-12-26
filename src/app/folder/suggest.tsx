import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AboutField } from "@/features/about-field";
import { Panel } from "@/features/choose-folder";
import { useI18n } from "@/i18n";
import { FOLDER_ICONS, type Amount } from "@/lib/suggest";
import { cheer } from "@/services/plans";
import { useProgress } from "@/services/progress";
import { applySuggest, closeSuggest, nameProposed, startSuggest, tickProposed, tickRemoved, useProposal, type ProposalView } from "@/services/suggest";
import { useTheme } from "@/theme/theme";
import { Button, Check, Chip, Chips, Empty, Field, IconButton, List, Row, Screen, Section, Tint, TopBar } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Txt, type IconName } from "@/ui/text";
import { showProblem } from "@/ui/toast";

type Fresh = ProposalView["fresh"][number];
const Name = ({ icon, color, name }: { icon: string; color: string; name: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Tint icon={icon as IconName} color={color} size={22} /><Txt weight="600" numberOfLines={1} style={{ flex: 1, lineHeight: 21 }}>{name}</Txt></View>
);

const Rename = ({ folder, onClose }: { folder: Fresh; onClose: () => void }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const [name, setName] = useState(folder.name);
  const [icon, setIcon] = useState(folder.icon);
  // The one it has is in sight first.
  const icons = [...FOLDER_ICONS.filter((one) => one === folder.icon), ...FOLDER_ICONS.filter((one) => one !== folder.icon)];
  return (
    <Panel isOpen title={t("newFolder")} onClose={onClose}>
      <Field value={name} onChangeText={setName} placeholder={t("folderName")} maxLength={40} returnKeyType="done" style={{ marginHorizontal: 16 }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
        {icons.map((value) => (
          <Pressable key={value} onPress={() => setIcon(value)} accessibilityRole="radio" accessibilityLabel={t(`icon_${value}`)} accessibilityState={{ checked: icon === value }}
            style={{ width: 46, height: 46, borderRadius: r.md, alignItems: "center", justifyContent: "center", backgroundColor: icon === value ? c.accentSoft : "transparent", borderWidth: 1.5, borderColor: icon === value ? c.text : "transparent" }}>
            <Tint icon={value} color={folder.color} />
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, maxHeight: 180 }}><List plain>{folder.titles.map((title, at) => <Row key={at} title={title} />)}</List></ScrollView>
      <Button title={t("ready")} disabled={name.trim() === ""} onPress={() => { nameProposed(folder.id, { name, icon }); onClose(); }} style={{ marginHorizontal: 16 }} />
    </Panel>
  );
};

const HowToSort = ({ onClose }: { onClose: () => void }) => {
  const { t } = useI18n();
  const [amount, setAmount] = useState<Amount>(null);
  const again = () => { onClose(); startSuggest(amount).catch(showProblem); router.back(); };
  return (
    <Panel isOpen title={t("howToSort")} onClose={onClose}>
      <Chips wrap>{(["fewer", "more"] as const).map((one) => <Chip key={one} title={t(`${one}Folders`)} isOn={amount === one} onPress={() => setAmount(amount === one ? null : one)} />)}</Chips>
      <AboutField name="sortWishes" example="sortWishesExample" />
      <Button title={t("suggestAgain")} onPress={again} style={{ marginHorizontal: 16 }} />
    </Panel>
  );
};

/** What Kapka proposes, and what of it the person wants. Nothing has changed yet. */
export default function SuggestFolders() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { level } = useProgress();
  const view = useProposal();
  const [renamed, setRenamed] = useState<Fresh | null>(null);
  const [isChanging, setChanging] = useState(false);
  // It has been sorted or thrown away, and the page is still closing.
  if (view === null) return <Screen><TopBar close title={t("newFolders")} /></Screen>;
  const { fresh, added, empty } = view;
  const isNothing = fresh.length === 0 && added.length === 0;
  const count = [...fresh, ...added].filter(({ isOn }) => isOn).reduce((sum, { moves }) => sum + moves.length, 0);
  const apply = () => { if (isNothing) closeSuggest(); else { applySuggest(); cheer(); } router.back(); };
  const change = <Button kind="ghost" title={t("changeProposal")} onPress={() => setChanging(true)} />;
  return (
    <Screen>
      <TopBar close title={t("newFolders")} />
      {isNothing ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Slime level={level} size={200} mood="proud" /><Empty title={t("foldersEnough")} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {fresh.length === 0 ? null : (
            <List>
              {fresh.map((folder) => (
                <Row key={folder.id} hasButtons title={folder.name} label={`${folder.name}, ${t("notesCount", { n: folder.moves.length })}`} titleNode={<Name {...folder} />} sub={folder.titles.slice(0, 2).join(", ")} value={String(folder.moves.length)} onPress={() => tickProposed(folder.id)}
                  lead={<Check isOn={folder.isOn} label={folder.name} onPress={() => tickProposed(folder.id)} />} trail={<IconButton icon="pencil" size={20} color="textMuted" label={`${t("rename")}: ${folder.name}`} onPress={() => setRenamed(folder)} />} />
              ))}
            </List>
          )}
          {added.length === 0 ? null : <><Section title={t("addedToYours")} /><List>{added.map(({ id, name, icon, color, moves }) => <Row key={id} lead={<Tint icon={icon as IconName} color={color} />} title={name} value={`+${moves.length}`} />)}</List></>}
          {empty.length === 0 ? null : <><Section title={t("removeEmpty")} /><List>{empty.map(({ id, name, icon, color, isOn }) => <Row key={id} hasButtons title={name} titleNode={<Name icon={icon} color={color} name={name} />} lead={<Check isOn={isOn} label={name} onPress={() => tickRemoved(id, !isOn)} />} onPress={() => tickRemoved(id, !isOn)} />)}</List></>}
        </ScrollView>
      )}
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 12 }}>
        {change}
        <Button title={isNothing ? t("ready") : t("sortNotes", { n: count })} disabled={!isNothing && count === 0} onPress={apply} style={{ flex: 1 }} />
      </View>
      {renamed === null ? null : <Rename folder={renamed} onClose={() => setRenamed(null)} />}
      {isChanging ? <HowToSort onClose={() => setChanging(false)} /> : null}
    </Screen>
  );
}

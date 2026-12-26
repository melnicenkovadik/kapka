import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PropsWithChildren } from "react";
import { useLive } from "@/db/client";
import { createFolder, listFolders } from "@/db/folders";
import { listTags } from "@/db/notes";
import { isSameTag } from "@/lib/tags";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/theme";
import { Button, Chip, Chips, Field, List, OnSheet, Row, Tint } from "@/ui/kit";
import { Icon, Txt, type IconName } from "@/ui/text";

/** A small panel from the bottom that works on top of any screen, sheets included. */
export const Panel = ({ isOpen, title, onClose, children }: PropsWithChildren<{ isOpen: boolean; title: string; onClose: () => void }>) => {
  const { t } = useI18n();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={isOpen} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("close")} />
        <View accessibilityViewIsModal style={{ backgroundColor: c.elevated, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 22, paddingBottom: Math.max(insets.bottom, 16), maxHeight: "80%", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 24, gap: 12 }}>
          <Txt v="heading" style={{ paddingHorizontal: 16 }} accessibilityRole="header">{title}</Txt>
          <OnSheet>{children}</OnSheet>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

type FolderProps = { isOpen: boolean; selected: string | null; onClose: () => void; onPick: (id: string | null) => void; noneLabel?: string };
export const ChooseFolder = ({ isOpen, selected, onClose, onPick, noneLabel }: FolderProps) => {
  const { t } = useI18n();
  const folders = useLive(listFolders);
  const [name, setName] = useState("");
  const pick = (id: string | null) => {
    onPick(id);
    setName("");
    onClose();
  };
  const tick = <Icon name="check" size={20} color="accent" />;
  return (
    <Panel isOpen={isOpen} title={t("folder")} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
        <List>
          <Row isChosen={selected === null} icon="inbox" title={noneLabel ?? t("noFolder")} trail={selected === null ? tick : undefined} onPress={() => pick(null)} />
          {folders.map((folder) => <Row key={folder.id} isChosen={selected === folder.id} lead={<Tint icon={folder.icon as IconName} color={folder.color} />} title={folder.name} trail={selected === folder.id ? tick : undefined} onPress={() => pick(folder.id)} />)}
        </List>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
        <Field value={name} onChangeText={setName} placeholder={t("newFolder")} style={{ flex: 1 }} returnKeyType="done" maxLength={40} />
        <Button slim title={t("add")} disabled={name.trim() === ""} onPress={() => pick(createFolder({ name, icon: "folder", color: "accent" }))} />
      </View>
    </Panel>
  );
};

export const ChooseTags = ({ isOpen, tags, onClose, onChange }: { isOpen: boolean; tags: string[]; onClose: () => void; onChange: (tags: string[]) => void }) => {
  const { t } = useI18n();
  const known = useLive(listTags);
  const [name, setName] = useState("");
  const add = () => {
    if (name.trim() !== "") onChange([...tags, ...name.split(",")]);
    setName("");
  };
  const query = name.trim().toLowerCase().replace(/^#/, "");
  const offers = known.filter(({ tag }) => !tags.some((own) => isSameTag(own, tag)) && tag.toLowerCase().includes(query)).slice(0, 14);
  return (
    <Panel isOpen={isOpen} title={t("tags")} onClose={() => { add(); onClose(); }}>
      {tags.length > 0 ? <Chips wrap>{tags.map((tag) => <Chip key={tag} title={`#${tag}`} tail="x" isOn label={t("removeTag", { tag })} onPress={() => onChange(tags.filter((item) => item !== tag))} />)}</Chips> : null}
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
        <Field value={name} onChangeText={setName} placeholder={t("newTag")} style={{ flex: 1 }} autoCapitalize="none" returnKeyType="done" submitBehavior="submit" onSubmitEditing={add} maxLength={60} />
        <Button slim title={t("add")} disabled={name.trim() === ""} onPress={add} />
      </View>
      {offers.length > 0 ? <Chips wrap>{offers.map(({ tag }) => <Chip key={tag} title={`#${tag}`} onPress={() => { onChange([...tags, tag]); setName(""); }} />)}</Chips> : null}
      <Button title={t("ready")} onPress={() => { add(); onClose(); }} style={{ marginHorizontal: 16 }} />
    </Panel>
  );
};

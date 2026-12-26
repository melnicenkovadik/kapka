import { useState } from "react";
import { View } from "react-native";
import { updateSettings, useSettings } from "@/db/settings";
import { AboutField, WishField } from "@/features/about-field";
import { PageBars, useBarInset } from "@/features/bars";
import { Panel } from "@/features/choose-folder";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { readySource } from "@/services/ai";
import { VENDOR_NAMES } from "@/services/keys";
import { Button, Chip, Chips, Field, Note, Section, Segment } from "@/ui/kit";

const MAX_WORDS = 60;

export default function About() {
  const { t } = useI18n();
  const settings = useSettings();
  const { words, tidyText, longTitles, keyVendor } = settings;
  const paddingBottom = useBarInset();
  const [isAdding, setAdding] = useState(false);
  const [word, setWord] = useState("");
  const add = () => {
    const fresh = word.split(/[,\n]/).map((item) => item.trim()).filter((item) => item !== "" && !words.some((known) => known.toLowerCase() === item.toLowerCase()));
    updateSettings({ words: [...words, ...new Set(fresh)].slice(0, MAX_WORDS) });
    setWord("");
  };
  const close = () => { add(); setAdding(false); };
  return (
    <>
      <SettingsPage title={t("about")}>
        <Section first title={t("whatIDo")} />
        <AboutField />
        <Section title={t("sortWishes")} />
        <WishField />
        <Section title={t("wordsISay")} />
        <Chips wrap>
          {words.map((item) => <Chip key={item} title={item} tail="x" label={`${t("delete")}: ${item}`} onPress={() => updateSettings({ words: words.filter((other) => other !== item) })} />)}
          <Chip icon="plus" label={t("newWord")} onPress={() => setAdding(true)} />
        </Chips>
        <Section title={t("writeDown")} />
        <View style={{ paddingHorizontal: 16 }}><Segment value={tidyText ? "tidy" : "said"} onChange={(value) => updateSettings({ tidyText: value === "tidy" })} options={[{ value: "tidy", title: t("asTidied") }, { value: "said", title: t("asSaid") }]} /></View>
        <Section title={t("noteTitles")} />
        <View style={{ paddingHorizontal: 16 }}><Segment value={longTitles ? "long" : "short"} onChange={(value) => updateSettings({ longTitles: value === "long" })} options={[{ value: "short", title: t("titlesShort") }, { value: "long", title: t("titlesLong") }]} /></View>
        {readySource(settings) === "key" ? <Note>{t("goesWithNotes", { vendor: VENDOR_NAMES[keyVendor] })}</Note> : null}
        <View style={{ height: paddingBottom }} />
      </SettingsPage>
      <PageBars active="settings" />
      <Panel isOpen={isAdding} title={t("newWord")} onClose={close}>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
          <Field value={word} onChangeText={setWord} placeholder={t("newWord")} autoFocus style={{ flex: 1 }} returnKeyType="done" submitBehavior="submit" onSubmitEditing={add} maxLength={120} />
          <Button slim title={t("add")} disabled={word.trim() === ""} onPress={add} />
        </View>
      </Panel>
    </>
  );
}

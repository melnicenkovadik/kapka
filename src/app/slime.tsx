import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { updateSettings, useSettings, type SlimeColor } from "@/db/settings";
import { Panel } from "@/features/choose-folder";
import { useSlimeName } from "@/features/slime-name";
import { useI18n } from "@/i18n";
import { MAX_LEVEL, stageForLevel } from "@/lib/xp";
import { tap } from "@/services/plans";
import { countPoke, useAchievements, useProgress, useStats } from "@/services/progress";
import { slimePalette, useTheme } from "@/theme/theme";
import { Bar, Button, Chip, Field, IconButton, List, Row, Screen, Section, TopBar, useStatusStrip, Hill } from "@/ui/kit";
import { Slime, SlimeArt, nameOfStage, STAGES, stageName } from "@/ui/slime";
import { Icon, Txt } from "@/ui/text";
import { toast } from "@/ui/toast";

const SHOWN = 6;
const COLORS: SlimeColor[] = ["style", "a", "b", "c", "honey"];

export default function SlimeScreen() {
  const { t, lang, day } = useI18n();
  const theme = useTheme();
  const { c, r, style } = theme;
  const { scroll, strip } = useStatusStrip();
  const insets = useSafeAreaInsets();
  const { slimeColor } = useSettings();
  const slimeName = useSlimeName();
  const color = slimeColor !== style ? slimeColor : "style";
  const { level, into, needed, progress, streak, best, mood } = useProgress();
  const achievements = useAchievements();
  const stats = useStats();
  const [isAll, setAll] = useState(false);
  const { rename } = useLocalSearchParams<{ rename?: string }>();
  const [name, setName] = useState<string | null>(rename === "1" ? slimeName : null);
  const stage = stageForLevel(level);
  // A young slime is small inside its picture, so the picture is drawn larger.
  const size = [460, 380, 320][stage - 1] ?? 280;
  const next = STAGES[stage];
  const unlocked = achievements.filter((item) => item.unlockedAt !== null).length;
  const facts = [{ value: stats.notes, label: t("statNotes", { n: stats.notes }) }, { value: stats.tasks, label: t("statTasks", { n: stats.tasks }) }, { value: stats.voice, label: t("statVoice") }, { value: best, label: t("statBest") }];
  const saveName = () => {
    if (name !== null && name.trim() !== "") updateSettings({ slimeName: name.trim() });
    setName(null);
  };
  return (
    <Screen top={false}>
      <ScrollView {...scroll} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={[{ paddingTop: insets.top, overflow: "hidden" }, style === "b" && { backgroundColor: c.accentSoft, borderBottomLeftRadius: r.xl, borderBottomRightRadius: r.xl }]}>
          <View style={{ zIndex: 1 }}><TopBar back right={(
            <>
              <Chip icon="flame" title={t("streakDays", { n: streak })} onPress={() => toast(t("streakHint"))} />
              <IconButton icon="pencil" label={t("rename")} onPress={() => setName(slimeName)} />
            </>
          )} /></View>
          {style === "a" ? <Hill height={100} bottom={-40} /> : null}
          <View style={{ alignItems: "center", paddingBottom: 12 }}><Slime level={level} mood={mood} size={size} onPoke={countPoke} containerStyle={{ marginTop: 240 - size, marginBottom: (280 - size) / 7 }} /></View>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Txt v="title" accessibilityRole="header">{slimeName.toLowerCase() === stageName(level, lang).toLowerCase() ? slimeName : `${slimeName}, ${lang === "de" ? stageName(level, lang) : stageName(level, lang).toLowerCase()}`}</Txt>
            </View>
            <Txt v="title" tabular>{t("level", { n: level })}</Txt>
          </View>
          <Bar progress={level >= MAX_LEVEL ? 1 : progress} height={12} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Txt v="label" tabular>{`${into} / ${needed} XP`}</Txt>
            <Txt v="label" color="textMuted" style={{ flexShrink: 1 }}>{next === undefined ? t("lastStage") : t("nextLook", { n: next.minLevel })}</Txt>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4, paddingTop: 14 }}>
          {STAGES.map((item) => (
            <View key={item.stage} accessible accessibilityLabel={`${nameOfStage(item, lang)}, ${t("level", { n: item.minLevel })}`} style={{ alignItems: "center", padding: 6, borderRadius: r.md, backgroundColor: item.stage === stage ? c.accentSoft : "transparent", borderWidth: 1.5, borderColor: item.stage === stage && style === "c" ? c.text : "transparent" }}>
              <SlimeArt level={item.minLevel} size={62} silhouette={item.stage > stage} />
              <Txt v="caption" color={item.stage === stage ? "text" : "textMuted"} tabular>{item.minLevel}</Txt>
            </View>
          ))}
        </ScrollView>
        <Section title={t("slimeColor")} />
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", paddingHorizontal: 12, gap: 8 }}>
          {COLORS.filter((value) => value !== style).map((value) => (
              <Pressable key={value} onPress={() => { tap(); updateSettings({ slimeColor: value }); }}
                accessibilityRole="radio" accessibilityState={{ checked: color === value }} accessibilityLabel={t(`slime_${value}`)}
                style={{ flex: 1, alignItems: "center", gap: 2, paddingBottom: 6, borderRadius: r.md, backgroundColor: color === value ? c.accentSoft : undefined }}>
                <View style={{ marginTop: -36 }}><SlimeArt level={1} size={116} palette={slimePalette(value, theme)} /></View>
                <Txt v="caption" center numberOfLines={1} adjustsFontSizeToFit style={{ paddingHorizontal: 4 }}>{t(`slime_${value}`)}</Txt>
              </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row", paddingHorizontal: 16, paddingTop: 16 }}>
          {facts.map(({ value, label }) => <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1 }}><Txt v="title" tabular>{value}</Txt><Txt v="caption" color="textMuted">{label}</Txt></View>)}
        </View>
        <Section title={t("achievements")} note={t("ofTotal", { done: unlocked, total: achievements.length })} />
        <List>
          {achievements.slice(0, isAll ? undefined : SHOWN).map((item) => {
            const isDone = item.unlockedAt !== null;
            return (
              <Row key={item.id} lead={<Icon name={item.icon} size={21} color={isDone ? "accent" : "textFaint"} />} title={t(`ach_${item.id}`)}
                sub={isDone ? undefined : <View style={{ gap: 4 }}><Txt color="textMuted" style={{ fontSize: 14, lineHeight: 19 }}>{t(`ach_${item.id}_text`)}</Txt>{item.target > 1 ? <Bar progress={item.value / item.target} height={6} /> : null}</View>}
                trail={isDone ? <Txt v="label" color="textFaint">{day(item.unlockedAt ?? 0)}</Txt> : item.target > 1 ? <Txt v="label" color="textFaint" tabular>{`${item.value}/${item.target}`}</Txt> : <Icon name="lock" size={16} color="textFaint" />} />
            );
          })}
        </List>
        <Button slim kind="ghost" title={t(isAll ? "showLess" : "showAll")} onPress={() => setAll(!isAll)} style={{ marginHorizontal: 16, marginTop: 12 }} />
      </ScrollView>
      {strip}
      <Panel isOpen={name !== null} title={t("rename")} onClose={() => setName(null)}>
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <Field autoFocus accessibilityLabel={t("rename")} autoCorrect={false} value={name ?? ""} onChangeText={setName} maxLength={20} returnKeyType="done" onSubmitEditing={saveName} />
          <Button title={t("save")} disabled={name === null || name.trim() === ""} onPress={saveName} />
        </View>
      </Panel>
    </Screen>
  );
}

import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pressable, View } from "react-native";
import { duration, useI18n } from "@/i18n";
import { mediaFile } from "@/services/files";
import { useTheme } from "@/theme/theme";
import { IconButton, Time } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";
import { useState } from "react";

const BARS = 40;
// The shape is decoration that stays the same for one recording; the filled part shows the position.
const shape = (seed: string): number[] => Array.from({ length: BARS }, (_, index) => {
  const code = seed.charCodeAt(index % seed.length) + index * 7;
  return 0.25 + Math.abs(Math.sin(code) * Math.cos(index * 0.37)) * 0.75;
});

const usePlayer = (file: string, ms: number) => {
  const [source] = useState(() => mediaFile(file));
  const player = useAudioPlayer(source.uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  const total = status.duration > 0 ? status.duration : ms / 1000;
  const part = total > 0 ? status.currentTime / total : 0;
  const toggle = async () => {
    if (status.playing) return player.pause();
    // Recording leaves the phone in microphone mode, where playback is quiet.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (status.didJustFinish || part >= 0.99) await player.seekTo(0);
    player.play();
  };
  return { exists: source.exists, player, status, total, part, toggle: () => { toggle().catch((error: unknown) => console.warn("player", error)); } };
};

/** "▷ 0:21" inside a card. */
export const PlayLink = ({ file, ms }: { file: string; ms: number }) => {
  const { t } = useI18n();
  const { exists, status, total, toggle } = usePlayer(file, ms);
  if (!exists) return <Txt v="caption" color="danger">{t("audioMissing")}</Txt>;
  const time = duration(status.currentTime > 0 ? status.currentTime * 1000 : total * 1000);
  return (
    <Pressable onPress={toggle} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${t(status.playing ? "pause" : "play")}, ${time}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 24 }}>
      <Icon name={status.playing ? "pause" : "play"} size={18} color="accent" /><Txt v="label" weight="600" color="accent" tabular>{time}</Txt>
    </Pressable>
  );
};

export const Player = ({ file, ms }: { file: string; ms: number }) => {
  const { t } = useI18n();
  const { c, r, style } = useTheme();
  const { exists, player, status, total, part, toggle } = usePlayer(file, ms);
  const [width, setWidth] = useState(1);
  if (!exists) return <Txt v="caption" color="danger">{t("audioMissing")}</Txt>;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 8, paddingRight: 14, borderRadius: r.md, backgroundColor: c.surface, borderWidth: style === "c" ? 1 : 0, borderColor: c.border }}>
      <IconButton icon={status.playing ? "pause" : "play"} label={t(status.playing ? "pause" : "play")} solid onPress={toggle} />
      <Pressable accessibilityRole="adjustable" accessibilityLabel={t("audio")} accessibilityValue={{ text: `${duration(status.currentTime * 1000)} / ${duration(total * 1000)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={({ nativeEvent }) => void player.seekTo(Math.max(0, status.currentTime + (nativeEvent.actionName === "increment" ? 5 : -5)))}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} onPress={({ nativeEvent }) => void player.seekTo((nativeEvent.locationX / width) * total)}
        style={{ flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 2 }}>
        {shape(file).map((height, index) => <View key={index} pointerEvents="none" style={{ flex: 1, height: 4 + height * 26, borderRadius: 2, backgroundColor: index / BARS < part ? c.accent : c.textFaint }} />)}
      </Pressable>
      <Time>{duration(status.currentTime > 0 ? status.currentTime * 1000 : total * 1000)}</Time>
    </View>
  );
};

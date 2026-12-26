import { useState } from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { marksOf } from "@/lib/marks";
import { fontFamily, useTheme, type ColorName, type TextVariant, type Theme } from "@/theme/theme";
import { ICONS, type IconName } from "./icon-paths";

export type { IconName };
/** Three sizes only: 16 is bold, 24 and 32 regular, so the line keeps one thickness. `filled`: the active tab, something switched on, a glyph on a solid round button. */
export const Icon = ({ name, size = 24, color = "text", paint, filled = false }: { name: IconName; size?: number; color?: ColorName; /** A colour outside the theme. */ paint?: string; filled?: boolean }) => {
  const { c } = useTheme();
  const side = size <= 19 ? 16 : size <= 27 ? 24 : 32;
  return (
    <Svg width={side} height={side} viewBox="0 0 256 256" accessible={false}>
      <Path d={ICONS[name][filled ? "fill" : side === 16 ? "bold" : "regular"]} fill={paint ?? c[color]} />
    </Svg>
  );
};

type Props = TextProps & {
  v?: TextVariant; color?: ColorName; weight?: "400" | "500" | "600" | "700"; center?: boolean; tabular?: boolean;
};
export const textStyle = (theme: Theme, v: TextVariant = "body", weight?: string): TextStyle => {
  const { size, lineHeight, weight: own } = theme.type[v];
  const isDisplay = v === "display" || v === "title" || v === "heading";
  return { fontFamily: fontFamily(theme, isDisplay ? "display" : "body", weight ?? own), fontSize: size, lineHeight };
};
export const Txt = ({ v = "body", color = "text", weight, center, tabular, style, ...rest }: Props) => {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[textStyle(theme, v, weight), { color: theme.c[color] }, center === true && { textAlign: "center" }, tabular === true && theme.style !== "b" && { fontVariant: ["tabular-nums"] }, style]}
    />
  );
};

/** The marker over words inside a text: a yellow pen in Copybook, a tint in the other two. */
export const markStyle = (c: Theme["c"], style: Theme["style"]): TextStyle => (style === "c" ? { backgroundColor: c.mark, color: c.markText } : { backgroundColor: `${c.accent}33`, color: c.text });
type Part = { text: string; isMarked: boolean; color?: string };
/** The parts, with the marked ones cut at every space that ends a line. */
const cutAtBreaks = (parts: Part[], breaks: Set<number>): Part[] => {
  let at = 0;
  return parts.flatMap((part) => (part.isMarked ? part.text.split(/(\s+)/) : [part.text]).filter((text) => text !== "").map((text) => {
    at += text.length;
    return { ...part, text, isMarked: part.isMarked && !(text.trim() === "" && breaks.has(at)) };
  }));
};
/**
 * A text with some parts under the marker.
 * WHY the breaks: iOS paints the space where a line wraps up to the edge of the card, so the marker has to stop at the word before it.
 */
export const MarkedText = ({ parts, ...rest }: TextProps & { parts: Part[] }) => {
  const { c, style } = useTheme();
  const [breaks, setBreaks] = useState("");
  return (
    <Text {...rest} onTextLayout={({ nativeEvent: { lines } }) => { let end = 0; setBreaks(lines.map(({ text }) => (end += text.length)).join(",")); }}>
      {cutAtBreaks(parts, new Set(breaks.split(",").map(Number))).map(({ text, isMarked, color }, index) => <Text key={index} style={isMarked ? markStyle(c, style) : color === undefined ? undefined : { color }}>{text}</Text>)}
    </Text>
  );
};

/** Marks every word of the search inside a line and starts the line near the first match. */
export const Marked = ({ text, query, ...rest }: Props & { text: string; query: string }) => {
  const { c, style } = useTheme();
  const pattern = marksOf(query);
  if (pattern === null) return <Txt {...rest}>{text}</Txt>;
  const at = text.search(pattern);
  const from = at > 24 ? text.lastIndexOf(" ", at - 14) + 1 : 0;
  return (
    <Txt {...rest}>
      {from > 0 ? "…" : ""}
      {text.slice(from).split(pattern).map((part, index) => (index % 2 === 1 ? <Text key={index} style={markStyle(c, style)}>{part}</Text> : part))}
    </Txt>
  );
};

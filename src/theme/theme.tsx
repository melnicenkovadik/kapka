import { loadAsync } from "expo-font";
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from "react";
import { useColorScheme } from "react-native";
import { useSettings, type SlimeColor, type StyleId } from "@/db/settings";
import { nameIn, type Lang, type OwnName } from "@/i18n/langs";
import { FONTS } from "./fonts";
import a from "./tokens/a.json";
import b from "./tokens/b.json";
import c from "./tokens/c.json";

type Tokens = typeof a;
export type Palette = Tokens["light"];
export type ColorName = keyof Palette;
export type TextVariant = keyof Tokens["type"];

const TOKENS: Record<StyleId, Tokens> = { a, b, c };

const make = (style: StyleId, dark: boolean) => {
  const tokens = TOKENS[style];
  return { style, dark, name: tokens.name, c: dark ? tokens.dark : tokens.light, r: tokens.radius, type: tokens.type, shadow: tokens.shadow.card, motion: tokens.motion };
};
export type Theme = ReturnType<typeof make>;
const THEMES = Object.fromEntries((["a", "b", "c"] as const).flatMap((style) => [false, true].map((dark) => [`${style}${dark}`, make(style, dark)]))) as Record<string, Theme>;
const getTheme = (style: StyleId, dark: boolean): Theme => THEMES[`${style}${dark}`] ?? make(style, dark);
export const paletteOf = (style: StyleId, dark: boolean): Palette => getTheme(style, dark).c;

/** Colours people pick for notes and folders. WHY not the theme's own: in Moss "accent" and "success" are the same green, in Compote "accent2" is amber. */
const LABELS: Record<string, readonly [light: string, dark: string]> = {
  accent: ["#2A5BD0", "#8FB4FF"], accent2: ["#C2255C", "#F58CB4"], success: ["#1F7A3F", "#86D996"], warning: ["#A85F00", "#F2BD5C"], textMuted: ["#69707D", "#A9B0BC"],
};
export const labelColor = (name: string, { c: base, dark }: Theme): string => LABELS[name]?.[dark ? 1 : 0] ?? (name in base ? base[name as ColorName] : base.accent);

/** `part` of a colour over the page. Both are "#RRGGBB". */
export const tinted = (color: string, back: string, part: number): string =>
  `#${[1, 3, 5].map((at) => { const [over, under] = [color, back].map((hex) => Number.parseInt(hex.slice(at, at + 2), 16)); return Math.round((over ?? 0) * part + (under ?? 0) * (1 - part)).toString(16).padStart(2, "0"); }).join("")}`;

const HONEY = { slimeBody: "#F0B23A", slimeBodyDeep: "#B9761A", slimeHighlight: "#FFF1C4", slimeFace: "#3A2406" };
/** Only Kapka changes colour; the plant, headphones and paper keep the colours of the app. */
export const slimePalette = (color: SlimeColor, { c: base, dark }: Theme): Palette => {
  if (color === "style") return base;
  const { slimeBody, slimeBodyDeep, slimeHighlight, slimeFace } = color === "honey" ? HONEY : paletteOf(color, dark);
  return { ...base, slimeBody, slimeBodyDeep, slimeHighlight, slimeFace };
};

const ThemeContext = createContext<Theme>(getTheme("c", false));
export const useTheme = (): Theme => useContext(ThemeContext);

/** The look changes only when its fonts are ready, so nothing flashes. A font that fails to load falls back to the system one. */
export const ThemeProvider = ({ children }: PropsWithChildren) => {
  const { style, appearance } = useSettings();
  const system = useColorScheme();
  const [shown, setShown] = useState<StyleId | null>(null);
  useEffect(() => {
    let isCurrent = true;
    loadAsync(FONTS[style]).catch((error: unknown) => console.warn("fonts", error)).finally(() => { if (isCurrent) setShown(style); });
    return () => { isCurrent = false; };
  }, [style]);
  if (shown === null) return null;
  return <ThemeContext value={getTheme(shown, (appearance === "system" ? system : appearance) === "dark")}>{children}</ThemeContext>;
};

const STYLE_NAMES: Record<StyleId, OwnName> = { a: { en: "Moss", uk: "Мох" }, b: { en: "Compote", uk: "Компот" }, c: { en: "Copybook", uk: "Зошит" } };
export const styleName = (id: StyleId, lang: Lang): string => nameIn(lang, STYLE_NAMES[id], `style_${id}`);

type Family = "display" | "body" | "mono";
export const fontFamily = (theme: Theme, family: Family, weight: string): string => {
  if (family === "mono") return `${theme.style}-mono`;
  if (family === "display") return `${theme.style}-display`;
  return `${theme.style}-body-${weight === "800" ? "700" : weight}`;
};

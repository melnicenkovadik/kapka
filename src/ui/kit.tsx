import { router } from "expo-router";
import { Children, createContext, use, useState, type PropsWithChildren, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Ellipse, LinearGradient, Path, Pattern, Rect, Stop } from "react-native-svg";
import { useI18n } from "@/i18n";
import { labelColor, useTheme, type ColorName } from "@/theme/theme";
import { LinesInput } from "./lines-input";
import { Icon, textStyle, Txt, type IconName } from "./text";

const pressed = { transform: [{ scale: 0.96 }], opacity: 0.9 };
const row: ViewStyle = { flexDirection: "row", alignItems: "center" };

/** On a sheet of the dark theme the usual fill of a control is the colour of the sheet itself. */
const SheetContext = createContext(false);
export const OnSheet = ({ children }: PropsWithChildren) => <SheetContext value>{children}</SheetContext>;
export const useFill = (): string => {
  const { c, dark } = useTheme();
  return use(SheetContext) && dark ? `${c.text}1A` : c.surfaceAlt;
};

const GRID = 230;
/** Copybook has squared paper behind the header; it fades out before the content and does not scroll. */
export const Paper = () => {
  const { style, c } = useTheme();
  if (style !== "c") return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <Svg width="100%" height={GRID}>
        <Defs>
          <Pattern id="grid" width={20} height={20} patternUnits="userSpaceOnUse"><Path d="M0 .5H20M.5 0V20" stroke={c.border} strokeOpacity={0.6} strokeWidth={1} /></Pattern>
          <LinearGradient id="fade" x1={0} y1={0} x2={0} y2={1}><Stop offset={0.3} stopColor={c.bg} stopOpacity={0} /><Stop offset={1} stopColor={c.bg} stopOpacity={1} /></LinearGradient>
        </Defs>
        <Rect width="100%" height={GRID} fill="url(#grid)" />
        <Rect width="100%" height={GRID} fill="url(#fade)" />
      </Svg>
    </View>
  );
};

/** The ground under Kapka in Moss. WHY drawn: a rounded View this wide becomes a flat band, not a mound. */
export const Hill = ({ height, bottom }: { height: number; bottom: number }) => {
  const { c } = useTheme();
  return <View pointerEvents="none" style={{ position: "absolute", left: -40, right: -40, bottom, height }}><Svg width="100%" height="100%"><Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill={c.surfaceAlt} /></Svg></View>;
};

/** For pages that start under the status bar: once scrolled, a strip keeps the text off the clock. */
export const useStatusStrip = () => {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const [isOn, setOn] = useState(false);
  return {
    scroll: { scrollEventThrottle: 32, onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => setOn(event.nativeEvent.contentOffset.y > 4) },
    strip: isOn ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: top, backgroundColor: c.bg }} /> : null,
  };
};

/** `top` is false for a page that draws under the status bar itself, `sheet` is for sheets, which have none above them. */
export const Screen = ({ children, top = true, sheet = false, style }: PropsWithChildren<{ top?: boolean; sheet?: boolean; style?: StyleProp<ViewStyle> }>) => {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // WHY collapsable: a flattened view would let the system sheet find the scroll view inside and stretch it over the buttons.
  return (
    <SheetContext value={sheet}>
      <View collapsable={false} style={[{ flex: 1, backgroundColor: sheet ? c.elevated : c.bg, paddingTop: top && !sheet ? insets.top : 0 }, style]}>{sheet ? null : <Paper />}{children}</View>
    </SheetContext>
  );
};

type IconButtonProps = { icon: IconName; label: string; onPress: () => void; color?: ColorName; size?: number; solid?: boolean; isOn?: boolean; disabled?: boolean };
export const IconButton = ({ icon, label, onPress, color = "text", size = 24, solid = false, isOn, disabled = false }: IconButtonProps) => {
  const { c, r } = useTheme();
  return (
    <Pressable
      onPress={onPress} disabled={disabled} hitSlop={4} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: isOn, disabled }}
      style={(state) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: r.pill }, solid && { backgroundColor: c.accent }, isOn === true && { backgroundColor: c.accentSoft }, state.pressed && pressed, disabled && { opacity: 0.35 }]}
    >
      <Icon name={icon} size={size} color={solid ? "accentText" : color} filled={solid} />
    </Pressable>
  );
};

/** An icon with its name under it, for the bars at the bottom of a note. */
/** One of the tools in the capsule of the editor. */
export const Tool = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={(state) => ({ flex: 1, alignItems: "center", gap: 2, justifyContent: "center", opacity: state.pressed ? 0.6 : 1 })}>
    <Icon name={icon} /><Txt weight="500" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 11, lineHeight: 14 }}>{label}</Txt>
  </Pressable>
);

type ButtonProps = { title: string; onPress: () => void; kind?: "solid" | "ghost" | "danger"; icon?: IconName; disabled?: boolean; busy?: boolean; slim?: boolean; style?: StyleProp<ViewStyle> };
export const Button = ({ title, onPress, kind = "solid", icon, disabled = false, busy = false, slim = false, style }: ButtonProps) => {
  const { c, r } = useTheme();
  const fill = useFill();
  const isOff = disabled || busy;
  const color: ColorName = disabled ? "textFaint" : kind === "solid" ? "accentText" : kind === "danger" ? "danger" : "text";
  return (
    <Pressable
      onPress={onPress} disabled={isOff} accessibilityRole="button" accessibilityState={{ disabled: isOff, busy }} accessibilityLabel={title}
      style={(state) => [
        { minHeight: slim ? 46 : 54, paddingHorizontal: slim ? 18 : 16, paddingVertical: 8, borderRadius: r.pill, justifyContent: "center", gap: 8 }, row,
        { backgroundColor: disabled || kind === "ghost" ? fill : kind === "solid" ? c.accent : `${c.danger}1C` },
        state.pressed && pressed, style,
      ]}
    >
      {busy ? <ActivityIndicator color={c[color]} /> : icon === undefined ? null : <Icon name={icon} size={20} color={color} />}
      <Txt weight="600" color={color} center style={{ fontSize: slim ? 15 : 17, flexShrink: 1 }}>{title}</Txt>
    </Pressable>
  );
};

type MiniProps = { title: string; onPress: () => void; icon?: IconName; solid?: boolean; color?: ColorName; back?: ColorName | "transparent"; style?: StyleProp<ViewStyle>; disabled?: boolean };
export const Mini = ({ title, onPress, icon, solid = false, color, back, style, disabled = false }: MiniProps) => {
  const { c, r } = useTheme();
  const fill = useFill();
  const ink = color ?? (solid ? "accentText" : "text");
  return (
    <Pressable
      onPress={onPress} disabled={disabled} hitSlop={5} accessibilityRole="button" accessibilityLabel={title}
      style={(state) => [{ minHeight: 36, paddingHorizontal: 14, borderRadius: r.pill, gap: 6, justifyContent: "center", backgroundColor: back === "transparent" ? back : back !== undefined ? c[back] : solid ? c.accent : fill }, row, state.pressed && pressed, disabled && { opacity: 0.4 }, style]}
    >
      {icon === undefined ? null : <Icon name={icon} size={18} color={ink} />}
      <Txt v="label" weight="600" color={ink}>{title}</Txt>
    </Pressable>
  );
};

type ChipProps = { title?: string; icon?: IconName; tail?: IconName; count?: number; isOn?: boolean; onPress?: () => void; onLongPress?: () => void; label?: string; busy?: boolean; disabled?: boolean };
/** The marker means "chosen" and nothing else. */
export const Chip = ({ title, icon, tail, count, isOn = false, onPress, onLongPress, label, busy = false, disabled = false }: ChipProps) => {
  const { c, r } = useTheme();
  const fill = useFill();
  const ink: ColorName = isOn ? "markText" : "text";
  return (
    <Pressable
      onPress={onPress} onLongPress={onLongPress} disabled={onPress === undefined || disabled || busy} hitSlop={{ top: 4, bottom: 4 }} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ selected: isOn, busy, disabled }}
      style={(state) => [{ minHeight: 36, paddingHorizontal: 14, borderRadius: r.pill, gap: 6, backgroundColor: isOn ? c.mark : fill }, row, state.pressed && pressed, disabled && { opacity: 0.5 }]}
    >
      {busy ? <ActivityIndicator size="small" color={c[ink]} /> : icon === undefined ? null : <Icon name={icon} size={16} color={ink} />}
      {title === undefined ? null : <Txt v="label" weight="600" color={ink}>{title}</Txt>}
      {count === undefined ? null : <Txt v="label" color={isOn ? "markText" : "textMuted"} tabular>{count}</Txt>}
      {tail === undefined ? null : <Icon name={tail} size={16} color={ink} />}
    </Pressable>
  );
};
export const Chips = ({ children, wrap = false, inset = 16 }: PropsWithChildren<{ wrap?: boolean; inset?: number }>) =>
  wrap
    ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: inset }}>{children}</View>
    : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: inset, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>;

export const Badge = ({ title, isMine = false }: { title: string; isMine?: boolean }) => {
  const { c, r } = useTheme();
  return <View style={{ alignSelf: "flex-start", paddingHorizontal: 8, borderRadius: r.sm, borderWidth: 1, borderColor: isMine ? c.accentSoft : c.textFaint, backgroundColor: isMine ? c.accentSoft : "transparent" }}><Txt v="caption" weight="600" color={isMine ? "text" : "textMuted"}>{title}</Txt></View>;
};

export const Check = ({ isOn, onPress, label }: { isOn: boolean; onPress?: () => void; label: string }) => {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={onPress === undefined} hitSlop={12} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: isOn }}
      style={[{ width: 24, height: 24, borderWidth: 2, borderColor: isOn ? c.accent : c.textFaint, backgroundColor: isOn ? c.accent : "transparent", borderRadius: 7, alignItems: "center", justifyContent: "center" }]}>
      {isOn ? <Icon name="check" size={16} color="accentText" /> : null}
    </Pressable>
  );
};
export const Radio = ({ isOn }: { isOn: boolean }) => {
  const { c } = useTheme();
  return <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: isOn ? 7 : 2, borderColor: isOn ? c.accent : c.textFaint }} />;
};
/** Drawn, not pressable: the whole row is the switch. */
const Knob = ({ isOn }: { isOn: boolean }) => {
  const { c } = useTheme();
  return (
    <View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: isOn ? c.accent : "transparent", borderWidth: isOn ? 0 : 1.5, borderColor: c.textFaint, justifyContent: "center", paddingHorizontal: isOn ? 3 : 4, alignItems: isOn ? "flex-end" : "flex-start" }}>
      <View style={isOn ? { width: 24, height: 24, borderRadius: 12, backgroundColor: c.surface } : { width: 18, height: 18, borderRadius: 9, backgroundColor: c.textFaint }} />
    </View>
  );
};
export const Bar = ({ progress, back, height }: { progress: number; back?: ColorName; height?: number }) => {
  const { c } = useTheme();
  return (
    <View style={{ height: height ?? 6, borderRadius: 6, backgroundColor: c[back ?? "surfaceAlt"], overflow: "hidden" }}>
      <View style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%`, height: "100%", backgroundColor: c.accent, borderRadius: 6 }} />
    </View>
  );
};

type Place = { isFirst: boolean; isLast: boolean; wide: boolean; plain: boolean };
const PlaceContext = createContext<Place>({ isFirst: true, isLast: true, wide: false, plain: false });

/** One row's share of the list background. Long lists use it directly, short ones use `List`. */
export const Cell = ({ isFirst, isLast, wide = false, plain = false, inset, children }: PropsWithChildren<{ isFirst: boolean; isLast: boolean; wide?: boolean; plain?: boolean; inset?: number }>) => {
  const { style, c, r } = useTheme();
  const isSheet = use(SheetContext);
  const back = isSheet ? "transparent" : c.surface;
  const { is24 } = useI18n();
  const start = plain ? 0 : wide ? (is24 ? 60 : 82) : 38;
  const look: Record<typeof style, ViewStyle> = {
    a: { marginHorizontal: inset ?? 16, backgroundColor: back, overflow: "hidden", borderTopLeftRadius: isFirst ? r.lg : 0, borderTopRightRadius: isFirst ? r.lg : 0, borderBottomLeftRadius: isLast ? r.lg : 0, borderBottomRightRadius: isLast ? r.lg : 0 },
    b: { marginHorizontal: inset ?? 16, marginBottom: isLast ? 0 : 4, backgroundColor: back, borderRadius: r.md, overflow: "hidden" },
    // Rows lie straight on the page.
    c: { marginHorizontal: inset === undefined ? 0 : inset - 16 },
  };
  return (
    <PlaceContext value={{ isFirst, isLast, wide, plain }}>
      <View style={look[style]}>
        {style !== "b" && !isFirst ? <View pointerEvents="none" style={{ position: "absolute", left: 16 + start, right: style === "c" ? 16 : 0, top: 0, height: StyleSheet.hairlineWidth * 2, backgroundColor: c.border, zIndex: 1 }} /> : null}
        {children}
      </View>
    </PlaceContext>
  );
};
/** `inset` 0 is for lists that already sit inside a padded sheet, `plain` for the lower rows of settings, without icons. */
export const List = ({ children, wide, plain, inset }: PropsWithChildren<{ wide?: boolean; plain?: boolean; inset?: number }>) => {
  const items = Children.toArray(children);
  return <View>{items.map((child, index) => <Cell key={index} isFirst={index === 0} isLast={index === items.length - 1} wide={wide} plain={plain} inset={inset}>{child}</Cell>)}</View>;
};

type RowProps = {
  icon?: IconName; iconColor?: string; lead?: ReactNode; title?: string; titleNode?: ReactNode; sub?: ReactNode; meta?: ReactNode; trail?: ReactNode; value?: string; chevron?: boolean;
  isDone?: boolean; isMuted?: boolean; danger?: boolean; wrap?: boolean; lines?: number; onPress?: () => void; onLongPress?: () => void; isOn?: boolean; label?: string; disabled?: boolean;
  /** One of several choices. */
  isChosen?: boolean;
  /** The row holds its own buttons. The screen reader then meets the text and every button separately, not one merged row. */
  hasButtons?: boolean;
};
export const Row = ({ icon, iconColor, lead, title, titleNode, sub, meta, trail, value, chevron = false, isDone = false, isMuted = false, danger = false, wrap = false, lines: most = 1, onPress, onLongPress, isOn, label, disabled = false, hasButtons = false, isChosen }: RowProps) => {
  const { c, style } = useTheme();
  const { wide, plain } = use(PlaceContext);
  // "10:00 AM" needs more room than "10:00".
  const clockWidth = useI18n().is24 ? 44 : 66;
  const lines = wrap || isOn !== undefined ? undefined : most;
  // Buttons do not get narrower: a date next to "10:00 AM" ran out of the sheet.
  const trailWidth = hasButtons ? "76%" : "48%";
  const isChoice = isOn !== undefined || isChosen !== undefined;
  // A switch reads its state as the value, so what stands under its name goes into the hint.
  const spoken = label === undefined ? [value, typeof sub === "string" ? sub : undefined].filter((part) => part !== undefined).join(", ") : "";
  return (
    <Pressable
      accessible={!hasButtons && (onPress !== undefined || isOn !== undefined)}
      onPress={onPress} onLongPress={onLongPress} disabled={disabled || (onPress === undefined && onLongPress === undefined)}
      accessibilityRole={isOn !== undefined ? "switch" : isChosen !== undefined ? "radio" : onPress === undefined ? undefined : "button"} accessibilityState={{ checked: isOn ?? isChosen, disabled }} accessibilityLabel={label ?? (onPress === undefined ? undefined : title)}
      accessibilityHint={isChoice && spoken !== "" ? spoken : undefined} accessibilityValue={!isChoice && onPress !== undefined && spoken !== "" ? { text: spoken } : undefined}
      style={(state) => [row, { gap: wide ? 16 : 14, minHeight: plain ? 44 : 54, paddingVertical: plain ? 6 : 10, paddingHorizontal: 16, alignItems: meta === undefined ? "center" : "flex-start" }, state.pressed && { backgroundColor: c.surfaceAlt }, disabled && { opacity: 0.5 }]}
    >
      {style === "c" && wide ? <View pointerEvents="none" style={{ position: "absolute", left: clockWidth + 23, top: 0, bottom: 0, width: 1.5, backgroundColor: c.accent2 }} /> : null}
      {lead === undefined && icon === undefined ? null : (
        <View style={{ width: wide ? clockWidth : 24, alignItems: wide ? "flex-start" : "center", paddingTop: meta === undefined ? 0 : 1 }}>
          {lead ?? (icon === undefined ? null : iconColor === undefined ? <Icon name={icon} color={danger ? "danger" : "textMuted"} /> : <Tint icon={icon} color={iconColor} />)}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }} {...(hasButtons ? { accessible: true, accessibilityLabel: label ?? title, accessibilityValue: spoken === "" ? undefined : { text: spoken }, accessibilityRole: onPress === undefined ? undefined : "button" as const, onAccessibilityTap: onPress } : {})}>
        {titleNode ?? <Txt weight="600" numberOfLines={lines} color={danger ? "danger" : isDone ? "textFaint" : isMuted ? "textMuted" : "text"} style={[{ lineHeight: 21 }, isDone && { textDecorationLine: "line-through" }]}>{title}</Txt>}
        {typeof sub === "string" ? <Txt color="textMuted" numberOfLines={lines} style={{ fontSize: 14, lineHeight: 19 }}>{sub}</Txt> : sub}
        {meta}
      </View>
      {isOn !== undefined ? <Knob isOn={isOn} /> : (
        <View style={[row, { gap: 4, maxWidth: trailWidth }]}>
          {value === undefined ? null : <Txt v="label" color="textFaint" numberOfLines={1}>{value}</Txt>}
          {trail}
          {chevron ? <Icon name="chevron" size={18} color="textFaint" /> : null}
        </View>
      )}
    </Pressable>
  );
};
/** Two or three choices side by side. */
export const Segment = <T extends string>({ options, value, onChange }: { options: { value: T; title: string; disabled?: boolean }[]; value: T; onChange: (value: T) => void }) => {
  const { c, r } = useTheme();
  const fill = useFill();
  return (
    <View accessibilityRole="tablist" style={[row, { backgroundColor: fill, borderRadius: r.pill, padding: 3 }]}>
      {options.map((option) => (
        <Pressable key={option.value} onPress={() => onChange(option.value)} disabled={option.disabled} accessibilityRole="tab" accessibilityLabel={option.title} accessibilityState={{ selected: option.value === value, disabled: option.disabled }}
          style={{ flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: r.pill, backgroundColor: option.value === value ? c.mark : "transparent", opacity: option.disabled === true ? 0.45 : 1 }}>
          <Txt v="label" weight="600" color={option.value === value ? "markText" : "text"}>{option.title}</Txt>
        </Pressable>
      ))}
    </View>
  );
};

/** A line that says how something is going: a spinner or an icon, the words and at most one link. */
export const Status = ({ icon, color, text, action, onAction }: { icon?: IconName; color: ColorName; text: string; action?: string; onAction?: () => void }) => {
  const { c } = useTheme();
  return (
    <View style={[row, { gap: 8, minHeight: 28 }]} accessibilityLiveRegion="polite">
      {icon === undefined ? <ActivityIndicator size="small" color={c[color]} /> : <Icon name={icon} size={18} color={color} />}
      <Txt v="label" color={color} style={{ flex: 1 }}>{text}</Txt>
      {action === undefined ? null : <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button"><Txt v="label" weight="600" color="accent">{action}</Txt></Pressable>}
    </View>
  );
};

/** A calm explanation with an icon: where the key lives, why a model is weak. */
export const Safe = ({ icon, title }: { icon: IconName; title: string }) => {
  const { c, r } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: r.md, backgroundColor: c.accentSoft }}>
      <Icon name={icon} />
      <Txt weight="600" style={{ flex: 1 }}>{title}</Txt>
    </View>
  );
};

export const Tint = ({ icon, color, size = 24 }: { icon: IconName; color: string; size?: number }) => {
  return <Icon name={icon} size={size} paint={labelColor(color, useTheme())} />;
};
export const Time = ({ children, color = "text" }: { children: string; color?: ColorName }) => <Txt weight="600" color={color} tabular style={{ fontSize: 15, lineHeight: 20 }}>{children}</Txt>;

/** `first` stands right under the title of the page. */
export const Section = ({ title, note, action, onAction, first = false }: { title: string; note?: string; action?: string; onAction?: () => void; first?: boolean }) => (
  <View style={[row, { justifyContent: "space-between", alignItems: "baseline", paddingHorizontal: 16, paddingTop: first ? 12 : 28, paddingBottom: 8, gap: 12 }]}>
    <Txt v="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</Txt>
    {note === undefined ? null : <Txt v="label" color="textMuted" tabular>{note}</Txt>}
    {action === undefined ? null : <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button"><Txt v="label" weight="600" color="accent">{action}</Txt></Pressable>}
  </View>
);

export const TopBar = ({ title, lead, back, close, right, onBack, big = false }: { title?: string; /** Before the name: the icon of a folder. */ lead?: ReactNode; big?: boolean; back?: boolean; close?: boolean; right?: ReactNode; onBack?: () => void }) => {
  const { t } = useI18n();
  const isSub = back === true || close === true;
  // A screen opened by a link has nothing behind it, so "back" leads home.
  const leave = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")));
  return (
    <View style={[row, { minHeight: 52, gap: 6, paddingTop: 4, paddingBottom: 8, paddingLeft: isSub ? 8 : 16, paddingRight: 10 }]}>
      {isSub ? <IconButton icon={close === true ? "x" : "back"} label={t(close === true ? "close" : "back")} onPress={leave} /> : null}
      {lead}
      {title === undefined ? <View style={{ flex: 1 }} /> : <Txt v={isSub && !big ? "heading" : "title"} numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>}
      {right}
    </View>
  );
};

export const Banner = ({ icon, title, text, action, onAction, second, onSecond }: { icon: IconName; title: string; text?: string; action?: string; onAction?: () => void; second?: string; onSecond?: () => void }) => {
  const { c, r } = useTheme();
  return (
    <View style={{ gap: 10, marginHorizontal: 16, marginBottom: 10, paddingVertical: 10, paddingLeft: 14, paddingRight: 10, minHeight: 56, justifyContent: "center", borderRadius: r.lg, backgroundColor: c.accentSoft }}>
      <View style={[row, { gap: 12 }]}>
        <Icon name={icon} />
        <View style={{ flex: 1 }}>
          <Txt weight="600" style={{ lineHeight: 20 }}>{title}</Txt>
          {text === undefined ? null : <Txt v="caption">{text}</Txt>}
        </View>
        {action === undefined || second !== undefined ? null : <Mini solid title={action} onPress={() => onAction?.()} />}
      </View>
      {action === undefined || second === undefined ? null : (
        // Two answers need their own line: squeezed next to the text they break it into a column of words.
        <View style={[row, { gap: 8 }]}>
          <Mini title={action} solid onPress={() => onAction?.()} style={{ flex: 1, minHeight: 44 }} />
          <Mini title={second} onPress={() => onSecond?.()} style={{ flex: 1, minHeight: 44 }} back="transparent" />
        </View>
      )}
    </View>
  );
};

/** Small empty lists and problems: what it is and one button. The slime is not here on purpose. */
export const Empty = ({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) => (
  <View style={{ alignItems: "center", paddingHorizontal: 32, paddingVertical: 32, gap: 6 }}>
    <Txt v="heading" center accessibilityRole="header">{title}</Txt>
    {text === undefined ? null : <Txt color="textMuted" center>{text}</Txt>}
    {action === undefined || onAction === undefined ? null : <Button slim title={action} onPress={onAction} style={{ marginTop: 10 }} />}
  </View>
);

export const Field = ({ icon, style, error, multiline, ...rest }: Omit<TextInputProps, "style"> & { icon?: IconName; error?: string; style?: StyleProp<ViewStyle> }) => {
  const theme = useTheme();
  const { c, r } = theme;
  const fill = useFill();
  const Input = multiline === true ? LinesInput : TextInput;
  // An empty field of several lines already adds the placeholder to its name; ours would make iOS say it twice.
  return (
    <View style={style}>
      <View style={[row, { gap: 8, minHeight: 46, paddingHorizontal: 14, borderRadius: r.md, backgroundColor: fill, borderWidth: 1.5, borderColor: error === undefined ? "transparent" : c.danger }]}>
        {icon === undefined ? null : <Icon name={icon} size={20} color="textMuted" />}
        <Input
          accessibilityLabel={multiline === true && rest.value === "" ? undefined : rest.placeholder} {...rest} placeholderTextColor={c.textFaint} selectionColor={c.accent} keyboardAppearance={theme.dark ? "dark" : "light"} maxFontSizeMultiplier={1.6}
          style={[textStyle(theme, "body"), { flex: 1, color: c.text, lineHeight: undefined, paddingVertical: 10 }, multiline === true && rest.submitBehavior !== "blurAndSubmit" && { minHeight: 120, textAlignVertical: "top" }]}
        />
      </View>
      {error === undefined ? null : <Txt v="caption" color="danger" style={{ marginTop: 4 }}>{error}</Txt>}
    </View>
  );
};
export const Note = ({ children }: { children: string }) => <Txt v="caption" color="textMuted" style={{ paddingHorizontal: 16, paddingTop: 8 }}>{children}</Txt>;

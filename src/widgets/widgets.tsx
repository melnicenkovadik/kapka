import { Gauge, HStack, Image, Link, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import { accessibilityLabel, background, containerBackground, font, foregroundStyle, frame, gaugeStyle, lineLimit, minimumScaleFactor, padding, resizable, shapes, tint, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

type WidgetColors = { bg: string; surface: string; text: string; muted: string; accent: string; onAccent: string; record: string };
/** Ready-made strings and colours: the widget runs outside the app, without translations, theme or database. */
export type KapkaWidgetProps = {
  slime: string; level: string; levelNumber: string; levelWord: string; progress: number;
  nextLabel: string; nextTitle: string; nextTime: string; nextUrl: string;
  voice: string; text: string; light: WidgetColors; dark: WidgetColors;
};

const HomeWidget = (props: Partial<KapkaWidgetProps>, environment: WidgetEnvironment) => {
  "widget";
  const isTinted = environment.widgetRenderingMode === "accented";
  const c = (environment.colorScheme === "dark" ? props.dark : props.light)
    ?? { bg: "#E6EFDF", surface: "#F8FBF4", text: "#14261A", muted: "#3E5344", accent: "#1D6440", onAccent: "#FFFFFF", record: "#C2255C" };
  const ink = isTinted ? "#FFFFFF" : c.text;
  const muted = isTinted ? "#FFFFFFB0" : c.muted;
  const title = props.nextTitle ?? "";
  const button = (icon: "mic.fill" | "pencil", label: string, url: string, fill: string, color: string, height = 44) => (
    <Link destination={url}>
      <ZStack modifiers={[frame({ maxWidth: Infinity, minHeight: height, maxHeight: height }), background(isTinted ? "#FFFFFF30" : fill, shapes.roundedRectangle({ cornerRadius: 22 }))]}>
        <Image systemName={icon} modifiers={[font({ size: 19, weight: "semibold" }), foregroundStyle(isTinted ? "#FFFFFF" : color), accessibilityLabel(label)]} />
      </ZStack>
    </Link>
  );
  const slime = props.slime === undefined || props.slime === "" ? null : <Image uiImage={props.slime} modifiers={[resizable(), frame({ width: 66, height: 66 })]} />;
  if (environment.widgetFamily === "systemSmall") {
    // A small widget is one button for iOS, so all of it records.
    return (
      <VStack alignment="leading" spacing={8} modifiers={[containerBackground(isTinted ? "#00000000" : c.bg, "widget"), widgetURL("kapka://capture/voice")]}>
        <HStack spacing={4}>
          {slime}
          <Spacer />
          {/* WHY two lines: beside the slime "24 рівень" does not fit in one. */}
          <VStack alignment="trailing" spacing={0}>
            <Text modifiers={[font({ size: 28, weight: "bold" }), foregroundStyle(ink), lineLimit(1)]}>{props.levelNumber ?? ""}</Text>
            <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(muted), lineLimit(1), minimumScaleFactor(0.7)]}>{props.levelWord ?? ""}</Text>
          </VStack>
        </HStack>
        <Spacer />
        <ZStack modifiers={[frame({ maxWidth: Infinity, minHeight: 56, maxHeight: 56 }), background(isTinted ? "#FFFFFF30" : c.record, shapes.roundedRectangle({ cornerRadius: 28 }))]}>
          <Image systemName="mic.fill" modifiers={[font({ size: 24, weight: "semibold" }), foregroundStyle(isTinted ? "#FFFFFF" : c.onAccent), accessibilityLabel(props.voice ?? "Kapka")]} />
        </ZStack>
      </VStack>
    );
  }
  return (
    <HStack spacing={14} modifiers={[containerBackground(isTinted ? "#00000000" : c.bg, "widget")]}>
      <Link destination={props.nextUrl ?? "kapka://planner/today"}>
        <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "leading" })]}>
          <HStack spacing={6}>
            {slime}
            <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(muted)]}>{props.level ?? "Kapka"}</Text>
          </HStack>
          <Spacer />
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(isTinted ? "#FFFFFF" : c.accent), lineLimit(1)]}>{props.nextTime ?? ""}</Text>
          <Text modifiers={[font({ size: 16, weight: "semibold" }), foregroundStyle(ink), lineLimit(2)]}>{title === "" ? (props.nextLabel ?? "") : title}</Text>
        </VStack>
      </Link>
      <VStack spacing={8} modifiers={[frame({ width: 96 })]}>
        {button("mic.fill", props.voice ?? "Kapka", "kapka://capture/voice", c.record, c.onAccent, 72)}
        {button("pencil", props.text ?? "Kapka", "kapka://capture/text", c.surface, c.text)}
      </VStack>
    </HStack>
  );
};

const LockWidget = (props: Partial<KapkaWidgetProps>, environment: WidgetEnvironment) => {
  "widget";
  const open = widgetURL("kapka://capture/voice");
  if (environment.widgetFamily === "accessoryInline") return <Text modifiers={[open]}>{props.voice ?? "Kapka"}</Text>;
  if (environment.widgetFamily === "accessoryRectangular") {
    const title = props.nextTitle ?? "";
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground("#00000000", "widget"), frame({ maxWidth: Infinity, alignment: "leading" }), widgetURL(props.nextUrl ?? "kapka://planner/today")]}>
        {title === "" ? null : <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1)]}>{props.nextTime ?? ""}</Text>}
        <Text modifiers={[font({ size: 15 }), lineLimit(2)]}>{title === "" ? (props.nextLabel ?? "Kapka") : title}</Text>
      </VStack>
    );
  }
  return (
    <ZStack modifiers={[containerBackground("#00000000", "widget"), open]}>
      <Gauge value={props.progress ?? 0} modifiers={[gaugeStyle("circularCapacity"), tint("#FFFFFF"), padding({ all: 1 })]} />
      <Image systemName="mic.fill" modifiers={[font({ size: 20, weight: "semibold" })]} />
    </ZStack>
  );
};

export const homeWidget = createWidget<KapkaWidgetProps>("KapkaWidget", HomeWidget);
export const lockWidget = createWidget<KapkaWidgetProps>("KapkaCaptureWidget", LockWidget);

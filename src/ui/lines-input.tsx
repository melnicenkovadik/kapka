import { useEffect, useState, type Ref } from "react";
import { TextInput, type TextInputProps } from "react-native";

/**
 * A field of several lines that is as high as its text. Every such field of the app is this one.
 * WHY: React Native 0.86 measures a text that the app itself has changed by the old one (`BaseTextInputShadowNode`: `measureContent` runs before `updateStateIfNeeded`),
 * so a title that AI made longer lost its second line. Any prop that changes measures again; this one does nothing on iOS.
 */
export const LinesInput = ({ value, ...rest }: Omit<TextInputProps, "multiline" | "collapsable"> & { ref?: Ref<TextInput> }) => {
  const [measured, setMeasured] = useState(value);
  useEffect(() => { const frame = requestAnimationFrame(() => setMeasured(value)); return () => cancelAnimationFrame(frame); }, [value]);
  return <TextInput {...rest} value={value} multiline collapsable={measured !== value} />;
};

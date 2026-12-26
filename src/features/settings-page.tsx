import type { PropsWithChildren, ReactNode } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBarInset } from "./bars";
import { Badge, List, Radio, Row, Screen, TopBar } from "@/ui/kit";

/** `tab` is the page of the bar itself, the others open over it. */
export const SettingsPage = ({ title, right, tab = false, children }: PropsWithChildren<{ title: string; right?: ReactNode; tab?: boolean }>) => {
  const insets = useSafeAreaInsets();
  const barInset = useBarInset();
  return (
    <Screen>
      <TopBar back={!tab} title={title} right={right} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: tab ? barInset : insets.bottom + 32, gap: 4 }}>{children}</ScrollView>
    </Screen>
  );
};

type Option<T extends string> = { value: T; title: string; sub?: string; /** On the right. */ badge?: string; disabled?: boolean };
export const Options = <T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T; onChange: (value: T) => void }) => (
  <List>{options.map((option) => <Row key={option.value} wrap lead={<Radio isOn={option.value === value} />} title={option.title} sub={option.sub} trail={option.badge === undefined ? undefined : <Badge isMine title={option.badge} />} disabled={option.disabled} onPress={() => onChange(option.value)} isChosen={option.value === value} />)}</List>
);

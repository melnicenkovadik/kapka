import { useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { getSettings, updateSettings, useSettings } from "@/db/settings";
import { useI18n } from "@/i18n";
import { appendSpeech } from "@/lib/ask";
import { withoutMarks } from "@/lib/unsure-hours";
import { Chip, Chips, Field, IconButton } from "@/ui/kit";
import { useDictation } from "./use-dictation";

const MAX = 300;
/** A few words about the person, or how to sort the notes, typed or said. Saved as they appear. */
export const AboutField = ({ name = "about", example = "aboutExample" }: { name?: "about" | "sortWishes"; example?: "aboutExample" | "sortWishesExample" }) => {
  const { t } = useI18n();
  const [text, setText] = useState(() => getSettings()[name]);
  const before = useRef(text);
  const change = (value: string) => { setText(value.slice(0, MAX)); updateSettings({ [name]: value.slice(0, MAX) }); };
  const { state, toggle } = useDictation((said) => setText(appendSpeech(before.current, said).slice(0, MAX)), (said) => change(appendSpeech(before.current, withoutMarks(said))));
  return (
    <View style={{ marginHorizontal: 16 }}>
      <Field value={text} onChangeText={change} multiline maxLength={MAX} placeholder={t(example)} editable={state === "off"} />
      <View style={{ position: "absolute", right: 4, bottom: 4 }}>
        {state === "reading" ? <ActivityIndicator style={{ width: 44, height: 44 }} /> : <IconButton icon={state === "on" ? "stop" : "mic"} color={state === "on" ? "record" : "accent"} label={t(state === "on" ? "stop" : "dictate")} onPress={() => { if (state === "off") before.current = text; toggle(); }} />}
      </View>
    </View>
  );
};

const WISHES = ["wishTrips", "fewerFolders", "wishClients"] as const;
/** How to sort the notes. A chip adds its sentence and leaves. */
export const WishField = () => {
  const { t } = useI18n();
  const { sortWishes } = useSettings();
  const [added, setAdded] = useState(0);
  const left = WISHES.map((key) => t(key)).filter((wish) => !sortWishes.toLowerCase().includes(wish.toLowerCase()) && sortWishes.length + wish.length + 3 <= MAX);
  const add = (wish: string) => { const said = sortWishes.trim(); updateSettings({ sortWishes: `${said}${said === "" ? "" : /[.!?]$/.test(said) ? " " : ". "}${wish}.` }); setAdded(added + 1); };
  return (
    <View style={{ gap: 10 }}>
      <AboutField key={added} name="sortWishes" example="sortWishesExample" />
      <Chips wrap>{left.map((wish) => <Chip key={wish} icon="plus" title={wish} onPress={() => add(wish)} />)}</Chips>
    </View>
  );
};

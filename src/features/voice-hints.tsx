import { useEffect, useState } from "react";
import { View } from "react-native";
import { listFolders } from "@/db/folders";
import { useI18n } from "@/i18n";
import { countHint, nextHint } from "@/services/orders";
import { useTheme } from "@/theme/theme";
import { Txt } from "@/ui/text";

type Pair = readonly [string, string];
/** In the language that is spoken, whatever the language of the screens is. All of it works without AI too. */
const EXAMPLES: Record<string, { into: string; pairs: readonly [Pair, Pair, Pair] }> = {
  uk: { into: "Поклади в папку {folder}", pairs: [["Створи папку Подорожі", "Нагадай за годину"], ["Створи папку Подорожі", "Тег відпустка"], ["Щовівторка о сьомій", "Список: молоко, хліб"]] },
  ru: { into: "Положи в папку {folder}", pairs: [["Создай папку Путешествия", "Напомни за час"], ["Создай папку Путешествия", "Тег отпуск"], ["Каждый вторник в семь", "Список: молоко, хлеб"]] },
  en: { into: "Put it into {folder}", pairs: [["Create a folder Travel", "Remind me an hour before"], ["Create a folder Travel", "Tag vacation"], ["Every Tuesday at seven", "List: milk, bread"]] },
};

/** "You can also say": two phrases before the first word, in the first recordings only. */
export const VoiceHints = ({ locale }: { locale: string }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const known = EXAMPLES[locale.slice(0, 2)];
  const [at] = useState(nextHint);
  const [folder] = useState(() => listFolders()[0]?.name);
  const isOn = known !== undefined && at !== null;
  useEffect(() => { if (isOn) countHint(); }, [isOn]);
  if (known === undefined || at === null) return null;
  const pair = known.pairs[at % 3] ?? known.pairs[0];
  const [first, second] = at % 3 === 0 && folder !== undefined ? [known.into.replace("{folder}", () => folder), pair[1]] : pair;
  return (
    <View style={{ gap: 8, paddingTop: 28, alignItems: "flex-start" }}>
      <Txt v="label" color="textMuted">{t("canAlsoSay")}</Txt>
      {[first, second].map((phrase) => <View key={phrase} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: r.md, backgroundColor: c.surfaceAlt }}><Txt>{locale.startsWith("en") ? `“${phrase}”` : `«${phrase}»`}</Txt></View>)}
    </View>
  );
};

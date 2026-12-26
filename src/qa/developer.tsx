import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { Alert } from "react-native";
import { updateSettings, useSettings } from "@/db/settings";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { addDemoData } from "./demo";
import { fillForFilm } from "./film";
import { isQa, isSimulator } from "@/services/speech";
import { store } from "@/services/store";
import { List, Row } from "@/ui/kit";
import { pretendTilt } from "@/ui/slime-motion";
import { showProblem, toast } from "@/ui/toast";

/** Not in src/i18n/strings.ts, which goes to everyone. */
const TEXTS = {
  filming: ["Video shoot", "Режим зйомки"],
  filmingText: ["Speech says the phrase of the App Store video", "Розпізнавання каже фразу з відео для App Store"],
  fillFilm: ["Fill for the shoot", "Залити дані для зйомки"],
  fillFilmText: ["Deletes all notes and plans, adds 50 made-up ones", "Видалить усі нотатки й справи, додасть 50 вигаданих"],
  addDemo: ["Add sample notes", "Додати приклади нотаток"],
  addDemoText: ["12 notes, plans, pictures and a grown slime. Your own notes stay.", "12 нотаток, справи, зображення й підрослий слайм. Ваші нотатки залишаться."],
  demoAdded: ["Notes added", "Додано нотаток"],
  demoSpeechSwitch: ["Demo transcription", "Демонстраційне розпізнавання"],
  demoSpeechText: ["A prepared text instead of real speech. Always on in the simulator.", "Готовий текст замість справжньої мови. У симуляторі ввімкнено завжди."],
  repeatOnboarding: ["Show the first run again", "Показати перший запуск ще раз"],
  storeKind: ["Store", "Магазин"],
  store_test: ["Test", "Тестовий"],
  store_revenuecat: ["RevenueCat", "RevenueCat"],
  pretendTilt: ["Tilt Kapka", "Нахилити Kapka"],
  pretendTiltText: ["Starts in 3 seconds: go back to Home.", "Почнеться за 3 секунди: поверніться на головну."],
} as const;

const Developer = () => {
  const { t, lang } = useI18n();
  const own = (key: keyof typeof TEXTS): string => TEXTS[key][lang === "en" ? 0 : 1];
  const { demoSpeech, filming } = useSettings();
  const [canFilm, setCanFilm] = useState(false);
  useEffect(() => { void isSimulator().then(setCanFilm, showProblem); }, []);
  const film = () => Alert.alert(own("fillFilm"), own("fillFilmText"), [{ text: t("cancel"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: () => toast(`${own("demoAdded")}: ${fillForFilm()}`) }]);
  const fill = () => { addDemoData().then((n) => toast(`${own("demoAdded")}: ${n}`), showProblem); };
  return (
    <SettingsPage title={t("developer")}>
      <List>
        <Row icon="download" wrap title={own("addDemo")} sub={own("addDemoText")} onPress={fill} />
        <Row icon="mic" wrap title={own("demoSpeechSwitch")} sub={own("demoSpeechText")} isOn={demoSpeech} onPress={() => updateSettings({ demoSpeech: !demoSpeech })} />
        {canFilm ? <Row icon="camera" wrap title={own("filming")} sub={own("filmingText")} isOn={filming} onPress={() => updateSettings({ filming: !filming })} /> : null}
        {canFilm ? <Row icon="trash" wrap title={own("fillFilm")} sub={own("fillFilmText")} onPress={film} /> : null}
        <Row icon="face" title={own("repeatOnboarding")} onPress={() => updateSettings({ onboarded: false })} />
        <Row icon="drop" wrap title={own("pretendTilt")} sub={own("pretendTiltText")} onPress={pretendTilt} />
        <Row icon="cart" title={own("storeKind")} value={own(`store_${store.kind}`)} />
      </List>
    </SettingsPage>
  );
};

/** A link opens any page, so the page itself has to know who it is for. */
export const DeveloperOnly = () => {
  const [isOpen, setOpen] = useState<boolean | null>(null);
  useEffect(() => { isQa().then(setOpen, (error: unknown) => { console.warn("developer", error); setOpen(false); }); }, []);
  return isOpen === null ? null : isOpen ? <Developer /> : <Redirect href="/settings" />;
};

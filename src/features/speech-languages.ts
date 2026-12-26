import { kapkaNative } from "@modules/kapka-native";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { useEffect, useState } from "react";

type SpeechLanguage = { id: string; name: string };
/** The ones people here ask for most; everything else the phone offers comes after them. */
export const SPEECH_LANGUAGES: readonly SpeechLanguage[] = [{ id: "uk-UA", name: "Українська" }, { id: "ru-RU", name: "Русский" }, { id: "en-US", name: "English (US)" }, { id: "en-GB", name: "English (UK)" }, { id: "pl-PL", name: "Polski" }, { id: "de-DE", name: "Deutsch" }, { id: "es-ES", name: "Español" }, { id: "fr-FR", name: "Français" }, { id: "it-IT", name: "Italiano" }];

/** Every language calls itself by its own name. */
export const speechLanguageName = (id: string): string => {
  const own = SPEECH_LANGUAGES.find((item) => item.id === id)?.name ?? kapkaNative?.languageName(id, id) ?? id;
  return own.charAt(0).toUpperCase() + own.slice(1);
};

export const useSpeechLanguages = (): readonly SpeechLanguage[] => {
  const [all, setAll] = useState(SPEECH_LANGUAGES);
  useEffect(() => {
    ExpoSpeechRecognitionModule.getSupportedLocales({}).then(({ locales }) => {
      const others = locales.map((id) => id.replace("_", "-")).filter((id) => !SPEECH_LANGUAGES.some((item) => item.id === id)).map((id) => ({ id, name: speechLanguageName(id) }));
      setAll([...SPEECH_LANGUAGES, ...others.sort((a, b) => a.name.localeCompare(b.name))]);
    }, (error: unknown) => console.warn("speech languages", error));
  }, []);
  return all;
};

import { kapkaNative, TranslationView, type TranslationRequest, type TranslationStatus } from "@modules/kapka-native";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSettings } from "@/db/settings";
import { useI18n } from "@/i18n";
import { isLang, LANGS, LANGUAGE_NAMES } from "@/i18n/langs";
import { getLocales } from "expo-localization";
import { activeModel, engineIcon, engineName, nextEngine, problemOf, readySource, type AiProblem } from "@/services/ai";
import { usePro } from "@/services/entitlement";
import { Button, Chip, List, Row, Status } from "@/ui/kit";
import { Icon, Txt } from "@/ui/text";
import { toast } from "@/ui/toast";
import { problemText } from "./ai-problem";
import { Panel } from "./choose-folder";

export type Translation =
  | { status: "loading" | "downloading" | "wifi_required" | "model_needed" | "unavailable" | "error" }
  | { status: "failed"; problem: AiProblem }
  /** `engine` is null when the phone itself translated. */
  | { status: "ready"; text: string; engine: string | null };

const PATIENCE_MS = 25_000;
const short = (code: string): string => code.split(/[-_]/)[0] ?? code;

/** Translates with the phone first. The chosen AI source works only after a tap on its button. `host` must be on the screen. */
export const useTranslation = (text: string) => {
  const { lang } = useI18n();
  const [source] = useState(() => short(kapkaNative?.detectLanguage(text) ?? lang));
  const [target, setTarget] = useState<string>(() => (source !== lang ? lang : (getLocales().find(({ languageCode }) => languageCode !== null && languageCode !== source)?.languageCode ?? (source === "en" ? "uk" : "en"))));
  const [attempt, setAttempt] = useState({ n: 1, byAi: false });
  const [answer, setAnswer] = useState<{ key: string; result: Translation } | null>(null);
  const key = `${source}-${target}-${attempt.n}`;
  const result: Translation = answer?.key === key ? answer.result : { status: "loading" };
  const { status } = result;

  useEffect(() => {
    if (!attempt.byAi) return;
    const controller = new AbortController();
    const done = (value: Translation) => { if (!controller.signal.aborted) setAnswer({ key, result: value }); };
    activeModel().then(async (model) => {
      if (model === null) return done({ status: "unavailable" });
      const said = await model.edit({ text, action: "translate", locale: lang, targetLocale: target }, { signal: controller.signal });
      done({ status: "ready", engine: model.engine, text: said });
    }).catch((error: unknown) => done({ status: "failed", problem: problemOf(error) }));
    return () => controller.abort();
  }, [attempt.byAi, key, lang, target, text]);

  const isWaiting = status === "loading" && !attempt.byAi;
  useEffect(() => {
    if (!isWaiting) return;
    // Where there is no native part nothing will ever answer, so say so at once.
    const timer = setTimeout(() => setAnswer({ key, result: { status: TranslationView === null ? "unavailable" : "error" } }), TranslationView === null ? 0 : PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [isWaiting, key]);

  const request: TranslationRequest = { id: key, source, target, text };
  const host: ReactNode = TranslationView === null || attempt.byAi ? null : (
    <TranslationView request={request} style={{ height: 1, opacity: 0 }} onResult={({ nativeEvent }) => {
      const state: TranslationStatus = nativeEvent.status;
      setAnswer({ key: nativeEvent.id, result: state === "ready" ? { status: "ready", text: nativeEvent.text, engine: null } : { status: state } });
    }} />
  );
  const again = (byAi: boolean) => setAttempt((last) => ({ n: last.n + 1, byAi }));
  return { source, target, result, host, retry: () => again(attempt.byAi), useAi: () => again(true), setTarget: (code: string) => { setTarget(code); setAttempt((last) => ({ n: last.n + 1, byAi: false })); } };
};
type Translating = ReturnType<typeof useTranslation>;

const useLanguageName = () => {
  const { t, lang } = useI18n();
  return (code: string): string => {
    const name = kapkaNative?.languageName(code, lang) ?? (isLang(code) ? LANGUAGE_NAMES[code] : t("phoneLanguage", { code }));
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
};

/** From which language, into which one. */
export const Languages = ({ translation: { source, target, setTarget } }: { translation: Translating }) => {
  const { t } = useI18n();
  const name = useLanguageName();
  const [isOpen, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    kapkaNative?.translationLanguages().then(setCodes, (error: unknown) => console.warn("languages", error));
  }, []);
  const known = [...new Set([...LANGS, ...codes])].filter((code) => short(code) !== source);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Chip title={name(source)} label={`${t("sourceLanguage")}: ${name(source)}`} />
      <Icon name="to" size={16} color="textMuted" />
      <Chip title={name(target)} tail="down" isOn label={`${t("targetLanguage")}: ${name(target)}`} onPress={() => setOpen(true)} />
      <Panel isOpen={isOpen} title={t("targetLanguage")} onClose={() => setOpen(false)}>
        <ScrollView style={{ flexGrow: 0 }}>
          <List>{known.map((code) => <Row key={code} icon="globe" title={name(code)} isChosen={code === target} trail={code === target ? <Icon name="check" size={20} color="accent" /> : undefined} onPress={() => { setTarget(code); setOpen(false); }} />)}</List>
        </ScrollView>
      </Panel>
    </View>
  );
};

/** Who made the translation. */
export const Translator = ({ engine }: { engine: string | null }) => {
  const { t } = useI18n();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon name={engine === null ? "device" : engineIcon(engine)} size={16} color="textMuted" />
      <Txt v="caption" color="textMuted">{engine === null ? t("byPhone") : t("byEngine", { engine: engineName(engine, t) })}</Txt>
    </View>
  );
};

/** Everything that is not a finished translation: what happens now and what the person can do about it. */
export const TranslationProgress = ({ translation: { result, retry, useAi }, onCancel, onLeave }: { translation: Translating; onCancel: () => void; onLeave: () => void }) => {
  const { t } = useI18n();
  const settings = useSettings();
  const isPro = usePro();
  const { status } = result;
  if (status === "ready") return null;
  const engine = nextEngine(settings, isPro);
  const canUseAi = readySource(settings, isPro) !== "rules";
  const choose = () => { onLeave(); router.push("/settings/ai?choose=1"); };
  const ai = <Button slim icon={canUseAi ? engineIcon(engine) : "drop"} title={canUseAi ? t("translateWith", { engine: engineName(engine === "openai" || engine === "anthropic" ? `${engine}/` : engine, t) }) : t("chooseSource")} onPress={canUseAi ? useAi : choose} />;
  const again = <Button slim kind="ghost" icon="refresh" title={t("retry")} onPress={retry} />;
  if (status === "loading") return <Status color="accent" text={t("doing_translate")} action={t("cancel")} onAction={onCancel} />;
  if (status === "downloading") return <Status color="accent" text={t("packLoadingTitle")} action={t("cancel")} onAction={onCancel} />;
  if (status === "model_needed") return <View style={{ gap: 10 }}><Status icon="download" color="text" text={t("packNeeded")} /><Button slim icon="download" title={t("packGet")} onPress={retry} /></View>;
  if (status === "wifi_required") return <View style={{ gap: 10 }}><Status icon="wifi" color="warning" text={t("wifiNeeded")} />{again}</View>;
  if (status === "unavailable") return <View style={{ gap: 10 }}><Status icon="info" color="text" text={t("translateAway")} />{ai}</View>;
  return <View style={{ gap: 10 }}><Status icon="alert" color="danger" text={result.status === "failed" ? problemText(result.problem, t) : t("translateFailed")} />{again}{status === "error" ? ai : null}</View>;
};

export const copyText = (text: string, copied: string): void => { void Clipboard.setStringAsync(text).then(() => toast(copied)); };

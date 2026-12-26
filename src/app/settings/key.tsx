import { getStringAsync } from "expo-clipboard";
import { openBrowserAsync } from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput, View } from "react-native";
import { updateSettings, useSettings } from "@/db/settings";
import { Panel } from "@/features/choose-folder";
import { Consent } from "@/features/consent";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { checkKey, VENDOR_LINKS, VENDOR_MODELS } from "@/kapka-ai";
import { problemOf, type AiProblem } from "@/services/ai";
import { deleteKey, patchKey, readKey, saveKey, SHOWN_VENDORS, VENDOR_NAMES, type KeyVendor } from "@/services/keys";
import { useTheme } from "@/theme/theme";
import { Button, List, Mini, Radio, Row, Safe, Section, Status } from "@/ui/kit";
import { Icon, textStyle, Txt } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

type Draft = { key: string; state: "typing" | "checking" | AiProblem };
const EMPTY: Draft = { key: "", state: "typing" };
/** Shorter than any real key, longer than anything typed by accident. */
const MIN_KEY = 20;

export default function OwnKey() {
  const { aiSource, keyVendor, keys } = useSettings();
  // A key of a hidden vendor, saved by an earlier build, can still be seen and deleted here.
  const vendor = keys[keyVendor] !== undefined ? keyVendor : SHOWN_VENDORS[0];
  const { t } = useI18n();
  return (
    <SettingsPage title={t("source_key")}>
      <VendorKey key={vendor} vendor={vendor} isActive={aiSource === "key" && keyVendor === vendor} />
    </SettingsPage>
  );
}

const VendorKey = ({ vendor, isActive }: { vendor: KeyVendor; isActive: boolean }) => {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const { c, r } = theme;
  const info = useSettings().keys[vendor];
  const name = VENDOR_NAMES[vendor];
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [isReplacing, setReplacing] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const [isPicking, setPicking] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const isEntering = info === undefined || isReplacing;
  const open = (url: string) => () => { openBrowserAsync(url).catch(showProblem); };
  const activate = () => updateSettings({ aiSource: "key", keyVendor: vendor });
  const use = () => (info?.consentAt == null ? setAsking(true) : activate());

  const check = async (raw: string) => {
    const key = raw.trim();
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    setDraft({ key, state: "checking" });
    try {
      const ids = await checkKey({ vendor, key }, { signal: controller.signal });
      await saveKey(vendor, key, "works");
      setModels(ids);
      setDraft(EMPTY);
      setReplacing(false);
      if (info?.consentAt == null) setAsking(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      const problem = problemOf(error);
      // The vendor knows the key, there is just no money behind it: keep it, the person will top up.
      if (problem === "quota") {
        await saveKey(vendor, key, "quota");
        setDraft(EMPTY);
        setReplacing(false);
      } else setDraft({ key, state: problem });
    }
  };
  const start = (key: string) => void check(key).catch(showProblem);
  const cancel = () => {
    abort.current?.abort();
    setDraft(EMPTY);
  };
  const type = (key: string) => {
    // A key arrives whole from the clipboard, nobody types it letter by letter.
    if (key.trim().length - draft.key.length >= MIN_KEY) start(key);
    else setDraft({ key, state: "typing" });
  };
  const paste = () => {
    getStringAsync().then((text) => (text.trim() === "" ? toast(t("emptyClipboard")) : start(text)), showProblem);
  };
  const recheck = () => {
    readKey(vendor).then((key) => (key === null ? deleteKey(vendor) : check(key))).catch(showProblem);
  };
  const remove = () => Alert.alert(t("deleteKeyTitle", { vendor: name }), isActive ? t("deleteKeyText") : undefined, [
    { text: t("cancel"), style: "cancel" },
    { text: t("deleteKey"), style: "destructive", onPress: () => { deleteKey(vendor).then(() => { setModels(null); toast(t("keyDeleted")); }, showProblem); } },
  ]);
  const pickOther = () => {
    setPicking(true);
    if (models !== null) return;
    readKey(vendor).then((key) => (key === null ? [] : checkKey({ vendor, key }))).then(setModels, (error: unknown) => {
      setPicking(false);
      toast(t(`problem_${problemOf(error)}`, { name }));
    });
  };

  const preset = VENDOR_MODELS[vendor][0];
  const chosen = info?.model ?? preset.id;
  const setModel = (model: string) => {
    patchKey(vendor, { model });
    setPicking(false);
  };
  const modelRow = (id: string, sub?: string) => <Row key={id} wrap lead={<Radio isOn={chosen === id} />} title={id} sub={sub} isChosen={chosen === id} onPress={() => setModel(id)} />;

  const { state } = draft;
  const masked = (tail: string) => `••••••••••••${tail}`;
  const isWrong = state === "invalid_key";
  const frame = isEntering
    ? state === "typing" ? c.textFaint : state === "checking" ? c.accent : isWrong ? c.danger : c.warning
    : info.state === "works" ? c.success : info.state === "invalid_key" ? c.danger : c.warning;
  return (
    <>
      <View style={{ paddingHorizontal: 16, gap: 8 }}>
        <Txt v="label" color="textMuted">{t("keyLabel", { vendor: name })}</Txt>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 14, borderRadius: r.md, borderWidth: 1.5, borderColor: frame, backgroundColor: c.surface }}>
            <Icon name="key" size={20} color="textMuted" />
            {isEntering && state !== "checking" ? (
              <TextInput value={draft.key} onChangeText={type} onSubmitEditing={() => { if (draft.key.trim() !== "") start(draft.key); }} secureTextEntry autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="none" returnKeyType="done"
                placeholder={t("pasteKey")} placeholderTextColor={c.textFaint} selectionColor={c.accent} keyboardAppearance={theme.dark ? "dark" : "light"} accessibilityLabel={t("keyLabel", { vendor: name })} style={[textStyle(theme, "body"), { flex: 1, color: c.text, lineHeight: undefined, paddingVertical: 10 }]} />
            ) : <Txt numberOfLines={1} style={{ flex: 1 }}>{masked(isEntering ? draft.key.slice(-4) : info.tail)}</Txt>}
          </View>
          {isEntering && state !== "checking" ? <Mini title={t("paste")} onPress={paste} style={{ minHeight: 50 }} /> : null}
        </View>
        {!isEntering ? (
          info.state === "works" ? <Status icon="check" color="success" text={t("keyWorks")} action={t("replace")} onAction={() => setReplacing(true)} />
            : info.state === "quota" ? <Status icon="alert" color="warning" text={t("keyNoMoney", { vendor: name })} action={t("topUp")} onAction={open(VENDOR_LINKS[vendor].billing)} />
            : info.state === "no_access" ? <Status icon="alert" color="warning" text={t("keyNoAccess")} action={t("retry")} onAction={recheck} />
            : <Status icon="alert" color="danger" text={t("keyWrong", { vendor: name })} action={t("replace")} onAction={() => setReplacing(true)} />
        ) : state === "checking" ? <Status color="accent" text={t("keyChecking")} action={t("cancel")} onAction={cancel} />
          : isWrong ? <Status icon="alert" color="danger" text={t("keyWrong", { vendor: name })} />
          : state !== "typing" ? <Status icon={state === "network" ? "wifi" : "alert"} color="warning" text={t(state === "rate_limit" ? "keyBusy" : "keyUnchecked", { vendor: name })} action={t("retry")} onAction={() => start(draft.key)} />
          : <Pressable onPress={open(VENDOR_LINKS[vendor].keys)} accessibilityRole="link" hitSlop={10} style={{ alignSelf: "flex-start", minHeight: 28, justifyContent: "center" }}><Txt v="label" weight="600" color="accent">{t("keyWhere", { vendor: name })}</Txt></Pressable>}
        {isEntering && state === "typing" && draft.key.trim() !== "" ? <Button slim title={t("checkKey")} onPress={() => start(draft.key)} /> : null}
        {isReplacing && state !== "checking" ? <Button slim kind="ghost" title={t("cancel")} onPress={() => { cancel(); setReplacing(false); }} /> : null}
        {info !== undefined && !isReplacing && info.state === "quota" ? <Button slim kind="ghost" icon="refresh" title={t("retry")} onPress={recheck} /> : null}
      </View>
      {info === undefined || isReplacing ? null : (
        <>
          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            {isActive && info.consentAt !== null ? <Status icon="drop" color="text" text={t("keyInUse")} /> : <Button title={t("useThisKey")} onPress={use} />}
          </View>
          <Section title={t("model")} />
          <List>
            {modelRow(preset.id, t("modelChosen"))}
            {chosen === preset.id ? null : modelRow(chosen)}
            <Row icon="list" title={t("otherModels", { vendor: name })} chevron onPress={pickOther} />
          </List>
        </>
      )}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 14 }}>
        <Safe icon="lock" title={t("keySafe")} />
        {info === undefined ? null : <Button kind="danger" title={t("deleteKey")} onPress={remove} />}
      </View>
      <Consent to={vendor} isOpen={isAsking} onClose={() => setAsking(false)} onAgree={activate} />
      <Panel isOpen={isPicking} title={t("otherModels", { vendor: name })} onClose={() => setPicking(false)}>
        {models === null ? (
          <View style={{ flexDirection: "row", gap: 10, padding: 16 }}><ActivityIndicator color={c.accent} /><Txt color="textMuted">{t("modelsLoading", { vendor: name })}</Txt></View>
        ) : (
          <ScrollView key={lang} style={{ flexGrow: 0 }}><List>{[...new Set([...VENDOR_MODELS[vendor].map((model) => model.id).filter((id) => models.length === 0 || models.includes(id)), ...models])].map((id) => modelRow(id, id === preset.id ? t("modelChosen") : undefined))}</List></ScrollView>
        )}
        <Button kind="ghost" title={t("close")} onPress={() => setPicking(false)} style={{ marginHorizontal: 16 }} />
      </Panel>
    </>
  );
};

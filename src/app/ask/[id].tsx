import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { AccessibilityInfo, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "@/db/client";
import { undoBatch } from "@/db/mirror";
import { getNote, updateNote, type Note } from "@/db/notes";
import { aboutLine, getSettings, useSettings, type Settings } from "@/db/settings";
import { problemFix, problemText } from "@/features/ai-problem";
import { AskField, BusySlime } from "@/features/ask-field";
import { withAi } from "@/features/pro";
import { copyText, Languages, TranslationProgress, Translator, useTranslation } from "@/features/phone-translation";
import { replaceText } from "@/features/replace-text";
import { Options } from "@/features/settings-page";
import { useDictation } from "@/features/use-dictation";
import { speechLocale, useI18n } from "@/i18n";
import { TONES, type EditAction } from "@/kapka-ai";
import { applyEdit, parseTitles, type Range } from "@/lib/ask";
import { toEditor } from "@/lib/checklist";
import type { Offer } from "@/lib/actions";
import { titlesFrom } from "@/lib/heuristic";
import { isMaybeKnown, newPlans } from "@/lib/new-plans";
import { withoutMarks } from "@/lib/unsure-hours";
import { knownPlans } from "@/services/actions";
import { activeModel, engineIcon, engineName, nextEngine, problemOf, readySource, type AiProblem } from "@/services/ai";
import { cancelEdit, editNote, editsOf, repeatEdit, undoEdit, type Done, type EditAsk } from "@/services/edits";
import { usePro } from "@/services/entitlement";
import { hasPhoneModels } from "@/services/phone-fit";
import { addPlans, findPlans } from "@/services/pipeline";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Button, Check, Empty, List, OnSheet, Row, Segment, Status, useFill } from "@/ui/kit";
import { Icon, Txt, type IconName } from "@/ui/text";
import { toast } from "@/ui/toast";

const ACTIONS: readonly { id: Exclude<EditAction, "custom">; icon: IconName; more?: true }[] = [
  { id: "fix", icon: "comb" }, { id: "shorten", icon: "shorter" }, { id: "clarify", icon: "bulb" }, { id: "summarize", icon: "text" }, { id: "checklist", icon: "list" },
  { id: "extract", icon: "bell" }, { id: "translate", icon: "globe", more: true }, { id: "tone", icon: "chat", more: true }, { id: "title", icon: "tag" }, { id: "continue", icon: "to" },
];
/** What the rules and the phone can do honestly on their own. */
type Free = "checklist" | "extract" | "translate" | "title";
const isFree = (action: EditAction): action is Free => action === "checklist" || action === "extract" || action === "translate" || action === "title";
const MAX_TEXT = 20_000;
const TITLES = "Suggest three different titles for the note: each specific, up to 60 characters, in the note's language, no trailing period. One title per line, nothing else.";

/** Lines of the old text under the new one: it is gone from the note, and "Undo" brings all of it back. */
const OLD = 3;

type Answer = { engine: string } & ({ kind: "text"; done: Done } | { kind: "tasks"; items: Offer[] } | { kind: "titles"; titles: string[]; before: string });
type Step = { at: "actions" } | { at: "tone" } | { at: "translate" } | { at: "waiting"; ask: EditAsk } | { at: "result"; ask: EditAsk; answer: Answer } | { at: "error"; ask: EditAsk; problem: AiProblem };
const isNothing = (answer: Answer): boolean => (answer.kind === "tasks" ? answer.items.length === 0 : answer.kind === "titles" ? answer.titles.length === 0 : answer.done.was === answer.done.became);
const nextName = (settings: Settings, hasPro?: boolean): string => { const raw = nextEngine(settings, hasPro); return settings.keyVendor === raw ? `${raw}/` : raw; };

const found = async (note: Note, text: string, action: "extract" | "title", signal: AbortSignal): Promise<Answer> => {
  if (action === "extract") return { kind: "tasks", ...(await findPlans(note, text, signal)) };
  const model = await activeModel();
  const locale = speechLocale();
  const now = new Date();
  const input = { text, locale, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, source: note.source, folders: [] };
  const titles = model === null ? titlesFrom({ ...input, now }) : parseTitles(await model.edit({ text, action: "custom", instruction: TITLES, locale, about: aboutLine() }, { signal }));
  return { engine: model?.engine ?? "heuristic", kind: "titles", before: note.title, titles };
};

export default function AskScreen() {
  const { id, from, to, action } = useLocalSearchParams<{ id: string; from?: string; to?: string; action?: string }>();
  const { t } = useI18n();
  const note = useLive(useCallback(() => getNote(id), [id]));
  // The selection is a place in this text; once the text is another, it means nothing.
  const [opened] = useState(note?.body);
  if (note === null) return <Empty title={t("noteGone")} text={t("noteGoneText")} action={t("close")} onAction={() => router.back()} />;
  const start = Number(from);
  const end = Number(to);
  const selection = note.body === opened && Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= note.body.length ? { from: start, to: end } : null;
  return <OnSheet><Sheet note={note} selection={selection} startWith={action === "translate" ? "translate" : "actions"} /></OnSheet>;
}

const Sheet = ({ note, selection, startWith }: { note: Note; selection: Range | null; startWith: "actions" | "translate" }) => {
  const lang = useI18n();
  const { t, dayTime } = lang;
  const theme = useTheme();
  const { c, r } = theme;
  const fill = useFill();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const isPro = usePro();
  const [scope, setScope] = useState<"all" | "part">(selection === null ? "all" : "part");
  const [step, setStep] = useState<Step>({ at: startWith });
  const [words, setWords] = useState("");
  const [off, setOff] = useState<number[]>([]);
  const abort = useRef<AbortController | null>(null);
  const isGone = useRef(false);
  const after = useRef<View>(null);
  const dictation = useDictation((said) => setWords(withoutMarks(said)));
  useEffect(() => {
    isGone.current = false;
    return () => { isGone.current = true; abort.current?.abort(); };
  }, []);

  const range = scope === "part" && selection !== null ? selection : { from: 0, to: note.body.length };
  const text = note.body.slice(range.from, range.to);
  const isEmpty = text.trim() === "";
  const isTooLong = text.length > MAX_TEXT;
  const hasAi = readySource(settings, isPro) !== "rules";
  const engine = nextName(settings, isPro);

  const show = (ask: EditAsk, answer: Answer) => {
    setStep({ at: "result", ask, answer });
    AccessibilityInfo.announceForAccessibility(t("resultReady"));
    requestAnimationFrame(() => { if (after.current !== null) AccessibilityInfo.sendAccessibilityEvent(after.current, "focus"); });
  };
  /** The text is changed at once; a sheet that was closed meanwhile leaves the result in the note, with Undo. */
  const takeBack = () => { if (!undoEdit(note.id)) toast(t("laterKept")); };
  const rewrite = async (ask: EditAsk, edit: () => Promise<Done | null>) => {
    const { id } = note;
    // Not `engine`: right after Pro is bought this still runs with what the sheet knew before.
    const by = ask.action === "checklist" ? "heuristic" : nextName(getSettings());
    const done = await edit();
    if (done !== null) return isGone.current ? toast(t("noteChanged"), t("undo"), takeBack) : show(ask, { engine: by, kind: "text", done });
    const { work } = editsOf(id);
    if (work?.at !== "failed" || isGone.current) return;
    cancelEdit(id);
    setStep({ at: "error", ask, problem: work.problem });
  };
  const find = async (ask: EditAsk, action: "extract" | "title") => {
    const controller = new AbortController();
    abort.current = controller;
    setOff([]);
    try {
      const answer = await found(note, text, action, controller.signal);
      if (controller.signal.aborted) return;
      if (answer.kind === "tasks") {
        // Sorting has usually found the same plans already; those start unticked, so "Add" makes no doubles.
        const known = knownPlans(note.id);
        const fresh = newPlans(answer.items, known).filter((item) => !isMaybeKnown(item, known));
        setOff(answer.items.flatMap((item, index) => (fresh.includes(item) ? [] : [index])));
      }
      if (answer.kind === "titles" && answer.titles[0] !== undefined) updateNote(note.id, { title: answer.titles[0] });
      show(ask, answer);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn("ask", action, error);
      setStep({ at: "error", ask, problem: problemOf(error) });
    }
  };
  const start = (ask: EditAsk) => {
    setStep({ at: "waiting", ask });
    if (ask.action === "extract" || ask.action === "title") void find(ask, ask.action);
    else void rewrite(ask, () => editNote(note.id, ask, range));
  };
  const run = (ask: EditAsk) => (isFree(ask.action) ? start(ask) : withAi(`act_${ask.action}`, () => start(ask))());
  const cancel = () => {
    abort.current?.abort();
    cancelEdit(note.id);
    setStep({ at: "actions" });
  };
  const choose = (action: Exclude<EditAction, "custom">) => {
    tap();
    if (action === "translate") setStep({ at: "translate" });
    else if (action === "tone") withAi("act_tone", () => setStep({ at: "tone" }))();
    else run({ action });
  };
  const goToSources = () => { router.back(); router.push("/settings/ai"); };
  const send = () => { if (words.trim() !== "") run({ action: "custom", instruction: words.trim() }); };

  const acceptTranslation = (translated: string, of: string) => {
    router.back();
    if (of !== text) toast(t("textMoved"));
    else replaceText(note.id, note.body, applyEdit(note.body, range, "translate", translated), t("noteChanged"));
  };
  const addTasks = (items: Offer[]) => {
    const { batchId, added } = addPlans(note.id, items);
    router.back();
    if (batchId === null) toast(t("alreadyInNote"));
    else toast(t("tasksAdded", { n: added }), t("undo"), () => { if (undoBatch(batchId).left > 0) toast(t("undonePart")); });
  };
  const undo = (answer: Answer) => {
    if (answer.kind === "titles") updateNote(note.id, { title: answer.before });
    else if (answer.kind === "text") takeBack();
    setStep({ at: "actions" });
  };
  const again = (ask: EditAsk, answer: Answer) => {
    if (answer.kind === "titles") updateNote(note.id, { title: answer.before });
    if (answer.kind !== "text") return start(ask);
    setStep({ at: "waiting", ask });
    void rewrite(ask, () => repeatEdit(note.id, ask));
  };
  const flip = (index: number) => setOff((list) => (list.includes(index) ? list.filter((item) => item !== index) : [...list, index]));

  const by = (name: string) => <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><Icon name={engineIcon(name)} size={16} color="textMuted" /><Txt v="label" color="textMuted">{sentence(engineName(name, t))}</Txt></View>;
  const segment = <Segment value={selection === null ? "all" : scope} onChange={setScope} options={[{ value: "all", title: t("wholeNote") }, { value: "part", title: t("selectedText"), disabled: selection === null }]} />;
  const title = step.at === "waiting" ? t(`doing_${step.ask.action}`) : step.at === "result" || step.at === "error" ? t(`act_${step.ask.action}`) : step.at === "tone" ? t("act_tone") : step.at === "translate" ? t("act_translate") : t("ask");
  const head = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt v="title" accessibilityRole="header">{title}</Txt>
        {step.at === "waiting" ? by(hasAi && step.ask.action !== "checklist" ? engine : "heuristic") : step.at === "result" ? by(step.answer.engine) : null}
      </View>
      {step.at === "waiting" ? <BusySlime /> : null}
    </View>
  );

  if (step.at === "translate") return <TranslateStep text={text} header={head} segment={selection === null ? null : segment} key={scope} onAccept={acceptTranslation} onBack={() => setStep({ at: "actions" })} />;

  if (step.at === "waiting") {
    return (
      <Frame high={300}>
        {head}
        <View style={{ paddingHorizontal: 20, gap: 16 }}>
          <View style={{ gap: 10 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{(["100%", "92%", "60%"] as const).map((width) => <View key={width} style={{ height: 16, width, borderRadius: r.sm, backgroundColor: fill }} />)}</View>
          <Slow key={step.ask.action} />
          <Button kind="ghost" title={t("cancel")} onPress={cancel} />
        </View>
      </Frame>
    );
  }
  if (step.at === "result") {
    const { ask, answer } = step;
    const nothing = isNothing(answer);
    const chosen = answer.kind === "tasks" ? answer.items.filter((_, index) => !off.includes(index)) : [];
    const high = nothing ? 260 : 260 + (answer.kind === "text" ? 122 + Math.min(OLD * 24 + 30, textHeight(answer.done.was)) + textHeight(answer.done.became) : 64 * (answer.kind === "tasks" ? answer.items.length : answer.titles.length));
    const card = { gap: 4, padding: 14, borderRadius: r.md };
    return (
      <Frame high={high}>
        {head}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 8 }}>
          {nothing ? <Txt color="textMuted">{t(answer.kind === "text" ? "sameText" : "noTasksFound")}</Txt> : null}
          {answer.kind === "text" && !nothing ? (
            <>
              <View ref={after} accessible style={[card, { backgroundColor: c.accentSoft }]}><Txt v="label" weight="600">{t("noteChanged")}</Txt><Txt selectable>{toEditor(answer.done.became)}</Txt></View>
              <View style={[card, { backgroundColor: fill }]}><Txt v="label" weight="600" color="textMuted">{t("before")}</Txt><Txt color="textMuted" numberOfLines={OLD}>{toEditor(answer.done.was)}</Txt></View>
            </>
          ) : null}
          {answer.kind === "tasks" ? answer.items.map((item, index) => <Pick key={index} title={item.title} sub={item.dueAt === null ? t("noDate") : [dayTime(item.dueAt, item.allDay), ...(item.repeat === null ? [] : [t(`repeat_${item.repeat}`)])].join(", ")} isOn={!off.includes(index)} onPress={() => flip(index)} />) : null}
          {answer.kind === "titles" ? <View style={{ marginHorizontal: -16 }}><Options value={note.title} onChange={(name) => updateNote(note.id, { title: name })} options={answer.titles.map((name) => ({ value: name, title: name }))} /></View> : null}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 12), gap: 8 }}>
          {nothing || answer.kind === "tasks" ? null : <Button title={t("ready")} onPress={() => router.back()} />}
          {chosen.length === 0 ? null : <Button title={t("add")} onPress={() => addTasks(chosen)} />}
          {nothing || answer.kind === "tasks" ? <Button kind="ghost" title={t("back")} onPress={() => setStep({ at: "actions" })} /> : (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button kind="ghost" icon="undo" title={t("undo")} onPress={() => undo(answer)} style={{ flex: 1 }} />
              {answer.engine === "heuristic" ? null : <Button kind="ghost" icon="refresh" title={t("again")} onPress={() => again(ask, answer)} style={{ flex: 1 }} />}
            </View>
          )}
        </View>
      </Frame>
    );
  }
  if (step.at === "error") {
    const fix = problemFix(step.problem);
    return (
      <Frame high={400}>
        {head}
        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          <Status icon="alert" color="danger" text={problemText(step.problem, t)} />
          {fix === null ? null : <Button title={t(fix.label)} onPress={() => { router.back(); fix.run(); }} />}
          <Button kind={fix === null ? "solid" : "ghost"} icon="refresh" title={t("again")} onPress={() => (scope === "part" && selection === null ? setStep({ at: "actions" }) : run(step.ask))} />
          <Button kind="ghost" icon="drop" title={t("chooseSource")} onPress={goToSources} />
        </View>
      </Frame>
    );
  }
  const isOff = isEmpty || isTooLong;
  return (
    <Frame high={step.at === "tone" ? 400 : 590}>
      {head}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16), gap: 16 }}>
        {step.at === "tone" ? (
          <>
            <View style={{ marginHorizontal: -16 }}><List plain>{TONES.map((tone) => <Row key={tone} title={t(`tone_${tone}`)} onPress={() => run({ action: "tone", tone })} />)}</List></View>
            <Button kind="ghost" title={t("back")} onPress={() => setStep({ at: "actions" })} />
          </>
        ) : (
          <>
            {segment}
            {isOff ? <Status icon="info" color="textMuted" text={t(isEmpty ? "askEmpty" : "askTooLong")} /> : null}
            <AskField value={words} onChange={setWords} onSend={send} dictation={dictation} disabled={isOff} placeholder={t("askPlaceholder")} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {ACTIONS.map(({ id, icon, more }) => {
                const isLocked = hasPhoneModels && !isPro && !hasAi && !isFree(id);
                return (
                  <Pressable key={id} disabled={isOff} onPress={() => choose(id)} accessibilityRole="button" accessibilityLabel={[t(`act_${id}`), ...(isLocked ? [t("factInPro")] : [])].join(", ")} accessibilityState={{ disabled: isOff }}
                    style={(state) => ({ flexBasis: "47%", flexGrow: 1, minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: r.md, backgroundColor: fill, opacity: isOff ? 0.45 : state.pressed ? 0.6 : 1 })}>
                    <Icon name={icon} size={20} color={isLocked ? "textMuted" : "accent"} />
                    <Txt v="label" weight="600" color={isLocked ? "textMuted" : "text"} style={{ flex: 1 }}>{t(`act_${id}`)}</Txt>
                    {isLocked ? <Icon name="lock" size={16} color="textMuted" /> : more === undefined ? null : <Icon name="chevron" size={16} color="textMuted" />}
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>{by(engine)}</View>
              <Pressable onPress={goToSources} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${t("change")}. ${t("aiSource")}`}><Txt v="label" weight="600" color="accent">{t("change")}</Txt></Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </Frame>
  );
};

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The sheet is as high as its content needs; a long result scrolls inside. */
const Frame = ({ high, children }: PropsWithChildren<{ high?: number }>) => {
  const { height, fontScale } = useWindowDimensions();
  const share = high === undefined ? 0.86 : Math.min(0.86, Math.max(0.35, Math.round((high * Math.max(1, fontScale) * 100) / height) / 100));
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: 30, gap: 16 }}>
      <Stack.Screen options={{ sheetAllowedDetents: [share, 1] }} />
      {children}
    </KeyboardAvoidingView>
  );
};
/** About how high a text stands in the sheet. */
const textHeight = (text: string): number => 30 + 24 * text.split("\n").reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 36)), 0);

const Pick = ({ title, sub, isOn, onPress }: { title: string; sub?: string; isOn: boolean; onPress: () => void }) => (
  <View style={{ flexDirection: "row", gap: 12, alignItems: "center", minHeight: 44 }}>
    <Check isOn={isOn} label={sub === undefined ? title : `${title}, ${sub}`} onPress={onPress} />
    <Pressable onPress={onPress} accessible={false} style={{ flex: 1 }}><Txt weight="500" color={isOn ? "text" : "textFaint"}>{title}</Txt>{sub === undefined ? null : <Txt v="label" color="textMuted">{sub}</Txt>}</Pressable>
  </View>
);

/** Appears once the wait gets long. */
const Slow = () => {
  const { t } = useI18n();
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return isShown ? <Txt v="label" accessibilityLiveRegion="polite">{t("stillWorking")}</Txt> : null;
};

const TranslateStep = ({ text: current, header, segment, onAccept, onBack }: { text: string; header: React.ReactNode; segment: React.ReactNode; onAccept: (text: string, of: string) => void; onBack: () => void }) => {
  const [text] = useState(current);
  const { t } = useI18n();
  const { c, r } = useTheme();
  const fill = useFill();
  const insets = useSafeAreaInsets();
  const translation = useTranslation(text);
  const { result } = translation;
  const isReady = result.status === "ready";
  return (
    <Frame>
      {header}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>
        {segment}
        <Languages translation={translation} />
        <TranslationProgress translation={translation} onCancel={onBack} onLeave={() => router.back()} />
        <View style={{ gap: 4, padding: 14, borderRadius: r.md, backgroundColor: fill }}><Txt v="label" weight="600" color="textMuted">{t("before")}</Txt><Txt color="textMuted">{toEditor(text)}</Txt></View>
        {isReady ? <View style={{ gap: 6, padding: 14, borderRadius: r.md, backgroundColor: c.accentSoft }} accessibilityLiveRegion="polite"><Txt v="label" weight="600">{t("after")}</Txt><Txt selectable>{toEditor(result.text)}</Txt></View> : null}
        {isReady ? <Translator engine={result.engine} /> : null}
        {translation.host}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 12), gap: 8 }}>
        {isReady ? <Button title={t("accept")} onPress={() => onAccept(result.text, text)} /> : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {isReady ? <Button slim kind="ghost" title={t("copy")} onPress={() => copyText(result.text, t("copied"))} style={{ flex: 1 }} /> : null}
          <Button slim kind="ghost" title={t(isReady ? "discardResult" : "back")} onPress={onBack} style={{ flex: 1 }} />
        </View>
      </View>
    </Frame>
  );
};

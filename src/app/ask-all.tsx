import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { AccessibilityInfo, Pressable, ScrollView, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "@/db/client";
import { listFolders } from "@/db/folders";
import { getNote, listTags, type Note } from "@/db/notes";
import { effectiveTime, isPast, listOpen } from "@/db/reminders";
import { useSettings } from "@/db/settings";
import { problemFix, problemText } from "@/features/ai-problem";
import { AskField, BusySlime } from "@/features/ask-field";
import { Consent } from "@/features/consent";
import { DownloadStrip } from "@/features/home-cards";
import { noteTitle, SOURCE_ICON } from "@/features/note-row";
import { openPrices } from "@/features/pro";
import { useDictation } from "@/features/use-dictation";
import { useStore } from "@/features/use-store";
import { speechLocale, useI18n, type I18n, type PlainKey } from "@/i18n";
import type { Action } from "@/lib/actions";
import { answered, DAYS_OFFERED, languageOf, type Proposal, type Unclear, type Wish } from "@/lib/ask-all";
import { plainText } from "@/lib/checklist";
import { startOfDay } from "@/lib/dates";
import { foreignOf } from "@/lib/languages/gloss";
import { TRIAL_DAYS } from "@/lib/plans";
import { withoutMarks } from "@/lib/unsure-hours";
import { brokenEngine, engineName, problemOf, type AiProblem } from "@/services/ai";
import { applyAsk, askEngine, canAskAll, canSearchFor, hasChanges, isKeyAgreed, keepRequest, keptRequest, lookThrough, mayChange, undoAsk, useKeyAgreed, withoutGone, type Applied, type Found } from "@/services/ask-all";
import { usePro } from "@/services/entitlement";
import { hasPhoneModels } from "@/services/phone-fit";
import { bestModel, isModelComing, tidyModel, turnOnPhoneAi, usePhoneModels } from "@/services/phone-models";
import { cheer, tap } from "@/services/plans";
import { useProgress } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { Bar, Button, Check, Chip, Chips, List, Row, Screen, Section, Status, TopBar } from "@/ui/kit";
import { Slime } from "@/ui/slime";
import { Marked, Txt } from "@/ui/text";
import { toast } from "@/ui/toast";

type Change = Extract<Proposal, { kind: "change" }>;
/** `request` is what the person said first: it tells the language. `shown` has the answer to a question of Kapka too. */
type Asked = { request: string; shown: string; known?: Wish };
type Seen = { at: "found"; found: Found; /** Questions of Kapka in a row. */ questions: number; /** The search goes on under the list. */ isGoing: boolean };
type Step =
  | { at: "empty" } | { at: "needs" } | { at: "looking"; found: Found | null } | Seen
  | { at: "done"; applied: Applied; isTrash: boolean } | { at: "problem"; problem: AiProblem; /** Where the search stopped, when it had begun. */ found: Found | null };
/** How many rows the answer has. */
const sizeOf = (proposal: Proposal): number => (proposal.kind === "find" ? proposal.noteIds.length + proposal.maybeIds.length : proposal.kind === "change" ? proposal.rows.length + proposal.maybe.length : 0);
type Need = "consent" | "pro" | "coming" | "source";

/** What is missing before a request can start; null when nothing is. */
const useNeed = (): Need | null => {
  const settings = useSettings();
  const isPro = usePro();
  const isAgreed = useKeyAgreed();
  usePhoneModels();
  const engine = askEngine(settings, isPro);
  if (engine !== null) return engine === "key" && !isAgreed ? "consent" : null;
  if (!hasPhoneModels) return "source";
  return !isPro ? "pro" : isModelComing() ? "coming" : "source";
};

export default function AskAll() {
  const lang = useI18n();
  const { t } = lang;
  const { c, r } = useTheme();
  const insets = useSafeAreaInsets();
  const { text } = useLocalSearchParams<{ text?: string }>();
  const settings = useSettings();
  const need = useNeed();
  const [words, setWords] = useState(() => text ?? keptRequest());
  const [asked, setAsked] = useState<Asked | null>(null);
  const [step, setStep] = useState<Step>({ at: "empty" });
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Rows that were on the screen already: what the person has unticked stays unticked. */
  const offered = useRef<ReadonlySet<string>>(new Set());
  const abort = useRef<AbortController | null>(null);
  const waits = useRef("");
  const dictation = useDictation((said) => setWords(withoutMarks(said)));
  useEffect(() => {
    keepRequest("");
    // A closed page stops the work. A request that waits for the model waits in the field.
    return () => { abort.current?.abort(); if (waits.current !== "") keepRequest(waits.current); };
  }, []);
  useEffect(() => { waits.current = step.at === "needs" ? asked?.request ?? "" : ""; }, [step, asked]);

  const tick = ({ proposal }: Found) => {
    if (proposal.kind !== "change") return;
    const old = offered.current;
    const fresh = proposal.rows.map(({ noteId }) => noteId).filter((id) => !old.has(id));
    offered.current = new Set([...old, ...[...proposal.rows, ...proposal.maybe].map(({ noteId }) => noteId)]);
    if (fresh.length > 0) setPicked((now) => new Set([...now, ...fresh]));
  };
  const run = async (from: Parameters<typeof lookThrough>[0], questions: number, before: Found | null = null) => {
    abort.current?.abort();
    const mine = new AbortController();
    abort.current = mine;
    const show = (found: Found) => {
      tick(found);
      setStep(sizeOf(found.proposal) === 0 ? { at: "looking", found } : { at: "found", found, questions: 0, isGoing: true });
    };
    if (before === null) { offered.current = new Set(); setPicked(new Set()); setStep({ at: "looking", found: null }); }
    else show(before);
    try {
      const found = await lookThrough(from, mine.signal, (part) => { if (!mine.signal.aborted) show(part); });
      if (mine.signal.aborted) return;
      tick(found);
      // With something found the list stays, and "Look further" goes on from there.
      if (found.problem !== undefined && sizeOf(withoutGone(found.proposal)) === 0) return setStep({ at: "problem", problem: found.problem, found });
      if (found.problem !== undefined) toast(problemText(found.problem, t));
      setStep({ at: "found", found, questions: found.proposal.kind === "ask" ? questions + 1 : 0, isGoing: false });
    } catch (error) {
      if (mine.signal.aborted) return;
      console.warn("ask all", error);
      setStep({ at: "problem", problem: problemOf(error), found: null });
    }
  };
  const start = (next: Asked, questions = 0) => {
    setAsked(next);
    setWords("");
    // Nothing is sold for a request that would not be answered then either.
    if (need === null || (canAskAll(settings) && !canSearchFor(next.request))) void run(next, questions);
    else setStep({ at: "needs" });
  };
  // Pro is bought, the model is here, the consent is given: it starts by itself.
  const isWaiting = step.at === "needs";
  const goOn = useRef(() => undefined as void);
  useEffect(() => { goOn.current = () => { if (asked !== null) void run(asked, 0); }; });
  useEffect(() => {
    if (!isWaiting) return;
    if (need === null) goOn.current();
    else if (need === "source" && brokenEngine() === null && bestModel() !== null) turnOnPhoneAi();
  }, [isWaiting, need]);

  const send = (said = words) => {
    const next = said.trim();
    if (next === "") return;
    tap();
    const question = step.at === "found" && step.found.proposal.kind === "ask" ? step : null;
    const { wish = null, proposal = null } = question?.found ?? {};
    const known = asked === null || wish === null || proposal?.kind !== "ask" ? null : answered(next, proposal, wish, new Date(), languageOf(asked.request, speechLocale()));
    if (known !== null && asked !== null) start({ request: asked.request, shown: `${asked.shown}, ${next}`, known }, question?.questions);
    else start({ request: next, shown: next }, question?.questions);
  };
  const stop = () => {
    abort.current?.abort();
    // What is found stays, and "Look further" goes on from there.
    if ((step.at === "looking" || (step.at === "found" && step.isGoing)) && step.found !== null) return setStep({ at: "found", found: step.found, questions: 0, isGoing: false });
    setStep({ at: "empty" });
    setWords(asked?.request ?? "");
    setAsked(null);
  };
  const flip = (id: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const apply = (change: Change, found: Found) => {
    if (found.search === null) return;
    const applied = applyAsk(change, picked, found.search);
    if (applied.batchId !== null) cheer();
    setStep({ at: "done", applied, isTrash: change.does === "trash" });
    AccessibilityInfo.announceForAccessibility(doneText(applied, lang));
  };
  const undo = (batchId: string) => {
    toast(t(undoAsk(batchId).left > 0 ? "undonePart" : "undoneAll"));
    stop();
  };

  const change = step.at === "found" && step.found.proposal.kind === "change" ? step.found.proposal : null;
  const count = change === null ? 0 : [...change.rows, ...change.maybe].filter(({ noteId }) => picked.has(noteId)).length;
  const isRename = change?.does === "rename_folder";
  const isGoing = step.at === "looking" || (step.at === "found" && step.isGoing);
  const button = change === null || isGoing || (count === 0 && !isRename) ? null : (
    <Button kind={change.does === "trash" ? "danger" : "solid"} title={isRename ? t("rename") : change.does === "trash" ? t("askTrashButton", { n: count }) : change.does === "tag" ? t("askTagButton", { n: count }) : t("askChangeButton", { n: count })}
      onPress={() => { if (step.at === "found") apply(change, step.found); }} />
  );
  const isQuestion = step.at === "found" && step.found.proposal.kind === "ask";
  return (
    <Screen>
      <TopBar close title={t("askAll")} />
      {isGoing ? <Awake /> : null}
      {settings.aiSource === "key" && askEngine(settings) === "key" ? <Txt v="label" color="textMuted" style={{ paddingHorizontal: 60, marginTop: -10, paddingBottom: 6 }}>{engineName(settings.keyVendor, t)}</Txt> : null}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ flexGrow: 1, paddingBottom: 16 }}>
          {asked === null ? null : (
            <View style={{ alignSelf: "flex-end", maxWidth: "85%", marginHorizontal: 16, marginTop: 8, marginBottom: 12, paddingVertical: 10, paddingHorizontal: 16, borderRadius: r.lg, backgroundColor: c.accentSoft }}><Txt>{asked.shown}</Txt></View>
          )}
          {step.at === "empty" ? <Examples onPick={setWords} />
            : step.at === "needs" ? <Needs need={need} onCancel={stop} />
            : step.at === "looking" ? <Looking found={step.found} onStop={stop} />
            : step.at === "problem" ? <Problem problem={step.problem} onAgain={() => { if (step.found?.search != null) void run({ search: step.found.search }, 0, step.found); else if (asked !== null) start(asked); }} />
            : step.at === "done" ? <Done applied={step.applied} isTrash={step.isTrash} onUndo={undo} />
            : step.found.proposal.kind === "ask" ? <Question why={step.found.proposal.why} wish={step.found.wish} isLast={step.questions > 1} onAnswer={send} onExample={setWords} onKnown={(known, answer) => { if (asked !== null) start({ request: asked.request, shown: `${asked.shown}, ${answer.charAt(0).toLowerCase()}${answer.slice(1)}`, known }, step.questions); }} />
            : <Answer found={step.found} picked={picked} onFlip={flip} onFolder={(isOn) => setPicked(new Set(isOn && change !== null ? change.rows.map(({ noteId }) => noteId) : []))} isGoing={step.isGoing} onStop={stop} onFurther={(search) => void run({ search }, 0, step.found)} />}
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), gap: 10 }}>
          {button}
          <AskField value={words} onChange={setWords} onSend={() => send()} dictation={dictation} placeholder={t(isQuestion ? "askOrSay" : hasChanges ? "askAllHint" : "askFindHint")} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const Middle = ({ children }: PropsWithChildren) => <View style={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingVertical: 12, gap: 12 }}>{children}</View>;
const Kapka = ({ mood = "happy", size = 200 }: { mood?: "happy" | "proud"; size?: number }) => <Slime level={useProgress().level} mood={mood} size={size} />;

const hasLate = (): boolean => { const now = Date.now(); return listOpen().some((plan) => !isPast(plan, now) && (effectiveTime(plan) ?? Infinity) < (plan.allDay ? startOfDay(new Date()).getTime() : now)); };
const Examples = ({ onPick }: { onPick: (text: string) => void }) => {
  const { t } = useI18n();
  const settings = useSettings();
  const isLate = useLive(hasLate);
  // Where Kapka only searches, it offers only that. Before there is a model, it is the one that would come.
  const canChange = askEngine(settings) === null ? hasChanges && tidyModel !== null : mayChange(settings);
  const keys: PlainKey[] = [...(canChange ? ["askExampleFolder" as const, ...(isLate ? ["askExampleMove" as const] : []), "askExampleTag" as const] : []), "askExampleFind"];
  return (
    <Middle>
      <Kapka />
      <View style={{ alignSelf: "stretch", gap: 8 }}>{keys.map((key) => <Button key={key} slim kind="ghost" title={t(key)} onPress={() => onPick(t(key))} />)}</View>
    </Middle>
  );
};

/** A dark screen stops the model, and a search may last for minutes. */
const Awake = () => { useKeepAwake(); return null; };

const Looking = ({ found, onStop }: { found: Found | null; onStop: () => void }) => {
  const { t } = useI18n();
  const { looked, total } = found === null || found.proposal.kind === "ask" ? { looked: 0, total: 0 } : found.proposal;
  const spoken = useRef("");
  useEffect(() => { spoken.current = total === 0 ? "" : t("ofTotal", { done: looked, total }); });
  useEffect(() => {
    const timer = setInterval(() => { if (spoken.current !== "") AccessibilityInfo.announceForAccessibility(spoken.current); }, 5000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Middle>
      <BusySlime />
      <Txt v="heading" center accessibilityRole="header">{t("askLooking")}</Txt>
      <View style={{ alignSelf: "stretch", gap: 8 }}>
        <Bar progress={total === 0 ? 0 : looked / total} />
        <Txt v="label" center color="textMuted" tabular>{total === 0 ? " " : t("ofTotal", { done: looked, total })}</Txt>
      </View>
      <Button slim kind="ghost" title={t("stop")} onPress={onStop} />
    </Middle>
  );
};

const Needs = ({ need, onCancel }: { need: Need | null; onCancel: () => void }) => {
  const { t } = useI18n();
  const { keyVendor } = useSettings();
  // The panel closes after "Allow" too, and then the request goes on.
  if (need === "consent") return <Consent to={keyVendor} isOpen onClose={() => { if (!isKeyAgreed()) onCancel(); }} onAgree={() => undefined} />;
  if (need === "pro") return <Locked />;
  if (need === "coming") return (
    <View style={{ flexGrow: 1, justifyContent: "center", gap: 14 }}>
      <DownloadStrip />
      <Txt center color="textMuted">{t("askStartsItself")}</Txt>
      <Button slim kind="ghost" title={t("cancel")} onPress={onCancel} style={{ alignSelf: "center" }} />
    </View>
  );
  if (need === null) return null;
  return (
    <Middle>
      <Kapka />
      {brokenEngine() === null ? null : <Txt center>{t("engineOff")}</Txt>}
      <Button title={t("chooseSource")} onPress={() => router.push(brokenEngine() === null ? "/settings/ai?choose=1" : "/settings/models")} />
    </Middle>
  );
};
const Locked = () => {
  const { t } = useI18n();
  const { mayTry, isLoading, busy, isOff, problem, buy } = useStore(() => undefined);
  return (
    <Middle>
      <Kapka />
      <Txt v="heading" center accessibilityRole="header">{t("askInPro")}</Txt>
      {mayTry || isLoading ? <><Button title={t("freeDays", { n: TRIAL_DAYS })} busy={busy === "trial"} disabled={isOff || isLoading} onPress={() => void buy("trial")} /><Txt v="caption" center color="textMuted">{t("trialEndsItself", { n: TRIAL_DAYS })}</Txt></> : null}
      <Button kind={mayTry || isLoading ? "ghost" : "solid"} title={t("prices")} disabled={isOff} onPress={openPrices} />
      {problem === null ? null : <Txt v="caption" center color={problem === "purchaseFailed" ? "danger" : "textMuted"} accessibilityLiveRegion="polite">{t(problem)}</Txt>}
    </Middle>
  );
};

const Problem = ({ problem, onAgain }: { problem: AiProblem; onAgain: () => void }) => {
  const { t } = useI18n();
  const fix = problemFix(problem);
  return (
    <View style={{ paddingHorizontal: 20, gap: 12 }}>
      <Status icon="alert" color="danger" text={problemText(problem, t)} />
      {fix === null ? null : <Button title={t(fix.label)} onPress={fix.run} />}
      <Button kind={fix === null ? "solid" : "ghost"} icon="refresh" title={t("again")} onPress={onAgain} />
    </View>
  );
};

/** One question with ready answers. The second time in a row Kapka only says that it needs other words. */
const Question = ({ why, wish, isLast, onAnswer, onKnown, onExample }: { why: Unclear["why"]; wish: Wish | null; isLast: boolean; onAnswer: (text: string) => void; onKnown: (wish: Wish, answer: string) => void; onExample: (text: string) => void }) => {
  const { t } = useI18n();
  const folders = useLive(listFolders);
  const tags = useLive(listTags);
  const days = DAYS_OFFERED[foreignOf(wish?.to ?? "", speechLocale()) ?? "own"];
  const about = wish?.about ?? "";
  const known = (does: Wish["do"], key: PlainKey) => ({ title: t(key), run: () => { if (wish !== null) onKnown({ ...wish, do: does, name: "" }, t(key)); } });
  const answers = why === "no_date" ? [{ title: t("tomorrow"), run: () => { if (wish !== null) onKnown({ ...wish, to: days[0] }, t("tomorrow")); } }, { title: t("nextWeek"), run: () => { if (wish !== null) onKnown({ ...wish, to: days[1] }, t("nextWeek")); } }]
    : why === "no_folder" ? folders.slice(0, 3).map(({ name }) => ({ title: name, run: () => onAnswer(name) }))
    : why === "no_topic" ? tags.slice(0, 3).map(({ tag }) => ({ title: tag, run: () => onAnswer(tag) }))
    : why === "no_name" || why === "language" ? []
    : about !== "" ? [known("find", "askShow"), ...(mayChange() ? [known("folder", "askToFolder"), known("trash", "askToTrash")] : [])]
    : (["askExampleFind", ...(mayChange() ? ["askExampleFolder", "askExampleTag"] as const : [])] as const).map((key) => ({ title: t(key), run: () => onExample(t(key)) }));
  const title = isLast && why !== "language" ? t("askSayAgain") : why === "unclear" && about !== "" ? t("askWhatWith", { topic: about }) : t(({ unclear: hasChanges ? "askWhat" : "askFindHint", no_date: "askWhen", no_topic: "askWhich", no_folder: "askWhichFolder", no_name: "askWhatName", language: "askNotInLanguage" } as const)[why]);
  return (
    <Middle>
      <Kapka size={150} />
      <Txt v="heading" center accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Txt>
      {isLast ? null : <View style={{ alignSelf: "stretch", gap: 8 }}>{answers.map((answer) => <Button key={answer.title} slim kind="ghost" title={answer.title} onPress={answer.run} />)}</View>}
    </Middle>
  );
};

const FIRST = 30;
/** Next to the sure ones the doubtful ones are a hint, not the answer: to "deposit" one right note stood above eight strange ones. */
const FEW_MORE = 3;
type AnswerProps = { found: Found; picked: ReadonlySet<string>; onFlip: (id: string) => void; onFolder: (isOn: boolean) => void; isGoing: boolean; onStop: () => void; onFurther: (search: NonNullable<Found["search"]>) => void };
const Answer = ({ found: { proposal: whole, search, wish }, picked, onFlip, onFolder, isGoing, onStop, onFurther }: AnswerProps) => {
  const lang = useI18n();
  const { t } = lang;
  const proposal = useLive(useCallback(() => withoutGone(whole), [whole]));
  if (proposal.kind === "ask" || search === null || wish === null) return null;
  const { looked, total } = proposal;
  const isAll = looked >= total;
  const further = isAll || isGoing ? null : <View style={{ paddingHorizontal: 16, paddingTop: 16 }}><Button slim kind="ghost" title={t("askFurther")} onPress={() => onFurther(search)} /></View>;
  const sub = proposal.kind === "change" && proposal.does === "rename_folder" ? null : isAll ? t("askLookedAll", { n: total }) : t("askLookedPart", { done: looked, n: total });
  const isTrash = proposal.kind === "change" && proposal.does === "trash";
  const folder = proposal.kind === "change" && proposal.folderAction?.type === "rename_folder" ? search.folders.find(({ id }) => proposal.folderAction?.type === "rename_folder" && id === proposal.folderAction.folderId) : undefined;
  if (sizeOf(proposal) === 0 && folder === undefined) {
    const isSettled = proposal.kind === "change" && proposal.already > 0;
    const title = isSettled ? t("allInPlace") : !isAll ? t("askNotAmong", { n: looked }) : wish.do === "move_plans" ? t("askNoPlans") : wish.about === "" ? t("nothingFound") : t("askNothing", { topic: wish.about });
    return <Middle><Kapka size={150} /><Txt v="heading" center accessibilityRole="header">{title}</Txt>{isAll && sub !== null ? <Txt center color="textMuted">{sub}</Txt> : null}{proposal.kind === "find" && proposal.isChangeAsked ? <OnlyFinds /> : null}{further}</Middle>;
  }
  const isSure = (proposal.kind === "find" ? proposal.noteIds : proposal.rows).length > 0;
  const title = !isSure && folder === undefined ? t("askMaybeOnly") : proposal.kind === "find" ? t("notesCount", { n: proposal.noteIds.length })
    : folder !== undefined ? t("askRenameFolder", { old: folder.name, name: proposal.name })
    : isTrash ? t("askTrash", { n: proposal.rows.length })
    : proposal.does === "tag" ? t("askTag", { name: proposal.name.replace(/\s+/g, "-"), n: proposal.rows.length })
    : proposal.newFolder !== null ? t("askNewFolder", { n: proposal.rows.length }) : t("notesCount", { n: proposal.rows.length });
  const head = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 2 }}>
      <Txt v="title" accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Txt>
      {isTrash ? <Txt color="textMuted">{t("askTrashStays")}</Txt> : null}
      {!isGoing ? (sub === null ? null : <Txt v="label" color="textMuted">{sub}</Txt>) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}><Txt v="label" color="textMuted" tabular>{t("askLookedPart", { done: looked, n: total })}</Txt><Bar progress={looked / Math.max(1, total)} /></View>
          <Button slim kind="ghost" title={t("stop")} onPress={onStop} />
        </View>
      )}
      {proposal.unread.length === 0 ? null : <Txt color="textMuted">{t("askUnread", { words: proposal.unread.join(" ") })}</Txt>}
    </View>
  );
  if (proposal.kind === "find") return (
    <>
      {head}
      {proposal.isChangeAsked ? <OnlyFinds /> : null}
      <Shown ids={proposal.noteIds}>{(notes) => <List>{notes.map((note) => <FoundRow key={note.id} note={note} query={wish.about} />)}</List>}</Shown>
      {proposal.maybeIds.length === 0 ? null : <>{isSure ? <Section title={t("askMaybe")} /> : null}<Shown ids={proposal.maybeIds} first={isSure ? FEW_MORE : FIRST}>{(notes) => <List>{notes.map((note) => <FoundRow key={note.id} note={note} query={wish.about} />)}</List>}</Shown></>}
      {further}
    </>
  );
  const subs = new Map([...proposal.rows, ...proposal.maybe].map(({ noteId, actions }) => [noteId, actions]));
  const rows = (ids: string[]) => (
    <Shown ids={ids}>{(notes) => notes.map((note) => <Pick key={note.id} title={noteTitle(note, lang)} sub={subOf(note, subs.get(note.id) ?? [], search, proposal, lang)} isOn={picked.has(note.id)} onPress={() => onFlip(note.id)} onOpen={() => router.push(`/note/${note.id}`)} />)}</Shown>
  );
  return (
    <>
      {head}
      {proposal.newFolder === null || proposal.rows.length === 0 ? null : <Pick title={t("askFolderNamed", { name: proposal.newFolder.name })} isOn={picked.size > 0} onPress={() => onFolder(picked.size === 0)} />}
      {rows(proposal.rows.map(({ noteId }) => noteId))}
      {proposal.maybe.length === 0 ? null : <>{isSure ? <Section title={t("askMaybe")} /> : null}{rows(proposal.maybe.map(({ noteId }) => noteId))}</>}
      {further}
    </>
  );
};

/** Thirty at first; the rest behind one row. */
const Shown = ({ ids, first = FIRST, children }: { ids: string[]; first?: number; children: (notes: Note[]) => React.ReactNode }) => {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const key = ids.join(" ");
  const notes = useLive(useCallback(() => (key === "" ? [] : key.split(" ")).flatMap((id) => { const note = getNote(id); return note === null ? [] : [note]; }), [key]));
  return (
    <>
      {children(isOpen ? notes : notes.slice(0, first))}
      {isOpen || notes.length <= first ? null : <Chips><Chip title={t("askMore", { n: notes.length - first })} tail="down" onPress={() => setOpen(true)} /></Chips>}
    </>
  );
};
const FoundRow = ({ note, query }: { note: Note; query: string }) => {
  const lang = useI18n();
  const title = noteTitle(note, lang);
  const text = plainText(withoutMarks(note.body)).trim();
  return (
    <Row icon={SOURCE_ICON[note.source]} label={title} titleNode={<Marked text={title} query={query} weight="600" numberOfLines={1} style={{ lineHeight: 21 }} />}
      sub={text === "" || text === title ? undefined : <Marked text={text} query={query} color="textMuted" numberOfLines={1} style={{ fontSize: 14, lineHeight: 19 }} />}
      trail={<Txt v="label" color="textMuted" weight="400" tabular>{lang.when(note.createdAt)}</Txt>} onPress={() => router.push(`/note/${note.id}`)} />
  );
};
const Pick = ({ title, sub, isOn, onPress, onOpen }: { title: string; sub?: string; isOn: boolean; onPress: () => void; onOpen?: () => void }) => (
  <View style={{ flexDirection: "row", gap: 14, alignItems: "center", minHeight: 56, paddingHorizontal: 18, paddingVertical: 8 }}>
    <Check isOn={isOn} label={sub === undefined ? title : `${title}, ${sub}`} onPress={onPress} />
    <Pressable onPress={onOpen ?? onPress} accessibilityRole="button" accessibilityLabel={title} accessible={onOpen !== undefined} accessibilityElementsHidden={onOpen === undefined} style={{ flex: 1 }}>
      <Txt weight="600" numberOfLines={2} color={isOn ? "text" : "textMuted"}>{title}</Txt>
      {sub === undefined ? null : <Txt v="label" color="textMuted">{sub}</Txt>}
    </Pressable>
  </View>
);
/** From where to where, in the words of the app. */
const subOf = (note: Note, actions: readonly Action[], { notes, folders }: NonNullable<Found["search"]>, { name }: Change, { t, dayTime, when }: I18n): string => {
  const plans = notes.find(({ id }) => id === note.id)?.plans ?? [];
  return actions.flatMap((action): string[] => {
    switch (action.type) {
      case "set_folder": return [`${folders.find(({ id }) => id === note.folderId)?.name ?? t("noFolder")} → ${name}`];
      case "add_tags": return action.tags.map((tag) => `+ #${tag}`);
      case "set_title": return [`→ ${action.text}`];
      case "add_reminder": return [[...(action.dueAt === null ? [] : [dayTime(action.dueAt, action.allDay)]), ...(action.repeat === null ? [] : [t(`repeat_${action.repeat}`)])].join(", ")];
      case "trash_note": return [[when(note.createdAt), ...(note.openReminders > 0 ? [t("remindersCount", { n: note.openReminders })] : [])].join(", ")];
      case "move_plan": {
        const plan = plans.find(({ id }) => id === action.planId);
        const way = `${plan?.dueAt == null ? t("noDate") : dayTime(plan.dueAt, plan.allDay)} → ${dayTime(action.dueAt, action.allDay)}`;
        return [actions.length > 1 && plan !== undefined ? `${plan.title}: ${way}` : way];
      }
      default: return [];
    }
  }).join("\n");
};

/** A change was asked for where Kapka only searches: the medium model, a key, a language that was not good enough. */
const OnlyFinds = () => {
  const { t } = useI18n();
  const settings = useSettings();
  if (!hasChanges) return <Txt color="textMuted" style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{t("askOnlyFindsNow")}</Txt>;
  if (mayChange(settings)) return <Txt color="textMuted" style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{t("askOnlyFindsLanguage")}</Txt>;
  if (tidyModel === null) return <Txt color="textMuted" style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{t("askOnlyFindsHere")}</Txt>;
  return <List><Row icon="info" wrap chevron title={t("askOnlyFinds", { name: t(`strength_${tidyModel.strength}`) })} onPress={() => router.push(settings.aiSource === "key" ? "/settings/ai" : "/settings/models")} /></List>;
};

const doneText = ({ batchId, noteIds, missed }: Applied, { t }: I18n): string =>
  [...(noteIds.length > 0 ? [t("notesChanged", { n: noteIds.length })] : batchId !== null ? [t("ready")] : []), ...(missed > 0 ? [t("askMissed", { n: missed })] : [])].join(". ");
const Done = ({ applied, isTrash, onUndo }: { applied: Applied; isTrash: boolean; onUndo: (batchId: string) => void }) => {
  const lang = useI18n();
  const { t } = lang;
  const { batchId, noteIds, missed } = applied;
  return (
    <>
      <View style={{ alignItems: "center", paddingHorizontal: 24, gap: 6, paddingBottom: 12 }}>
        <Kapka mood={batchId === null ? "happy" : "proud"} size={170} />
        <Txt v="title" center accessibilityRole="header">{t(batchId === null ? "askNoChange" : "ready")}</Txt>
        {noteIds.length === 0 ? null : <Txt center>{isTrash ? t("movedToTrash") : t("notesChanged", { n: noteIds.length })}</Txt>}
        {missed === 0 ? null : <Txt center color="textMuted">{t("askMissed", { n: missed })}</Txt>}
      </View>
      <Shown ids={noteIds}>{(notes) => <List>{notes.map((note) => <Row key={note.id} icon={SOURCE_ICON[note.source]} title={noteTitle(note, lang)} chevron onPress={() => router.push(`/note/${note.id}`)} />)}</List>}</Shown>
      {batchId === null ? null : <View style={{ padding: 16 }}><Button kind="ghost" icon="undo" title={t("undoAll")} onPress={() => onUndo(batchId)} /></View>}
    </>
  );
};


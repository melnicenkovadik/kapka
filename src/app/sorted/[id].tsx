import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, View, type TextInput, type TextStyle } from "react-native";
import { useLive, write } from "@/db/client";
import { listFolders } from "@/db/folders";
import { kvGet, kvSet } from "@/db/kv";
import { getNote, setTags, trashNote, updateNote, type Note } from "@/db/notes";
import { createReminder, deleteReminder, EVENT_MINUTES, listForNote, type Reminder } from "@/db/reminders";
import { madePlans } from "@/db/mirror";
import { useSettings } from "@/db/settings";
import { problemFix, problemText } from "@/features/ai-problem";
import { PageBars, useBarInset } from "@/features/bars";
import { ChooseFolder, ChooseTags, Panel } from "@/features/choose-folder";
import { connectCalendar } from "@/features/connect";
import { PlanSwipes } from "@/features/later";
import { openSettings } from "@/features/pictures";
import { OrderStrip } from "@/features/order-strip";
import { PlayLink } from "@/features/player";
import { withAi } from "@/features/pro";
import { SortedBy } from "@/features/sorted-by";
import { duration, useI18n } from "@/i18n";
import { TONES } from "@/kapka-ai";
import { planAction, type Offer } from "@/lib/actions";
import { parseBody, toggleCheck } from "@/lib/checklist";
import { placeBeside } from "@/lib/place";
import { markDates } from "@/lib/new-plans";
import { runActions } from "@/services/actions";
import { readySource } from "@/services/ai";
import { cancelEdit, editNote, stepsOf, undoEdit, useEdits, type EditAsk } from "@/services/edits";
import { usePro } from "@/services/entitlement";
import { askNotifications, notificationsAllowed } from "@/services/notifications";
import { hasPhoneModels } from "@/services/phone-fit";
import { useSpeechPack } from "@/services/phone-speech";
import { orderOf } from "@/services/orders";
import { bringNoteBack, bringOfferBack, closeOffers, dropOffer, offersOf, placeNote, processNote, undoSorting, useRun } from "@/services/pipeline";
import { tap } from "@/services/plans";
import { useProgress } from "@/services/progress";
import { useTheme } from "@/theme/theme";
import { Banner, Check, Chip, Chips, Empty, IconButton, List, Row, Screen, Section, Status } from "@/ui/kit";
import { LinesInput } from "@/ui/lines-input";
import { Slime } from "@/ui/slime";
import { SwipeRow } from "@/ui/swipe-row";
import { Icon, MarkedText, textStyle, Txt, type IconName } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

const LINES = 8;
/** About how many letters fit on a line of the card. */
const WIDE = 34;

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** The plans of the note, each with the words it was read from, and the moment those words were said. */
type Dated = { now: number; rows: { dueAt: number | null; allDay: boolean; quotes: (string | undefined)[] }[] };
const Marked = ({ text, dated, isPale = false, style, ...rest }: { text: string; dated: Dated; isPale?: boolean; selectable?: boolean; style?: TextStyle }) => {
  const theme = useTheme();
  const dates = markDates(text, new Date(dated.now), dated.rows).marks;
  const parts = [...dates.flatMap(({ from, to }, index) => [{ text: text.slice(dates[index - 1]?.to ?? 0, from), isMarked: false }, { text: text.slice(from, to), isMarked: true }]), { text: text.slice(dates.at(-1)?.to ?? 0), isMarked: false }];
  return <MarkedText {...rest} maxFontSizeMultiplier={1.6} parts={parts.filter((part) => part.text !== "")} style={[textStyle(theme), { color: isPale ? theme.c.textMuted : theme.c.text, fontSize: 18, lineHeight: 27 }, style]} />;
};

/** The words of the note, whole or its first lines. */
const Words = ({ body, dated, isAll, isPale, onCheck }: { body: string; dated: Dated; isAll: boolean; isPale: boolean; onCheck?: (line: number) => void }) => {
  let left = isAll ? Infinity : LINES;
  return parseBody(body).map((line, index) => {
    if (left <= 0) return null;
    const room = left * WIDE;
    left -= Math.max(1, Math.ceil(line.text.length / WIDE));
    const text = line.text.length > room ? `${line.text.slice(0, room).trimEnd()}…` : line.text;
    if (line.kind !== "check") return <Marked key={index} text={text} dated={dated} isPale={isPale} selectable />;
    return (
      <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 36 }}>
        <Check isOn={line.done} label={line.text} onPress={onCheck === undefined ? undefined : () => onCheck(index)} />
        <Marked text={text} dated={dated} isPale={isPale} style={{ flex: 1 }} />
      </View>
    );
  });
};
const isLong = (body: string): boolean => parseBody(body).reduce((sum, { text }) => sum + Math.max(1, Math.ceil(text.length / WIDE)), 0) > LINES;

const Link = ({ title, icon, onPress }: { title: string; icon?: IconName; onPress: () => void }) => (
  <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 24 }}>
    {icon === undefined ? null : <Icon name={icon} size={18} color="accent" />}<Txt v="label" weight="600" color="accent">{title}</Txt>
  </Pressable>
);

const Said = ({ note, rows }: { note: Note; rows: Dated["rows"] }) => {
  const { t } = useI18n();
  const { c, r } = useTheme();
  const pack = useSpeechPack();
  const edits = useEdits(note.id);
  const [isRaw, setRaw] = useState(false);
  const [isAll, setAll] = useState(false);
  const steps = stepsOf(edits, note.body);
  const failed = edits.work?.at === "failed" ? edits.work : null;
  const isGoing = edits.work?.at === "going";
  const hasRaw = note.rawText.trim() !== "" && note.rawText !== note.body;
  const shown = isRaw && hasRaw ? note.rawText : note.body;
  if (shown.trim() === "" && note.audioFile === null) return null;
  return (
    <View style={{ marginHorizontal: 16, padding: 16, gap: 10, borderRadius: r.lg, backgroundColor: c.surfaceAlt }}>
      {shown.trim() === "" ? <Txt color="textMuted">{pack.at === "downloading" ? t("textAfterPack") : t("voiceKept", { time: duration(note.audioMs) })}</Txt>
        : <View><Words body={shown} dated={{ now: note.createdAt + note.audioMs, rows }} isAll={isAll} isPale={isGoing} onCheck={shown === note.body && !isGoing ? (line) => { tap(); updateNote(note.id, { body: toggleCheck(note.body, line) }); } : undefined} /></View>}
      {!isAll && isLong(shown) ? <Link title={t("showAllText")} onPress={() => setAll(true)} /> : null}
      {failed === null ? null : <Status icon="alert" color="danger" text={t("textNotChanged")} {...(failed.isPart ? {} : { action: t("retry"), onAction: () => { editNote(note.id, failed.ask).catch(showProblem); } })} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", columnGap: 16, rowGap: 6 }}>
        {isGoing ? <Link title={t("cancel")} onPress={() => cancelEdit(note.id)} />
          : steps.length > 0 ? <Link icon="undo" title={t("undo")} onPress={() => undoEdit(note.id)} />
            : note.audioFile === null ? <View /> : <PlayLink file={note.audioFile} ms={note.audioMs} />}
        {hasRaw && !isGoing ? <Link title={t(isRaw ? "showNewText" : "showAsSaid")} onPress={() => setRaw(!isRaw)} /> : null}
      </View>
    </View>
  );
};

const EDITS = [["fix", "comb"], ["checklist", "list"], ["shorten", "shorter"]] as const satisfies [EditAsk["action"], IconName][];
const Edits = ({ note, canUndoSorting }: { note: Note; canUndoSorting: boolean }) => {
  const { t } = useI18n();
  const settings = useSettings();
  const isPro = usePro();
  const edits = useEdits(note.id);
  const [panel, setPanel] = useState<"more" | "tone" | null>(null);
  const isLocked = hasPhoneModels && !isPro && readySource(settings, isPro) === "rules";
  const last = stepsOf(edits, note.body).at(-1)?.ask.action;
  const isGoing = edits.work?.at === "going";
  const edit = (ask: EditAsk) => () => {
    setPanel(null);
    void editNote(note.id, ask).then((done) => { if (done !== null) AccessibilityInfo.announceForAccessibility(t("textChanged")); });
  };
  const ai = (action: "fix" | "shorten" | "clarify" | "summarize") => () => { setPanel(null); withAi(`act_${action}`, edit({ action }))(); };
  const lock = isLocked ? <Icon name="lock" size={18} color="textMuted" /> : undefined;
  if (note.body.trim() === "") return null;
  return (
    <>
      <View style={{ paddingTop: 10 }}>
        <Chips>
          {EDITS.map(([action, icon]) => (
            <Chip key={action} icon={icon} title={t(`act_${action}`)} tail={isLocked && action !== "checklist" ? "lock" : undefined} isOn={last === action && !isGoing} busy={isGoing && edits.work?.ask.action === action} disabled={isGoing}
              label={isLocked && action !== "checklist" ? t("inPro", { name: t(`act_${action}`) }) : undefined} onPress={action === "checklist" ? edit({ action }) : ai(action)} />
          ))}
          <Chip icon="more" label={t("more")} disabled={isGoing} onPress={() => setPanel("more")} />
        </Chips>
      </View>
      <Panel isOpen={panel !== null} title={t(panel === "tone" ? "act_tone" : "more")} onClose={() => setPanel(null)}>
        <List>
          {panel === "tone" ? TONES.map((tone) => <Row key={tone} title={t(`tone_${tone}`)} onPress={edit({ action: "tone", tone })} />) : [
            <Row key="clarify" icon="bulb" title={t("act_clarify")} trail={lock} onPress={ai("clarify")} />,
            <Row key="summarize" icon="text" title={t("act_summarize")} trail={lock} onPress={ai("summarize")} />,
            <Row key="translate" icon="globe" title={t("act_translate")} chevron onPress={() => { setPanel(null); router.push({ pathname: "/ask/[id]", params: { id: note.id, action: "translate" } }); }} />,
            <Row key="tone" icon="chat" title={t("act_tone")} chevron={!isLocked} trail={lock} onPress={() => { if (isLocked) setPanel(null); withAi("act_tone", () => setPanel("tone"))(); }} />,
            ...(canUndoSorting ? [<Row key="undo" icon="undo" title={t("undoSorting")} onPress={() => { setPanel(null); toast(t(undoSorting(note.id).left > 0 ? "undonePart" : "sortingUndone")); }} />] : []),
          ]}
        </List>
      </Panel>
    </>
  );
};

/** A plan of this note: made already, or only offered because nobody is sure of it. */
type Found = { id: string; plan: Reminder | Offer; isOn: boolean; flip: () => void; edit?: () => void; drop?: () => void };
const FoundRow = ({ plan, isOn, flip, edit, drop }: Found) => {
  const { t, planTime } = useI18n();
  const isEvent = plan.kind === "event";
  const end = isEvent && plan.dueAt !== null && !plan.allDay ? plan.dueAt + (plan.minutes ?? EVENT_MINUTES) * 60_000 : null;
  const when = plan.dueAt === null ? t("noDate") : planTime(plan.dueAt, plan.allDay, end);
  const place = placeBeside(plan.title, plan.place ?? "");
  const parts = [when, ...(place === null ? [] : [place]), ...(plan.repeat === null ? [] : [t(`repeat_${plan.repeat}`)])].join(", ");
  const row = (
    <Row wrap hasButtons lead={<Check isOn={isOn} onPress={flip} label={plan.title} />} title={plan.title} onPress={edit ?? flip}
      sub={isEvent ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Icon name="calendar" size={16} color="accent" /><Txt color="textMuted" style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>{parts}</Txt></View> : parts}
      trail={edit === undefined ? undefined : <IconButton icon="pencil" label={`${t("edit")}: ${plan.title}`} size={20} onPress={edit} />} />
  );
  // The same swipes as on Home. A row that is only a question has nothing to finish or to move, so it is just thrown away.
  if ("id" in plan) return isOn ? <PlanSwipes item={plan}>{row}</PlanSwipes> : row;
  return drop === undefined ? row : <SwipeRow left={[]} right={[{ icon: "trash", label: t("delete"), color: "danger", run: drop }]}>{row}</SwipeRow>;
};

/** The first note with an event offers the calendar, once and for all. */
const CalendarOffer = ({ noteId }: { noteId: string }) => {
  const { t } = useI18n();
  const { calendarSync } = useSettings();
  const [isMine] = useState(() => (kvGet("calendarOffered") ?? noteId) === noteId);
  useEffect(() => { if (isMine && !calendarSync) write(() => kvSet("calendarOffered", noteId)); }, [isMine, calendarSync, noteId]);
  if (!isMine || calendarSync) return null;
  const connect = () => { connectCalendar().then((isOn) => { if (!isOn) openSettings(t("noCalendar"), t("noCalendarText")); }, showProblem); };
  return <View style={{ paddingTop: 12 }}><Banner icon="calendar" title={t("addToCalendar")} action={t("connect")} onAction={connect} /></View>;
};
/** Says it at most once a day. */
const NotificationsOff = () => {
  const { t } = useI18n();
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const today = new Date().toDateString();
    if (kvGet("notificationsTold") === today) return;
    notificationsAllowed().then((isAllowed) => {
      if (isAllowed) return;
      write(() => kvSet("notificationsTold", today));
      setShown(true);
    }, (error: unknown) => console.warn("notifications", error));
  }, []);
  const turnOn = async () => {
    const { granted, canAskAgain } = await askNotifications();
    if (granted) setShown(false);
    else if (!canAskAgain) openSettings(t("notificationsAreOff"), t("notificationsOffText"));
  };
  return isShown ? <View style={{ paddingTop: 12 }}><Banner icon="bell" title={t("notificationsAreOff")} action={t("turnOn")} onAction={() => { turnOn().catch(showProblem); }} /></View> : null;
};

export default function Sorted() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const theme = useTheme();
  const { c } = theme;
  const paddingBottom = useBarInset();
  const { level } = useProgress();
  const note = useLive(useCallback(() => getNote(id), [id]));
  const items = useLive(useCallback(() => listForNote(id).filter(({ doneAt }) => doneAt === null), [id]));
  const made = useLive(useCallback(() => madePlans(id), [id]));
  const offers = useLive(useCallback(() => offersOf(id), [id]));
  // Seen here, so Home does not ask again. They wait in the note.
  useEffect(() => () => closeOffers(id), [id]);
  // Whoever has ticked one of them knows it already.
  const knowsOffers = useLive(() => kvGet("offersKnown") !== null);
  const folders = useLive(listFolders);
  const run = useRun(id);
  const order = useLive(useCallback(() => orderOf(id), [id]));
  const newFolder = run?.newFolder ?? (order?.newName == null ? null : order.folderId);
  const [gone, setGone] = useState<Reminder[]>([]);
  const [panel, setPanel] = useState<"folder" | "tags" | null>(null);
  const title = useRef<TextInput>(null);
  const isSorting = note?.sortState === "sorting";
  const count = items.length;
  useEffect(() => { if (!isSorting) AccessibilityInfo.announceForAccessibility([t("saved"), ...(count === 0 ? [] : [t("remindersCount", { n: count })])].join(", ")); }, [isSorting]); // eslint-disable-line react-hooks/exhaustive-deps -- said once, not at every tick
  if (note === null) return <Screen><Empty title={t("noteGone")} action={t("close")} onAction={leave} /></Screen>;

  const remove = (plan: Reminder) => () => { tap(); deleteReminder(plan.id); setGone((before) => [...before, plan]); };
  const bringBack = (plan: Reminder) => () => { tap(); createReminder(plan); setGone((before) => before.filter((other) => other.id !== plan.id)); };
  const accept = (offer: Offer): string | null => { tap(); return runActions([planAction(id, offer)]); };
  // The hour was read wrong: the plan is made and opens at once, so the person puts it right in its own form.
  const correct = (offer: Offer) => () => {
    const before = new Set(items.map((plan) => plan.id));
    const batch = accept(offer);
    const plan = listForNote(id).find((one) => one.id === offer.movesId || !before.has(one.id));
    if (batch !== null && plan !== undefined) router.push(`/reminder/${plan.id}?offer=${batch}`);
  };
  const found: Found[] = [
    ...[...items.map((plan) => ({ plan, isOn: true })), ...gone.filter((plan) => !items.some((item) => item.id === plan.id)).map((plan) => ({ plan, isOn: false }))]
      .sort((a, b) => (a.plan.dueAt ?? Infinity) - (b.plan.dueAt ?? Infinity) || a.plan.createdAt - b.plan.createdAt)
      .map(({ plan, isOn }): Found => ({ id: plan.id, plan, isOn, flip: isOn ? remove(plan) : bringBack(plan), edit: isOn ? () => router.push(`/reminder/${plan.id}`) : undefined })),
    ...offers.map((offer): Found => ({ id: `offer ${offer.title} ${offer.dueAt}`, plan: offer, isOn: false, flip: () => { accept(offer); write(() => kvSet("offersKnown", "1")); }, edit: correct(offer), drop: () => { dropOffer(id, offer); toast(t(offer.kind === "event" ? "eventDeleted" : "reminderDeleted"), t("undo"), () => bringOfferBack(id, offer)); } })),
  ];
  const events = found.filter(({ plan }) => plan.kind === "event");
  const reminders = found.filter(({ plan }) => plan.kind !== "event");
  const current = folders.find((folder) => folder.id === note.folderId);
  const places = [...(current === undefined ? [] : [current]), ...folders.filter((folder) => folder.id !== note.folderId)];
  const notice = run?.notice ?? null;
  const fix = notice === null ? null : problemFix(notice);
  const again = () => void processNote(id);
  const bin = () => { trashNote(id); leave(); toast(t("movedToTrash"), t("undo"), () => bringNoteBack(id)); };
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 64, paddingLeft: 8, paddingRight: 16, gap: 6 }}>
        <IconButton icon="back" label={t("back")} onPress={leave} />
        <Txt v="title" accessibilityRole="header" style={{ flex: 1 }}>{t("saved")}</Txt>
        <IconButton icon="trash" label={t("delete")} onPress={bin} />
        <Slime level={level} mood="proud" size={84} jump={1} containerStyle={{ marginVertical: -12, marginLeft: 12 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {isSorting ? null : <SortedBy note={note} isAtOnce />}
        <Said note={note} rows={found.map(({ plan }) => ({ dueAt: plan.dueAt, allDay: plan.allDay, quotes: "id" in plan ? (made.get(plan.id) ?? []).map(({ quote }) => quote) : [plan.quote] }))} />
        <OrderStrip note={note} />
        <Edits note={note} canUndoSorting={run?.batchId != null} />
        {isSorting ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 14 }}><ActivityIndicator size="small" color={c.accent} /><Txt v="label" color="textMuted">{t("sorting")}</Txt></View> : null}
        {notice === null ? null : <View style={{ paddingTop: 12 }}><Banner icon={notice === "network" ? "wifi" : "alert"} title={problemText(notice, t)} text={t("sortedByRules")} action={t(fix?.label ?? "retry")} onAction={fix?.run ?? again} /></View>}
        {note.sortState === "failed" ? <View style={{ paddingTop: 12 }}><Banner icon="alert" title={t("sortFailed")} action={t("retry")} onAction={again} /></View> : null}
        {events.length === 0 ? null : <><Section title={t("eventsCount", { n: events.length })} /><List plain>{events.map((one) => <FoundRow key={one.id} {...one} />)}</List><CalendarOffer noteId={id} /></>}
        {reminders.length === 0 ? null : <><Section title={t("remindersCount", { n: reminders.length })} /><List plain>{reminders.map((one) => <FoundRow key={one.id} {...one} />)}</List><NotificationsOff /></>}
        {offers.length === 0 || knowsOffers ? null : <Txt v="label" color="textMuted" style={{ paddingHorizontal: 16, paddingTop: 8 }}>{t("offersHint")}</Txt>}
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 8, paddingTop: 20, gap: 8 }}>
          <LinesInput ref={title} value={note.title} onChangeText={(value) => updateNote(id, { title: value })} placeholder={t("untitled")} placeholderTextColor={c.textFaint} selectionColor={c.accent} accessibilityLabel={t("title")} submitBehavior="blurAndSubmit" returnKeyType="done"
            style={[textStyle(theme, "heading"), { flex: 1, color: c.text, lineHeight: undefined, paddingVertical: 6 }]} />
          <IconButton icon="pencil" label={`${t("edit")}: ${t("title")}`} size={20} onPress={() => title.current?.focus()} />
        </View>
        <View style={{ gap: 8, paddingTop: 6 }}>
          {/* WHY one row that scrolls: only the first two folders of the list fitted here, so a folder of one's own was never offered, and "Other" fell to a line of its own. The key brings the row back to its beginning, where the chosen folder is. */}
          <Chips key={note.folderId}>
            {places.map((folder) => <Chip key={folder.id} icon={folder.id === newFolder ? "plus" : (folder.icon as IconName)} title={folder.id === newFolder ? t("newName", { name: folder.name }) : folder.name} isOn={folder.id === note.folderId} onPress={() => placeNote(id, folder.id === note.folderId ? null : folder.id)} />)}
            <Chip title={t("otherFolder")} onPress={() => setPanel("folder")} />
          </Chips>
          <Chips wrap>
            {note.tags.map((tag) => <Chip key={tag} title={`#${tag}`} onPress={() => setPanel("tags")} />)}
            <Chip icon="plus" label={t("newTag")} onPress={() => setPanel("tags")} />
          </Chips>
        </View>
      </ScrollView>
      <PageBars />
      <ChooseFolder isOpen={panel === "folder"} selected={note.folderId} onClose={() => setPanel(null)} onPick={(folderId) => placeNote(id, folderId)} />
      <ChooseTags isOpen={panel === "tags"} tags={note.tags} onClose={() => setPanel(null)} onChange={(tags) => setTags(id, tags)} />
    </Screen>
  );
}

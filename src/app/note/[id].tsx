import { kapkaNative } from "@modules/kapka-native";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { KeyboardAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import { useLive, write } from "@/db/client";
import { kvGet, kvSet } from "@/db/kv";
import { getFolder } from "@/db/folders";
import { addImage, getNote, listImages, replacedBody, setTags, updateNote, type Note } from "@/db/notes";
import { listForNote } from "@/db/reminders";
import { HideKeyboard, useBarOffset } from "@/features/bars";
import { BodyEditor, type BodyEditorRef } from "@/features/body-editor";
import { ChooseFolder, ChooseTags, Panel } from "@/features/choose-folder";
import { OfferRows } from "@/features/offer-rows";
import { moveToTrash, noteTitle, togglePin } from "@/features/note-row";
import { replaceText } from "@/features/replace-text";
import { choosePictures } from "@/features/pictures";
import { PlanRow } from "@/features/plan-row";
import { Player } from "@/features/player";
import { TranslateCard } from "@/features/translate-card";
import { useDictation } from "@/features/use-dictation";
import { useNow } from "@/features/use-now";
import { useI18n, type PlainKey } from "@/i18n";
import { appendSpeech, applyEdit, type Range } from "@/lib/ask";
import { toEditor } from "@/lib/checklist";
import { OrderStrip } from "@/features/order-strip";
import { SortedBy } from "@/features/sorted-by";
import { SilentRecording, transcribeNote } from "@/services/capture";
import { importMedia, mediaUri } from "@/services/files";
import { bringNoteBack, closeOffers, processAdded, processNote } from "@/services/pipeline";
import { labelColor, useTheme } from "@/theme/theme";
import { Badge, Banner, Chip, Chips, Empty, IconButton, List, Row, Screen, TopBar, Tool } from "@/ui/kit";
import { LinesInput } from "@/ui/lines-input";
import { Icon, textStyle, Txt, type IconName } from "@/ui/text";
import { showProblem, toast } from "@/ui/toast";

const NOTE_COLORS = ["accent", "accent2", "success", "warning", "textMuted"] as const;

const noteText = (note: Note): string => [note.title, toEditor(note.body), note.tags.map((tag) => `#${tag.replace(/\s+/g, "-")}`).join(" ")].filter((part) => part !== "").join("\n\n");

const HINTED = "askHinted";
/** About a screen of text: here "Shorter" is worth a tap. */
const LONG = 400;

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lang = useI18n();
  const { t, dayTime } = lang;
  const theme = useTheme();
  const { c, r } = theme;
  const bottom = useBarOffset();
  const now = useNow();
  const hasKeyboard = useKeyboardState((keyboard) => keyboard.isVisible);
  const note = useLive(useCallback(() => getNote(id), [id]));
  const images = useLive(useCallback(() => listImages(id), [id]));
  const items = useLive(useCallback(() => listForNote(id), [id]));
  const folderId = note?.folderId ?? null;
  const folder = useLive(useCallback(() => (folderId === null ? null : getFolder(folderId)), [folderId]));
  const [panel, setPanel] = useState<"folder" | "tags" | "more" | null>(null);
  const [isReading, setReading] = useState(false);
  const [selection, setSelection] = useState<Range | null>(null);
  const editor = useRef<BodyEditorRef>(null);
  const [said, setSaid] = useState("");
  const dictation = useDictation(setSaid, (text) => {
    const body = getNote(id)?.body;
    setSaid("");
    if (body === undefined) return;
    updateNote(id, { body: appendSpeech(body, text) });
    // The same words said into a new note become plans, so they do here too.
    const known = new Set(listForNote(id).map((plan) => plan.id));
    void processAdded(id).then(() => {
      const added = listForNote(id).filter((plan) => !known.has(plan.id)).length;
      if (added > 0) toast(t("tasksAdded", { n: added }));
    });
  });
  // Seen here, so Home does not ask.
  useEffect(() => () => closeOffers(id), [id]);
  // Once, in the first long note: what Kapka can do with it.
  const [isHinted, setHinted] = useState(() => kvGet(HINTED) === null && note !== null && !note.isExample && note.body.length >= LONG);
  useEffect(() => { if (isHinted) write(() => kvSet(HINTED, "1")); }, [isHinted]);
  const [part, setPart] = useState<(Range & { body: string }) | null>(null);
  useEffect(() => {
    if (kapkaNative === null) return;
    kapkaNative.setEditMenu(t("translateMenu"), t("ask"));
    const listener = kapkaNative.addListener("onEditMenu", ({ action, from, to }) => {
      const body = getNote(id)?.body;
      if (body === undefined) return;
      const range = editor.current?.toBody({ from, to }) ?? { from, to };
      if (action === "ask") router.push({ pathname: "/ask/[id]", params: { id, from: range.from, to: range.to } });
      else setPart({ ...range, body });
    });
    return () => listener.remove();
  }, [id, t]);
  if (note === null) return <Screen><TopBar back /><Empty title={t("noteGone")} text={t("noteGoneText")} action={t("goHome")} onAction={() => router.replace("/")} /></Screen>;

  const previous = replacedBody(id);
  const isSorting = note.sortState === "sorting";
  const run = (action: () => void) => () => { setPanel(null); action(); };
  const share = () => { Share.share({ message: noteText(note), title: noteTitle(note, lang) }).catch(showProblem); };
  const remind = () => router.push({ pathname: "/reminder/[id]", params: { id: "new", noteId: id } });
  const addPhotos = () => void choosePictures("library").then((pictures) => {
    pictures.forEach(({ uri, width, height }) => addImage({ noteId: id, file: importMedia(uri, "jpg"), width, height }));
    if (pictures.length > 0) void processAdded(id);
  });
  const listen = () => {
    setReading(true);
    // Its first words: whatever they say about "tomorrow" counts from the recording, and so does what was typed beside them.
    const isFirstWords = note.rawText === "";
    transcribeNote(id).then((isPlaced) => { if (!isPlaced) toast(t("voiceTextKept")); return processNote(id, null, isFirstWords); }, (error: unknown) => {
      console.warn("transcribe", error);
      if (error instanceof SilentRecording) Alert.alert(t("noSpeech"), t("noSpeechText"));
      else Alert.alert(t("transcribeFailed"), t("transcribeFailedText"));
    }).finally(() => setReading(false));
  };
  const askListen = () => note.body.trim() === "" ? listen() : Alert.alert(t("replaceText"), t("replaceTextHint"), [{ text: t("cancel"), style: "cancel" }, { text: t("replace"), style: "destructive", onPress: listen }]);
  const sortAgain = () => { void processNote(id).then(() => router.push(`/sorted/${id}`)); };
  const ask = () => {
    setHinted(false);
    router.push({ pathname: "/ask/[id]", params: selection === null ? { id } : { id, from: selection.from, to: selection.to } });
  };
  const replacePart = (text: string) => {
    setPart(null);
    if (part !== null) replaceText(id, part.body, applyEdit(part.body, part, "translate", text), t("noteChanged"));
  };
  const tools: { icon: IconName; label: PlainKey; run: () => void }[] = [
    { icon: "bell", label: "remind", run: remind }, { icon: "image", label: "photo", run: addPhotos },
    { icon: dictation.state === "on" ? "stop" : "mic", label: dictation.state === "on" ? "dictateStop" : "dictate", run: dictation.toggle },
  ];
  return (
    <Screen>
      <TopBar back right={(
        <>
          <IconButton icon="pin" label={t(note.pinned ? "unpin" : "pin")} isOn={note.pinned} onPress={() => togglePin(note)} />
          <IconButton icon="share" label={t("share")} onPress={share} />
          <IconButton icon="more" label={t("more")} onPress={() => setPanel("more")} />
        </>
      )} />
      {note.deletedAt === null ? null : <Banner icon="trash" title={t("inTrash")} action={t("restore")} onAction={() => bringNoteBack(id)} />}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: hasKeyboard ? 64 : 32, gap: 14 }}>
          <Chips wrap inset={0}>
            <Chip icon={(folder?.icon as IconName | undefined) ?? "inbox"} tail="down" title={folder?.name ?? t("noFolder")} isOn={folder !== null} onPress={() => setPanel("folder")} />
            {note.tags.map((tag) => <Chip key={tag} title={`#${tag}`} onPress={() => setPanel("tags")} />)}
            {note.isExample ? <View style={{ justifyContent: "center" }}><Badge title={t("example")} /></View> : null}
            <Chip icon="plus" title={note.tags.length === 0 ? t("tags") : undefined} label={t("newTag")} onPress={() => setPanel("tags")} />
          </Chips>
          <LinesInput value={note.title} onChangeText={(title) => updateNote(id, { title: title.replace(/\n/g, " ") })} placeholder={t("title")} placeholderTextColor={c.textFaint} selectionColor={c.accent} submitBehavior="blurAndSubmit" accessibilityLabel={note.title === "" ? undefined : t("title")}
            keyboardAppearance={theme.dark ? "dark" : "light"} style={[textStyle(theme, "title"), { color: c.text, padding: 0 }]} />
          <View style={{ marginTop: -8 }}><SortedBy note={note} before={`${dayTime(note.createdAt, false)}, ${t(`via_${note.source}`)}`} /></View>
          {note.audioFile === null ? null : <Player file={note.audioFile} ms={note.audioMs} />}
          {isSorting || isReading ? <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><ActivityIndicator color={c.accent} /><Txt v="label" color="textMuted">{t(isReading ? "transcribing" : "sorting")}</Txt></View> : null}
          {note.audioFile !== null && note.body === "" && !isSorting && !isReading ? (
            <View style={{ marginHorizontal: -20 }}><Banner icon="mic" title={t("noTranscript")} action={t("transcribe")} onAction={listen} /></View>
          ) : null}
          {note.sortState === "failed" ? <View style={{ marginHorizontal: -20 }}><Banner icon="alert" title={t("sortFailed")} text={t("sortFailedText")} action={t("retry")} onAction={() => void processNote(id)} /></View> : null}
          {isHinted && !isSorting ? <View style={{ marginHorizontal: -20 }}><Banner icon="comb" title={t("askHint")} action={t("ask")} onAction={ask} second={t("notNow")} onSecond={() => setHinted(false)} /></View> : null}
          <BodyEditor key={note.id} ref={editor} body={note.body} onChange={(body) => updateNote(id, { body })} onSelect={setSelection} placeholder={t("typeThoughtLong")} />
          <OrderStrip note={note} inset={0} />
          {images.length === 0 ? null : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {images.map((image) => (
                <Pressable key={image.id} onPress={() => router.push({ pathname: "/image/[id]", params: { id: image.id } })} accessibilityRole="imagebutton" accessibilityLabel={image.ocrText === "" ? t("photo") : image.ocrText.slice(0, 100)} style={{ width: images.length === 1 ? "100%" : "48.5%" }}>
                  <Image source={{ uri: mediaUri(image.file) }} style={{ width: "100%", aspectRatio: images.length === 1 ? Math.max(0.7, image.width / Math.max(1, image.height)) : 1, borderRadius: r.md }} contentFit="cover" />
                </Pressable>
              ))}
            </View>
          )}
          {items.length === 0 ? null : <View style={{ marginHorizontal: -20 }}><List>{items.map((item) => <PlanRow key={item.id} item={item} now={now} showDate />)}</List></View>}
          {isSorting || note.deletedAt !== null ? null : <View style={{ marginHorizontal: -20 }}><OfferRows noteId={id} now={now} /></View>}
          {note.updatedAt - note.createdAt > 60_000 ? <Txt v="caption" color="textFaint">{t("editedAt", { time: dayTime(note.updatedAt, false) })}</Txt> : null}
        </ScrollView>
        {dictation.state === "off" ? null : (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.accentSoft }} accessibilityLiveRegion="polite">
            <Icon name="mic" size={20} color="record" /><Txt numberOfLines={3} style={{ flex: 1 }}>{dictation.state === "reading" ? t("transcribing") : said === "" ? t("speakNow") : said}</Txt>
          </View>
        )}
        {part === null ? null : <TranslateCard key={`${part.from}-${part.to}`} text={toEditor(part.body.slice(part.from, part.to))} onReplace={replacePart} onClose={() => setPart(null)} />}
        {/* WHY not the floating capsule of the tabs: it looked like the same bar with other words in it. This one belongs to the page. */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 8, paddingRight: 16, paddingTop: 8, paddingBottom: hasKeyboard ? 8 : bottom, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
          <HideKeyboard style={{ position: "absolute", right: 16, top: -54 }} />
          <Tool icon="list" label={t("checklist")} onPress={() => editor.current?.addCheck()} />
          {tools.map(({ icon, label, run: act }) => <Tool key={label} icon={icon} label={t(label)} onPress={act} />)}
          <Pressable onPress={ask} accessibilityRole="button" accessibilityLabel={t("ask")} style={(state) => ({ flexDirection: "row", alignItems: "center", gap: 6, height: 46, marginLeft: 8, paddingHorizontal: 14, borderRadius: r.pill, backgroundColor: c.accent, opacity: state.pressed ? 0.8 : 1 })}>
            <Icon name="comb" size={20} color="accentText" /><Txt weight="600" color="accentText" maxFontSizeMultiplier={1.2} style={{ fontSize: 15 }}>{t("change")}</Txt>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <ChooseFolder isOpen={panel === "folder"} selected={note.folderId} onClose={() => setPanel(null)} onPick={(folderId) => updateNote(id, { folderId })} />
      <ChooseTags isOpen={panel === "tags"} tags={note.tags} onClose={() => setPanel(null)} onChange={(tags) => setTags(id, tags)} />
      <Panel isOpen={panel === "more"} title={t("more")} onClose={() => setPanel(null)}>
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, alignItems: "center" }}>
          <Txt v="label" color="textMuted" style={{ flex: 1 }}>{t("color")}</Txt>
          {[null, ...NOTE_COLORS].map((color) => (
            <Pressable key={color ?? "none"} hitSlop={5} onPress={() => updateNote(id, { color })} accessibilityRole="radio" accessibilityState={{ checked: note.color === color }} accessibilityLabel={t(`color_${color ?? "none"}`)}
              style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: color === null ? "transparent" : labelColor(color, theme), borderWidth: note.color === color ? 3 : color === null ? 1.5 : 0, borderColor: note.color === color ? c.text : c.textFaint }}>
              {color === null ? <Icon name="x" size={16} color="textFaint" /> : null}
            </Pressable>
          ))}
        </View>
        <List>
          <Row icon="refresh" title={t("sortAgain")} disabled={isSorting} onPress={run(sortAgain)} />
          <Row icon="text" title={t("copyText")} onPress={run(() => { void Clipboard.setStringAsync(noteText(note)).then(() => toast(t("copied"))); })} />
          {note.audioFile === null ? null : <Row icon="mic" title={t("transcribeAgain")} onPress={run(askListen)} />}
          {note.rawText !== "" && note.rawText !== note.body ? <Row icon="undo" title={t("originalText")} onPress={run(() => replaceText(id, note.body, note.rawText, t("originalRestored")))} /> : null}
          {previous !== null && previous !== note.body && previous !== note.rawText ? <Row icon="undo" title={t("previousText")} onPress={run(() => replaceText(id, note.body, previous, t("noteChanged")))} /> : null}
          {note.deletedAt === null ? <Row icon="trash" danger title={t("deleteNote")} onPress={run(() => { moveToTrash(note); if (router.canGoBack()) router.back(); else router.replace("/"); })} /> : <Row icon="undo" title={t("restore")} onPress={run(() => bringNoteBack(id))} />}
        </List>
      </Panel>
    </Screen>
  );
}

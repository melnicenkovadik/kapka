import { getRecordingPermissionsAsync } from "expo-audio";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, ScrollView, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { HideKeyboard } from "@/features/bars";
import { BodyEditor, type BodyEditorRef } from "@/features/body-editor";
import { choosePictures } from "@/features/pictures";
import { useI18n } from "@/i18n";
import { capture, captureRecording, hearDraft, type Picture } from "@/services/capture";
import { deleteDraft, listDrafts, readDraft, saveDraftPage } from "@/services/files";
import { cheer } from "@/services/plans";
import { askSpeech } from "@/services/speech";
import { Banner, Chip, IconButton, Mini, Screen } from "@/ui/kit";
import { showProblem } from "@/ui/toast";

type Params = { folder?: string; /** A recording that goes on as text. */ draft?: string; /** What was written before the page with the microphone. */ text?: string; pictures?: string; mic?: "off" | "broken" };

export default function TextCapture() {
  const { t } = useI18n();
  const { draft, mic, ...params } = useLocalSearchParams<Params>();
  const [start] = useState(() => (draft === undefined ? null : readDraft(draft)));
  const folder = params.folder ?? start?.page?.folderId ?? null;
  /** The folder of this page on the disk: of the recording it goes on from, or its own. */
  const [draftId] = useState(() => draft ?? randomUUID());
  const hasSound = start !== null && start.bytes.length > 0;
  const [heard, setHeard] = useState<string | null>(() => (start === null || start.text === "" ? null : start.text));
  const [body, setBody] = useState(() => start?.page?.body ?? (start === null ? (params.text ?? "") : [start.typed ?? "", start.text].filter((part) => part !== "").join("\n\n")));
  const [pictures, setPictures] = useState<Picture[]>(() => (params.pictures === undefined ? (start?.page?.pictures ?? []) : (JSON.parse(params.pictures) as Picture[])));
  const editor = useRef<BodyEditorRef>(null);
  const isEmpty = body.trim() === "" && pictures.length === 0 && draft === undefined;
  useEffect(() => {
    if (draft === undefined || !hasSound || readDraft(draft).text !== "") return;
    let isHere = true;
    // Kapka's own recogniser writes after the recording, so the words come a moment later.
    hearDraft(draft).then((said) => {
      if (!isHere) return;
      setHeard(said);
      if (said !== null && said !== "") setBody((typed) => (typed.trim() === "" ? said : `${said}\n${typed}`));
    }, (error: unknown) => console.warn("draft", error));
    return () => { isHere = false; };
  }, [draft, hasSound]);
  // WHY at every leaving: iOS closes the app when a switch changes in its Settings, where this page itself sends the person. Home offers the draft at the next start.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      // Everything was erased: the draft of an earlier leaving would bring it back.
      if (isEmpty) { if (listDrafts().includes(draftId)) deleteDraft(draftId); return; }
      try { saveDraftPage(draftId, { body, folderId: folder, pictures }, heard ?? ""); } catch (error: unknown) { console.warn("draft", error); }
    });
    return () => subscription.remove();
  }, [draftId, body, folder, pictures, heard, isEmpty]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const forget = () => { if (listDrafts().includes(draftId)) deleteDraft(draftId); };
  const save = () => {
    const id = start === null ? capture({ source: body.trim() === "" ? "image" : "text", body, folderId: folder, pictures }) : captureRecording(draftId, body, pictures, heard);
    forget();
    cheer();
    router.replace(`/sorted/${id}`);
  };
  const close = () => {
    if (isEmpty) {
      forget();
      return leave();
    }
    Alert.alert(t("unsavedTitle"), undefined, [
      { text: t("keepEditing"), style: "cancel" }, { text: t("delete"), style: "destructive", onPress: () => { forget(); leave(); } }, { text: t("save"), onPress: save },
    ]);
  };
  const turnOnMic = async () => {
    const { canAskAgain, granted } = await getRecordingPermissionsAsync();
    if (!granted && !canAskAgain) return void Linking.openSettings();
    if (!granted && !(await askSpeech()).granted) return;
    forget();
    router.replace({ pathname: "/capture/voice", params: { text: body.trim(), pictures: JSON.stringify(pictures) } });
  };
  const addPhoto = () => {
    const add = (from: "library" | "camera") => () => void choosePictures(from).then((more) => setPictures((before) => [...before, ...more]));
    Alert.alert(t("addPicture"), undefined, [{ text: t("fromLibrary"), onPress: add("library") }, { text: t("fromCamera"), onPress: add("camera") }, { text: t("cancel"), style: "cancel" }]);
  };
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 8, paddingRight: 16, minHeight: 52 }}>
        <IconButton icon="x" label={t("close")} onPress={close} />
        <Mini solid={!isEmpty} title={t("save")} disabled={isEmpty} onPress={save} />
      </View>
      {mic === undefined ? null : <View style={{ paddingTop: 8 }}><Banner icon="mic" title={t(mic === "off" ? "micOff" : "recorderFailed")} action={mic === "off" ? t("turnOn") : undefined} onAction={() => { turnOnMic().catch(showProblem); }} /></View>}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <BodyEditor ref={editor} body={body} onChange={setBody} autoFocus placeholder={t("sayExample")} minHeight={240} />
        </ScrollView>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Chip icon={pictures.length === 0 ? "image" : "check"} title={pictures.length === 0 ? t("photo") : `${t("photo")}, ${pictures.length}`} onPress={addPhoto} />
          <Chip icon="list" label={t("checklist")} onPress={() => editor.current?.addCheck()} />
          <HideKeyboard style={{ marginLeft: "auto" }} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

import { getDocumentAsync } from "expo-document-picker";
import { shareAsync } from "expo-sharing";
import { useState } from "react";
import { ActivityIndicator, Alert } from "react-native";
import { countMedia, countNotes } from "@/db/notes";
import { databaseSize, useLive } from "@/db/client";
import { SettingsPage } from "@/features/settings-page";
import { useI18n } from "@/i18n";
import { deleteEverything, exportJson, exportMarkdown, importJson } from "@/services/backup";
import { mediaSize } from "@/services/files";
import { List, Note, Row, Section } from "@/ui/kit";
import { showProblem, toast } from "@/ui/toast";

type Job = "json" | "markdown" | "import";
const sizes = () => ({ notes: countNotes(), ...countMedia(), database: databaseSize(), media: mediaSize() });

export default function DataSettings() {
  const { t, lang } = useI18n();
  const [job, setJob] = useState<Job | null>(null);
  const { notes, images, recordings, database, media } = useLive(sizes);
  const megabytes = (bytes: number) => t("megabytes", { n: (bytes / 1_048_576).toLocaleString(lang, { maximumFractionDigits: 1 }) });
  const start = (name: Job, action: () => Promise<void>) => () => {
    setJob(name);
    action().catch((error: unknown) => {
      console.warn(name, error);
      Alert.alert(t(name === "import" ? "importFailed" : "exportFailed"), name === "import" ? t("importFailedText") : undefined);
    }).finally(() => setJob(null));
  };
  const send = (make: () => Promise<string>, mimeType: string) => async () => {
    // Give the spinner a frame before the heavy work.
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    await shareAsync(await make(), { mimeType });
  };
  const load = async () => {
    const picked = await getDocumentAsync({ type: "application/json", copyToCacheDirectory: true });
    const file = picked.assets?.[0];
    if (file === undefined) return;
    const isSure = await new Promise<boolean>((resolve) => { Alert.alert(t("importJson"), t("importJsonText"), [{ text: t("cancel"), style: "cancel", onPress: () => resolve(false) }, { text: t("continue"), onPress: () => resolve(true) }]); });
    if (!isSure) return;
    const added = await importJson(file.uri);
    toast(added === 0 ? t("importNothing") : t("imported", { n: added }));
  };
  const wipe = () => Alert.alert(t("wipeTitle"), t("wipeText", { n: notes }), [
    { text: t("cancel"), style: "cancel" },
    { text: t("continue"), style: "destructive", onPress: () => Alert.alert(t("wipeSure"), t("wipeSureText"), [
      { text: t("cancel"), style: "cancel" }, { text: t("wipe"), style: "destructive", onPress: () => { deleteEverything().then(() => toast(t("wiped")), showProblem); } },
    ]) },
  ]);
  const spinner = (name: Job) => (job === name ? <ActivityIndicator /> : undefined);
  return (
    <SettingsPage title={t("dataAndExport")}>
      <Section title={t("storage")} />
      <List>
        <Row icon="text" title={t("notesAndPlans")} sub={t("notesCount", { n: notes })} value={megabytes(database)} />
        <Row icon="image" title={t("soundAndPhotos")} sub={[recordings > 0 ? t("recordingsCount", { n: recordings }) : null, images > 0 || recordings === 0 ? t("imagesCount", { n: images }) : null].filter((part) => part !== null).join(", ")} value={megabytes(media)} />
      </List>
      <Section title={t("export")} />
      <List>
        <Row icon="download" title={t("exportJson")} sub={t("exportJsonText")} wrap trail={spinner("json")} disabled={job !== null} onPress={start("json", send(exportJson, "application/json"))} />
        <Row icon="text" title={t("exportMarkdown")} sub={t("exportMarkdownText")} wrap trail={spinner("markdown")} disabled={job !== null}
          onPress={start("markdown", send(exportMarkdown, "application/zip"))} />
      </List>
      <Note>{t("storageNote")}</Note>
      <Section title={t("import")} />
      <List><Row icon="upload" title={t("importJson")} sub={t("importJsonText")} wrap trail={spinner("import")} disabled={job !== null} onPress={start("import", load)} /></List>
      <Section title={t("dangerZone")} />
      <List><Row icon="trash" danger title={t("wipe")} onPress={wipe} /></List>
    </SettingsPage>
  );
}

import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useDeferredValue, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useLive, write } from "@/db/client";
import { listFolders } from "@/db/folders";
import { kvGet, kvSet } from "@/db/kv";
import { listNotes, listTags, type NoteFilter } from "@/db/notes";
import { listDone, listOpen, type Reminder } from "@/db/reminders";
import { NoteRow, SOURCE_ICON, useFolderMap } from "@/features/note-row";
import { PlanRow } from "@/features/plan-row";
import { useNow } from "@/features/use-now";
import { useI18n } from "@/i18n";
import { SOURCES, type NoteSource } from "@/lib/types";
import { useCanAskAll } from "@/services/ask-all";
import { awardFirstUse } from "@/services/progress";
import { Cell, Chip, Chips, Empty, Field, List, Row, Screen, Section } from "@/ui/kit";
import { Txt } from "@/ui/text";

const RECENT = 6;
const readRecent = (): string[] => JSON.parse(kvGet("recentSearches") ?? "[]") as string[];
const remember = (query: string): void => {
  if (query.trim().length < 2) return;
  write(() => kvSet("recentSearches", JSON.stringify([query.trim(), ...readRecent().filter((item) => item !== query.trim())].slice(0, RECENT))));
  awardFirstUse("search");
};

const listFound = (): Reminder[] => [...listOpen(), ...listDone()];

export default function Search() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ tag?: string }>();
  const now = useNow();
  const canAsk = useCanAskAll();
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  const [tag, setTag] = useState(params.tag ?? null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [source, setSource] = useState<NoteSource | null>(null);
  const [hasReminder, setHasReminder] = useState(false);
  const [pinned, setPinned] = useState(false);
  const folders = useLive(listFolders);
  const folderMap = useFolderMap();
  const tags = useLive(listTags);
  const recent = useLive(readRecent);
  const isIdle = query === "" && tag === null && folderId === null && source === null && !hasReminder && !pinned;
  const notes = useLive(useCallback(() => {
    if (isIdle) return [];
    const filter: NoteFilter = { query, tag: tag ?? undefined, folderId: folderId ?? undefined, source: source ?? undefined, hasReminder: hasReminder || undefined, pinned: pinned || undefined };
    return listNotes(filter);
  }, [isIdle, query, tag, folderId, source, hasReminder, pinned]));
  const words = query.toLowerCase().split(/\s+/);
  const reminders = useLive(listFound).filter((item) => query !== "" && tag === null && folderId === null && source === null && !pinned && words.every((word) => item.title.toLowerCase().includes(word))).slice(0, 30);
  const reset = () => { setTag(null); setFolderId(null); setSource(null); setHasReminder(false); setPinned(false); };
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 6 }}>
        <Field icon="search" value={text} onChangeText={setText} autoFocus={params.tag === undefined} placeholder={t("searchHint")} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false} onSubmitEditing={() => remember(query)} style={{ flex: 1 }} />
        <Pressable onPress={() => { remember(query); if (router.canGoBack()) router.back(); else router.replace("/"); }} hitSlop={12} accessibilityRole="button"><Txt v="label" color="accent">{t("cancel")}</Txt></Pressable>
      </View>
      <Chips>
        <Chip title={t("everywhere")} isOn={tag === null && folderId === null && source === null && !hasReminder && !pinned} onPress={reset} />
        {tag === null ? null : <Chip title={`#${tag}`} tail="x" isOn onPress={() => setTag(null)} />}
        <Chip icon="bell" title={t("filter_reminders")} isOn={hasReminder} onPress={() => setHasReminder(!hasReminder)} />
        <Chip icon="pin" title={t("filter_pinned")} isOn={pinned} onPress={() => setPinned(!pinned)} />
        {SOURCES.map((value) => <Chip key={value} icon={SOURCE_ICON[value]} title={t(`filter_${value}`)} isOn={source === value} onPress={() => setSource(source === value ? null : value)} />)}
        {folders.map((folder) => <Chip key={folder.id} title={folder.name} isOn={folderId === folder.id} onPress={() => setFolderId(folderId === folder.id ? null : folder.id)} />)}
      </Chips>
      <FlatList
        data={notes} keyExtractor={(note) => note.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={notes.length > 0 ? <Section title={t("notesCount", { n: notes.length })} /> : null}
        renderItem={({ item, index }) => <Cell isFirst={index === 0} isLast={index === notes.length - 1}><NoteRow note={item} query={query} folder={item.folderId === null ? undefined : folderMap.get(item.folderId)} /></Cell>}
        ListFooterComponent={reminders.length === 0 ? null : <><Section title={t("remindersCount", { n: reminders.length })} /><List>{reminders.map((item) => <PlanRow key={item.id} item={item} now={now} showDate query={query} />)}</List></>}
        ListEmptyComponent={isIdle ? (
          <View style={{ gap: 4 }}>
            {recent.length === 0 ? null : <><Section title={t("recentSearches")} action={t("clear")} onAction={() => write(() => kvSet("recentSearches", "[]"))} /><List>{recent.map((item) => <Row key={item} icon="clock" title={item} onPress={() => setText(item)} />)}</List></>}
            {tags.length === 0 ? null : <><Section title={t("tags")} /><Chips wrap>{tags.slice(0, 20).map((item) => <Chip key={item.tag} title={`#${item.tag}`} count={item.count} onPress={() => setTag(item.tag)} />)}</Chips></>}
          </View>
        ) : reminders.length > 0 ? null : (
          <>
            <Empty title={t("nothingFound")} text={t("nothingFoundText")} />
            {canAsk && query !== "" ? <List><Row icon="drop" wrap chevron title={t("askAllFor", { query })} onPress={() => router.push({ pathname: "/ask-all", params: { text: query } })} /></List> : null}
          </>
        )}
      />
    </Screen>
  );
}

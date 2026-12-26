import { useMemo, useRef, useState, type ReactElement } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Note } from "@/db/notes";
import { useI18n, type I18n } from "@/i18n";
import { dayKey } from "@/lib/dates";
import { useTheme } from "@/theme/theme";
import { Cell, Paper, Section } from "@/ui/kit";
import { useBarInset } from "./bars";
import { NoteRow, useFolderMap } from "./note-row";

type NoteItem = { key: string; kind: "bar" } | { key: string; kind: "header"; title: string; isFirst: boolean } | { key: string; kind: "note"; note: Note; isFirst: boolean; isLast: boolean };
/** Pinned first, then one group per day. */
const groupNotes = (notes: Note[], { t, day }: I18n): NoteItem[] => {
  const groups = new Map<string, { title: string; notes: Note[] }>();
  for (const note of notes) {
    const key = note.pinned ? "pinned" : dayKey(note.createdAt);
    const group = groups.get(key) ?? { title: note.pinned ? t("pinned") : day(note.createdAt), notes: [] };
    group.notes.push(note);
    groups.set(key, group);
  }
  return [...groups].flatMap(([key, group], at): NoteItem[] => [
    { key, kind: "header", title: group.title, isFirst: at === 0 },
    ...group.notes.map((note, index): NoteItem => ({ key: note.id, kind: "note", note, isFirst: index === 0, isLast: index === group.notes.length - 1 })),
  ]);
};

type Props = {
  notes: Note[]; empty: ReactElement;
  /** Scrolls away. */ header?: ReactElement; /** Stays at the top once the header is gone. */ bar?: ReactElement;
  /** Inside a folder its own name on every row says nothing. */ hideFolder?: boolean;
};
export const NoteList = ({ notes, empty, header, bar, hideFolder = false }: Props) => {
  const lang = useI18n();
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const folders = useFolderMap();
  const inset = useBarInset();
  const [isStuck, setStuck] = useState(false);
  const height = useRef(0);
  const items = useMemo((): NoteItem[] => [...(bar === undefined ? [] : [{ key: "bar", kind: "bar" as const }]), ...groupNotes(notes, lang)], [notes, lang, bar]);
  return (
    <FlatList
      data={items} keyExtractor={(item) => item.key} contentContainerStyle={{ paddingBottom: inset, flexGrow: 1 }} keyboardShouldPersistTaps="handled" initialNumToRender={14} showsVerticalScrollIndicator={false}
      ListHeaderComponent={header === undefined ? undefined : <View onLayout={({ nativeEvent }) => { height.current = nativeEvent.layout.height; }}>{header}</View>}
      stickyHeaderIndices={bar === undefined ? undefined : [header === undefined ? 0 : 1]} scrollEventThrottle={32} onScroll={bar === undefined ? undefined : ({ nativeEvent }) => setStuck(nativeEvent.contentOffset.y > height.current)}
      ListEmptyComponent={bar === undefined ? empty : undefined} ListFooterComponent={bar !== undefined && notes.length === 0 ? empty : undefined}
      renderItem={({ item }) => item.kind === "bar" ? (
        <View>
          {/* Rows go under it, so it needs the page with its grid as a background. */}
          {isStuck ? <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, overflow: "hidden", backgroundColor: c.bg }}><View style={{ height: 1000, marginTop: -top }}><Paper /></View></View> : null}
          {bar}
        </View>
      ) : item.kind === "header"
        ? <Section title={item.title} first={item.isFirst} />
        : <Cell isFirst={item.isFirst} isLast={item.isLast}><NoteRow note={item.note} folder={hideFolder || item.note.folderId === null ? undefined : folders.get(item.note.folderId)} /></Cell>}
    />
  );
};

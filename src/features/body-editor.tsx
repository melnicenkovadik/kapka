import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Pressable, View, type TextInput } from "react-native";
import { useI18n } from "@/i18n";
import type { Range } from "@/lib/ask";
import { addCheck, blocksOf, endOfChange, eraseBefore, splitCheck, toggleCheck, typeInto, type Block, type Caret, type Edited } from "@/lib/checklist";
import { tap } from "@/services/plans";
import { useTheme } from "@/theme/theme";
import { Check } from "@/ui/kit";
import { LinesInput } from "@/ui/lines-input";
import { textStyle } from "@/ui/text";

export type BodyEditorRef = {
  /** A new line with a box where the cursor is. */
  addCheck: () => void;
  /** A place in the focused field as a place in the body. */
  toBody: (range: Range) => Range;
};
type Props = { ref?: Ref<BodyEditorRef>; body: string; onChange: (body: string) => void; onSelect?: (range: Range | null) => void; placeholder: string; autoFocus?: boolean; minHeight?: number };

/** Milliseconds for the change that a Backspace makes to arrive. */
const ERASE_WAIT = 30;

/** The text of a note. Lines with boxes are real boxes while typing too, each with its own field; the rest is ordinary text. */
export const BodyEditor = ({ ref, body, onChange, onSelect, placeholder, autoFocus = false, minHeight = 160 }: Props) => {
  const { t } = useI18n();
  const theme = useTheme();
  const { c } = theme;
  const blocks = blocksOf(body);
  const fields = useRef<(TextInput | null)[]>([]);
  const active = useRef<{ index: number; from: number; to: number } | null>(null);
  const [caret, setCaret] = useState<Caret | null>(null);
  // WHY: several keys can come before the next render (a held Backspace), and each must see what the one before it did.
  const latest = useRef(body);
  useEffect(() => { latest.current = body; }, [body]);

  useEffect(() => {
    if (caret === null) return;
    const now = blocksOf(body);
    const index = now.findIndex(({ line, lines }) => caret.line >= line && caret.line < line + lines);
    const block = now[index];
    if (block === undefined) return;
    const before = block.text.split("\n").slice(0, caret.line - block.line).reduce((sum, line) => sum + line.length + 1, 0);
    const field = fields.current[index];
    const at = before + caret.col;
    // iOS does not report a cursor that the app itself has moved.
    active.current = { index, from: at, to: at };
    field?.focus();
    // An empty field has the cursor in its only place already; a late command would throw a fast typist back to the start.
    if (block.text !== "") field?.setSelection(at, at);
    // Only a change made here moves the cursor; typing keeps its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caret]);

  const apply = (edited: Edited) => {
    latest.current = edited.body;
    onChange(edited.body);
    if (edited.caret !== null) setCaret({ ...edited.caret });
  };
  /** The block as it is after the last key, when it is still of the same kind. */
  const fresh = (index: number, kind: Block["kind"]): Block | undefined => {
    const block = blocksOf(latest.current)[index];
    return block?.kind === kind ? block : undefined;
  };
  const lineOfCursor = (): number | null => {
    const block = active.current === null ? undefined : blocksOf(latest.current)[active.current.index];
    return block === undefined || active.current === null ? null : block.line + block.text.slice(0, active.current.from).split("\n").length - 1;
  };
  useImperativeHandle(ref, () => ({
    addCheck: () => apply(addCheck(latest.current, lineOfCursor())),
    toBody: ({ from, to }) => {
      const at = blocks[active.current?.index ?? 0]?.at ?? 0;
      return { from: at + from, to: at + to };
    },
  }));

  const field = (block: Block, index: number) => (
    <LinesInput
      ref={(node) => { fields.current[index] = node; }} testID={index === 0 ? "note-body" : undefined} value={block.text} scrollEnabled={false} autoFocus={autoFocus && index === 0}
      onChangeText={(text) => {
        const now = fresh(index, block.kind); if (now === undefined) return;
        // iOS leaves out some of its cursor events while somebody types fast, so the change itself tells where the cursor is.
        const at = endOfChange(now.text, text);
        active.current = { index, from: at, to: at };
        apply(typeInto(latest.current, now, text));
      }}
      onFocus={() => { if (active.current?.index !== index) active.current = { index, from: block.text.length, to: block.text.length }; }}
      onBlur={() => { if (active.current?.index === index) active.current = null; onSelect?.(null); }}
      onSelectionChange={({ nativeEvent: { selection: { start, end } } }) => {
        active.current = { index, from: start, to: end };
        onSelect?.(end > start ? { from: block.at + start, to: block.at + end } : null);
      }}
      onKeyPress={({ nativeEvent: { key } }) => {
        const before = key === "Backspace" ? fresh(index, block.kind) : undefined;
        if (before === undefined) return;
        // WHY: the known cursor can be one key behind, and the change can be late. Only a cursor at the start and a text that stayed as it was, together, mean a Backspace at the beginning.
        setTimeout(() => {
          const now = active.current?.index === index && active.current.to === 0 ? fresh(index, block.kind) : undefined;
          const edited = now === undefined || now.text !== before.text || now.line !== before.line ? null : eraseBefore(latest.current, now);
          if (edited !== null) apply(edited);
        }, ERASE_WAIT);
      }}
      {...(block.kind === "check" ? { submitBehavior: "submit" as const, onSubmitEditing: () => { const now = fresh(index, "check"); if (now !== undefined) apply(splitCheck(latest.current, now, active.current?.to ?? now.text.length)); } } : {})}
      placeholder={block.kind === "check" ? t("newItem") : body === "" ? placeholder : undefined} placeholderTextColor={c.textFaint} selectionColor={c.accent} keyboardAppearance={theme.dark ? "dark" : "light"}
      accessibilityLabel={t(block.kind === "check" ? "newItem" : "noteText")}
      style={[textStyle(theme, "body"), { color: block.done ? c.textFaint : c.text, padding: 0, paddingTop: 0, textAlignVertical: "top" }, block.done && { textDecorationLine: "line-through" }, block.kind === "check" && { flex: 1 }]}
    />
  );
  return (
    // A tap below the text continues it, as on paper.
    <Pressable accessible={false} style={{ minHeight }} onPress={() => { const last = blocks[blocks.length - 1]; if (last !== undefined) setCaret({ line: last.line + last.lines - 1, col: last.text.length - (last.text.lastIndexOf("\n") + 1) }); }}>
      {blocks.map((block, index) => block.kind === "text" ? <View key={index} style={{ marginTop: index > 0 ? 6 : 0 }}>{field(block, index)}</View> : (
        <View key={index} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 6 }}>
          <Check isOn={block.done} label={block.text === "" ? t("newItem") : block.text} onPress={() => { tap(); apply({ body: toggleCheck(latest.current, block.line), caret: null }); }} />
          {field(block, index)}
        </View>
      ))}
    </Pressable>
  );
};

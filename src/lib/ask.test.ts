import { describe, expect, it } from "vitest";
import { appendSpeech, applyEdit, parseTitles, withoutEmpty } from "./ask";
import { checklistFrom, titlesFrom } from "./heuristic";

const NOW = new Date(2026, 11, 24, 10, 0);
const all = (body: string) => ({ from: 0, to: body.length });

describe("applyEdit", () => {
  it("replaces only the selection", () => expect(applyEdit("one two three", { from: 4, to: 7 }, "fix", "2")).toBe("one 2 three"));
  it("a summary takes the place of the text", () => {
    expect(applyEdit("long text", all("long text"), "summarize", "short")).toBe("short");
    expect(applyEdit("one two three", { from: 4, to: 7 }, "summarize", "2")).toBe("one 2 three");
  });
  it("empty boxes and gaps go away, boxes with words and a dash in a sentence stay", () => expect(withoutEmpty("- [ ] \nMilk\n\n\n\n- [x] bread\n- [ ]\n-\n- [x] \ncome - go\n")).toBe("Milk\n\n- [x] bread\ncome - go"));
  it("continues a sentence on the same line", () => expect(applyEdit("It rained.\n", all("It rained.\n"), "continue", "Then it stopped.")).toBe("It rained. Then it stopped."));
  it("continues a list on a new line", () => expect(applyEdit("- [ ] milk", all("- [ ] milk"), "continue", "- [ ] bread")).toBe("- [ ] milk\n- [ ] bread"));
  it("continues a selection in the middle", () => expect(applyEdit("One. Two.", { from: 0, to: 4 }, "continue", "More.")).toBe("One. More. Two."));
  it("gives a checklist its own lines", () => expect(applyEdit("a milk, bread b", { from: 2, to: 13 }, "checklist", "- [ ] milk\n- [ ] bread")).toBe("a \n- [ ] milk\n- [ ] bread\n b"));
});

describe("appendSpeech", () => {
  it("closes the open sentence", () => expect(appendSpeech("Buy milk\n", "Call mum")).toBe("Buy milk. Call mum"));
  it("keeps a closed one", () => expect(appendSpeech("Buy milk!", "Call mum")).toBe("Buy milk! Call mum"));
  it("goes on with a lower-case word", () => expect(appendSpeech("Buy milk", "and bread")).toBe("Buy milk and bread"));
  it("starts a line after a list", () => expect(appendSpeech("- [ ] milk", "Call mum")).toBe("- [ ] milk\nCall mum"));
  it("starts an empty note", () => expect(appendSpeech("", "Call mum")).toBe("Call mum"));
});

describe("answers of a model", () => {
  it("titles lose numbers, quotes and repeats", () => expect(parseTitles("1. \"Flat\"\n2) Flat\n- «Квартира на Подолі».\n\nThird")).toEqual(["Flat", "Квартира на Подолі", "Third"]));
});

describe("without a model", () => {
  it("splits plans into boxes", () => expect(checklistFrom("Завтра о 9 купити молоко, а в п'ятницю подзвонити мамі. Забрати посилку", NOW).split("\n")).toHaveLength(3));
  it("splits an enumeration", () => expect(checklistFrom("купити молоко, хліб і яйця", NOW)).toBe("- [ ] Молоко\n- [ ] Хліб\n- [ ] Яйця"));
  it("9: loses neither the date of a list nor a number in brackets", () => {
    expect(checklistFrom("Buy milk, bread and eggs tomorrow at 11:00.\nReference [4567]", NOW)).toBe("Buy tomorrow at 11:00:\n- [ ] Milk\n- [ ] Bread\n- [ ] Eggs\n- [ ] Reference [4567]");
    expect(checklistFrom("По дорозі додому завтра о 9 купити молоко, хліб і яйця", NOW)).toBe("По дорозі додому купити завтра о 9:\n- [ ] Молоко\n- [ ] Хліб\n- [ ] Яйця");
    expect(checklistFrom("- [ ] \nmilk", NOW)).toBe("- [ ] Milk");
  });
  it("keeps ready boxes", () => expect(checklistFrom("- [x] milk\n- bread", NOW)).toBe("- [x] milk\n- [ ] Bread"));
  it("finds nothing in an empty text", () => expect(checklistFrom(" \n", NOW)).toBe(""));
  it("offers different titles", () => {
    const titles = titlesFrom({ text: "Завтра о 9 купити молоко, а в п'ятницю подзвонити мамі", locale: "uk-UA", now: NOW, timezone: "Europe/Kyiv", source: "text", folders: [] });
    expect(titles.length).toBeGreaterThan(1);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

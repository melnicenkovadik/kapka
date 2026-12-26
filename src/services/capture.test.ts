import { beforeEach, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  kv: new Map<string, string>(), canHear: true, ms: 5000, processNote: vi.fn(),
  settings: { speechEngine: "phone", demoSpeech: false },
  note: { id: "n", audioFile: "a.wav", audioMs: 5000, engine: null as string | null, body: "", rawText: "" }, draft: { bytes: [] as Uint8Array[], text: "", typed: "", startedAt: 1 } as { bytes: Uint8Array[]; text: string; typed: string; startedAt: number; page?: { body: string; folderId: string | null; pictures: [] } }, createNote: vi.fn(), updateNote: vi.fn(), system: vi.fn(), phone: vi.fn(),
}));
vi.mock("@/db/client", () => ({ write: (change: () => unknown) => change() }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => world.kv.set(key, value), kvDelete: (key: string) => world.kv.delete(key) }));
vi.mock("@/db/notes", () => ({ getNote: () => world.note, updateNote: world.updateNote, addImage: vi.fn(), createNote: world.createNote }));
vi.mock("@/db/settings", () => ({ getSettings: () => world.settings }));
vi.mock("@/i18n", () => ({ speechLocale: () => "uk-UA" }));
vi.mock("./files", () => ({ mediaUri: (file: string) => file, readDraft: () => world.draft, writeMedia: () => "a.wav", deleteDraft: vi.fn(), deleteMedia: vi.fn() }));
vi.mock("@/lib/wav", () => ({ joinWav: (bytes: Uint8Array[]) => (bytes.length === 0 ? null : new Uint8Array(1)), wavDurationMs: () => world.ms }));
vi.mock("./pipeline", () => ({ processNote: world.processNote, setPoints: vi.fn() }));
vi.mock("./progress", () => ({ awardCapture: vi.fn() }));
vi.mock("./phone-speech", () => ({ canPhoneHear: () => world.canHear }));
vi.mock("./speech", () => ({
  isScripted: async () => world.settings.demoSpeech, systemSpeech: { id: "system", transcribeFile: world.system }, phoneSpeech: { id: "phone", transcribeFile: world.phone }, demoSpeech: {},
  speechOrder: () => (world.canHear ? ["phone", "system"] : ["system"]).map((id) => ({ id, transcribeFile: id === "phone" ? world.phone : world.system })),
}));
const { captureRecording, hearDraft, hearWaiting, transcribeNote, SilentRecording } = await import("./capture");

beforeEach(() => {
  vi.resetAllMocks();
  world.note = { id: "n", audioFile: "a.wav", audioMs: 5000, engine: null, body: "", rawText: "" };
  world.kv.clear();
  world.canHear = true;
  world.ms = 5000;
  vi.spyOn(console, "warn").mockReturnValue();
});

it("another engine writes the text when the chosen one cannot", async () => {
  world.phone.mockRejectedValue(new Error("no model"));
  world.system.mockResolvedValue(" Купити хліб ");
  await transcribeNote("n");
  expect(world.phone).toHaveBeenCalledBefore(world.system);
  expect(world.updateNote).toHaveBeenCalledExactlyOnceWith("n", { body: "Купити хліб", rawText: "Купити хліб" });
});

it("a saved recording is read in the same order as a new one, whatever is in the settings", async () => {
  world.settings.speechEngine = "system";
  world.phone.mockResolvedValue("Купити хліб");
  await transcribeNote("n");
  world.settings.speechEngine = "phone";
  expect(world.system).not.toHaveBeenCalled();
  expect(world.updateNote).toHaveBeenCalledExactlyOnceWith("n", { body: "Купити хліб", rawText: "Купити хліб" });
});

it("leaves the note alone when no engine can, so its recording can be read again", async () => {
  world.system.mockRejectedValue(new Error("no language"));
  world.phone.mockRejectedValue(new Error("no model"));
  await expect(transcribeNote("n")).rejects.toThrow("no language");
  expect(world.updateNote).not.toHaveBeenCalled();
});

it("tells silence from a failure", async () => {
  world.phone.mockResolvedValue("  ");
  await expect(transcribeNote("n")).rejects.toBeInstanceOf(SilentRecording);
});

it("2: a late transcription goes below what the person wrote meanwhile", async () => {
  world.phone.mockImplementation(async () => { world.note = { ...world.note, body: "Мій абзац" }; return "Купити хліб"; });
  expect(await transcribeNote("n")).toBe(true);
  expect(world.updateNote).toHaveBeenCalledExactlyOnceWith("n", { body: "Мій абзац\n\nКупити хліб", rawText: "Купити хліб" });
});

it("2: a text that changed while the recording was read again stays, the words of the recording are kept beside it", async () => {
  world.note = { ...world.note, body: "Купити хліб", rawText: "Купити хліб" };
  world.phone.mockImplementation(async () => { world.note = { ...world.note, body: "Купити сіль" }; return "Купити хліб!"; });
  expect(await transcribeNote("n")).toBe(false);
  expect(world.updateNote).toHaveBeenCalledExactlyOnceWith("n", { rawText: "Купити хліб!" });
});

it("4: a recording that began as text keeps both, also when its words come later", async () => {
  world.draft = { bytes: [new Uint8Array(1)], text: "Купити хліб", typed: "Мій абзац", startedAt: 1 };
  captureRecording("d");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ body: "Мій абзац\n\nКупити хліб", rawText: "Купити хліб" }));
  world.draft = { ...world.draft, text: "" };
  world.note = { ...world.note, body: "Мій абзац" };
  world.phone.mockResolvedValue("Купити хліб");
  world.createNote.mockReturnValue("n");
  captureRecording("d");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ body: "Мій абзац", rawText: "" }));
  await vi.waitFor(() => expect(world.updateNote).toHaveBeenLastCalledWith("n", { body: "Мій абзац\n\nКупити хліб", rawText: "Купити хліб" }));
});

it("a slip of the microphone on the way to the text page leaves no sound", () => {
  world.ms = 1000;
  world.draft = { bytes: [new Uint8Array(1)], text: "", typed: "", startedAt: 1 };
  captureRecording("d", "Набраний текст", [], "");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ audioFile: null, audioMs: 0, body: "Набраний текст" }));
  world.draft = { ...world.draft, text: "Хліб" };
  captureRecording("d", "Хліб і сіль");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ audioFile: "a.wav" }));
});

const sound = (patch: Partial<typeof world.draft> = {}) => { world.draft = { bytes: [new Uint8Array(1)], text: "", typed: "", startedAt: 1, ...patch }; world.createNote.mockReturnValue("n"); };
it("R5: a text saved before the recording was read gets its words below, also from a short one", async () => {
  for (const ms of [5000, 1000]) {
    world.ms = ms;
    world.updateNote.mockClear();
    sound();
    world.note = { ...world.note, body: "Набрано", rawText: "" };
    world.phone.mockResolvedValue("завтра купити хліб");
    captureRecording("d", "Набрано", []);
    expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ source: "voice", body: "Набрано", rawText: "", audioFile: "a.wav" }));
    await vi.waitFor(() => expect(world.updateNote).toHaveBeenLastCalledWith("n", { body: "Набрано\n\nзавтра купити хліб", rawText: "завтра купити хліб" }));
  }
});
it("R5: words that were heard and corrected are kept beside the text", () => {
  sound();
  captureRecording("d", "Купити хліб і сіль", [], "купити хліб");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ body: "Купити хліб і сіль", rawText: "купити хліб" }));
  expect(world.phone).not.toHaveBeenCalled();
});
it("R5: a phone that cannot hear says so instead of silence", async () => {
  sound();
  world.canHear = false;
  expect(await hearDraft("d")).toBeNull();
});
it("R6: a recording is on the list while it is read, and leaves it only with its words", async () => {
  sound();
  let during: string | undefined;
  world.phone.mockImplementation(async () => { during = world.kv.get("unheard"); return "хліб"; });
  captureRecording("d");
  await vi.waitFor(() => expect(world.processNote).toHaveBeenCalled());
  expect(during).toContain('"n"');
  expect(world.kv.has("unheard")).toBe(false);
  world.phone.mockRejectedValue(new Error("no pack"));
  world.system.mockRejectedValue(new Error("no language"));
  captureRecording("d");
  await vi.waitFor(() => expect(world.processNote).toHaveBeenCalledTimes(2));
  expect(world.kv.get("unheard")).toContain('"n"');
});
it("R6: the rest of the list is not forgotten when the app closes in the middle; the list of older versions is read", async () => {
  world.kv.set("unheard", '["n","m"]');
  let during: string | undefined;
  world.phone.mockImplementation(async () => { during ??= world.kv.get("unheard"); return "хліб"; });
  await hearWaiting();
  expect(during).toContain('"m"');
  expect(world.kv.has("unheard")).toBe(false);
});
it("what was typed beside an unread recording is not sorted at every start", async () => {
  world.kv.set("unheard", '["n"]');
  world.note = { ...world.note, engine: "heuristic", body: "Набрано" };
  world.phone.mockRejectedValue(new Error("no pack"));
  world.system.mockRejectedValue(new Error("no language"));
  await hearWaiting();
  expect(world.processNote).not.toHaveBeenCalled();
});
it("4: a text page that iOS closed becomes a text note", () => {
  sound({ bytes: [], page: { body: "Набраний текст", folderId: "f", pictures: [] } });
  captureRecording("d");
  expect(world.createNote).toHaveBeenLastCalledWith(expect.objectContaining({ source: "text", body: "Набраний текст", rawText: "Набраний текст", folderId: "f", audioFile: null }));
});
it("a recording that closed the app three times is not read at the next start, what was typed beside it is sorted", async () => {
  world.kv.set("unheard", '[{"id":"n","tries":3}]');
  await hearWaiting();
  expect(world.phone).not.toHaveBeenCalled();
  expect(world.kv.has("unheard")).toBe(false);
  expect(world.processNote).toHaveBeenCalledExactlyOnceWith("n");
});

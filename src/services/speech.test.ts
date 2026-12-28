import { expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ settings: { demoSpeech: true, filming: true, speechEngine: "system", words: [], about: "" }, release: 1, isInside: true, hasPack: false, mayAsk: true as boolean | undefined }));
vi.mock("@modules/kapka-asr", () => ({ asrErrorCode: vi.fn(), kapkaAsr: null }));
vi.mock("@modules/kapka-native", () => ({ kapkaNative: { hearsOnDevice: () => world.isInside } }));
vi.mock("expo-audio", () => ({ AudioModule: {}, AudioQuality: {}, IOSOutputFormat: {}, requestRecordingPermissionsAsync: vi.fn(), setAudioModeAsync: vi.fn() }));
vi.mock("expo-application", () => ({ ApplicationReleaseType: { SIMULATOR: 1, APP_STORE: 5 }, getIosApplicationReleaseTypeAsync: async () => world.release }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
vi.mock("./live-speech", () => ({ showLiveText: () => ({ end: () => undefined }) }));
const apple = vi.hoisted(() => {
  const heard = new Map<string, Set<(event: unknown) => void>>();
  const send = (name: string, event: unknown = {}) => [...(heard.get(name) ?? [])].forEach((listener) => listener(event));
  const say = (transcript: string) => send("result", { isFinal: true, results: [{ transcript }] });
  const addListener = (name: string, listener: (event: unknown) => void) => { heard.set(name, (heard.get(name) ?? new Set()).add(listener)); return { remove: () => heard.get(name)?.delete(listener) }; };
  return { send, say, addListener, start: vi.fn(), stop: vi.fn(() => send("end")), abort: vi.fn(() => { send("error", { error: "aborted", message: "Speech recognition aborted." }); send("end"); }) };
});
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: { ...apple, requestSpeechRecognizerPermissionsAsync: async () => ({ granted: true }), isRecognitionAvailable: () => true, requestPermissionsAsync: vi.fn(async () => ({ granted: true })), getPermissionsAsync: vi.fn(async () => ({ granted: true })), getStateAsync: vi.fn() } }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@/db/settings", () => ({ getSettings: () => world.settings, appleMayHear: () => world.mayAsk }));
vi.mock("./phone-speech", () => ({ canPhoneHear: () => world.hasPack, speechModelUri: () => "" }));
vi.stubGlobal("__DEV__", false);
const { isQa, isScripted, pickSpeech, speechOrder, systemSpeech } = await import("./speech");

it("a build for people has no made-up speech even in the simulator", async () => {
  expect([await isQa(), await isScripted()]).toEqual([false, false]);
  vi.stubEnv("EXPO_PUBLIC_QA", "1");
});

it("R17: made-up speech is only for the simulator, whatever the settings say", async () => {
  expect([await isQa(), await isScripted(), (await pickSpeech("uk-UA")).engine.id]).toEqual([true, true, "demo"]);
  world.release = 5;
  expect([await isQa(), await isScripted()]).toEqual([false, false]);
  expect((await pickSpeech("uk-UA")).engine.id).not.toBe("demo");
});

it.each<[string, { isInside: boolean; hasPack: boolean; mayAsk?: boolean; chosen?: string }, string[], string]>([
  ["Apple's recogniser inside the phone, no pack", { isInside: true, hasPack: false }, ["system"], "system"],
  ["Apple's recogniser inside the phone comes before the pack", { isInside: true, hasPack: true }, ["system", "phone"], "system"],
  ["the pack comes before Apple's servers", { isInside: false, hasPack: true, mayAsk: true }, ["phone", "system"], "phone"],
  ["Apple's servers when there is nothing else", { isInside: false, hasPack: false, mayAsk: true }, ["system"], "system"],
  // It says itself that the language is not on this phone.
  ["nothing hears it and Apple may not", { isInside: false, hasPack: false, mayAsk: false }, ["system"], "phone"],
  ["the pack was chosen", { isInside: true, hasPack: true, chosen: "phone" }, ["phone", "system"], "phone"],
  ["the pack was chosen and does not know the language", { isInside: true, hasPack: false, chosen: "phone" }, ["system"], "system"],
])("one order for the words of a recording, now and later: %s", async (_, { isInside, hasPack, mayAsk, chosen = "system" }, order, now) => {
  Object.assign(world, { isInside, hasPack, mayAsk, release: 5 });
  world.settings.speechEngine = chosen;
  expect(speechOrder("uk-UA").map(({ id }) => id)).toEqual(order);
  expect((await pickSpeech("uk-UA")).engine.id).toBe(now);
});

it("a file that is still being read never takes the words of the next recording, and a half of it is not its text", async () => {
  const options = { locale: "uk-UA", directory: "", onTake: vi.fn(), onText: vi.fn(), onLevel: vi.fn(), onProblem: vi.fn(), onEnd: vi.fn() };
  const first = systemSpeech.transcribeFile("a.wav", "uk-UA");
  const lost = expect(first).rejects.toThrow("needed");
  await vi.waitFor(() => expect(apple.start).toHaveBeenCalledTimes(1));
  apple.say("Купити");
  const session = await systemSpeech.start(options);
  await lost;
  expect([options.onEnd.mock.calls.length, options.onProblem.mock.calls.length]).toEqual([0, 0]);
  apple.say("Подзвонити мамі");
  expect((await session.stop()).text).toBe("Подзвонити мамі");
  const second = systemSpeech.transcribeFile("b.wav", "uk-UA");
  const cut = expect(second).rejects.toThrow("needed");
  await vi.waitFor(() => expect(apple.start).toHaveBeenCalledTimes(3));
  const third = systemSpeech.transcribeFile("c.wav", "uk-UA");
  await cut;
  await vi.waitFor(() => expect(apple.start).toHaveBeenCalledTimes(4));
  apple.say("Полити квіти");
  apple.send("end");
  expect(await third).toBe("Полити квіти");
  expect(apple.abort).toHaveBeenCalledTimes(2);
});

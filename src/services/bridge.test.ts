import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StructureRequest } from "@/kapka-ai";

const world = vi.hoisted(() => ({ kv: new Map<string, string>(), headers: null as Record<string, string> | null }));
vi.stubEnv("EXPO_PUBLIC_BRIDGE_URL", "http://localhost:3210/");
vi.mock("@/db/client", () => ({ useLive: vi.fn(), write: (change: () => unknown) => change() }));
vi.mock("@/db/kv", () => ({ kvGet: (key: string) => world.kv.get(key) ?? null, kvSet: (key: string, value: string) => { world.kv.set(key, value); } }));
vi.mock("./api", () => ({ bridgeHeaders: async () => world.headers }));
const { agreeToBridge, bridgeModel, isBridgeOpen, leaveBridge, mayAgree } = await import("./bridge");

const DAY = 86_400_000;
const START = new Date(2026, 11, 24, 10).getTime();
const good = { title: "Мама", cleanText: "Подзвонити мамі", summary: null, folderId: "gone", newFolderName: null, tags: [], language: "uk", items: [] };
const request: StructureRequest = { text: "мама", locale: "uk-UA", now: "2026-12-24T10:00:00+01:00", timezone: "Europe/Rome", source: "voice", folders: [{ id: "home", name: "Дім" }], tags: [], about: "лікар" };
const fetched = vi.fn();
const says = (status: number, body: unknown, headers: Record<string, string> = {}) => fetched.mockImplementation(async () => new Response(JSON.stringify(body), { status, headers }));

beforeEach(() => { world.kv.clear(); world.headers = { "x-kapka-device": "phone", "x-kapka-purchase": "signed" }; fetched.mockReset(); vi.stubGlobal("fetch", fetched); vi.useFakeTimers({ now: START }); });
afterEach(() => { vi.useRealTimers(); });

it("sends nothing before a yes, stops after a no, and the seven days do not begin again", () => {
  expect(isBridgeOpen()).toBe(false);
  agreeToBridge();
  expect(isBridgeOpen()).toBe(true);
  leaveBridge();
  expect(isBridgeOpen()).toBe(false);
  vi.setSystemTime(START + 5 * DAY);
  agreeToBridge();
  expect(isBridgeOpen()).toBe(true);
  vi.setSystemTime(START + 7 * DAY);
  expect([isBridgeOpen(), mayAgree()]).toEqual([false, false]);
});

it("sends the text and the names, without what the person wrote about themselves, and trusts only folders it sent", async () => {
  says(200, good);
  expect(await bridgeModel.structure(request)).toMatchObject({ title: "Мама", folderId: null });
  const [url, init] = fetched.mock.calls[0] as [string, { body: string }];
  expect(url).toBe("http://localhost:3210/api/v1/bridge/structure");
  expect(JSON.parse(init.body)).toEqual({ ...request, about: undefined });
});

it("an answer of another shape is not an answer", async () => {
  says(200, { title: "Мама" });
  await expect(bridgeModel.structure(request)).rejects.toMatchObject({ code: "bad_output" });
});

it("410 closes it for good, 429 and 503 for as long as the server says", async () => {
  agreeToBridge();
  says(429, { error: { code: "rate_limit" } }, { "retry-after": "120" });
  await expect(bridgeModel.structure(request)).rejects.toThrow();
  expect([isBridgeOpen(), isBridgeOpen(START + 121_000)]).toEqual([false, true]);
  says(503, { error: { code: "bridge_unavailable" } }, { "retry-after": "3600" });
  vi.setSystemTime(START + 121_000);
  await expect(bridgeModel.structure(request)).rejects.toThrow();
  expect([isBridgeOpen(), isBridgeOpen(START + 121_000 + 3_601_000)]).toEqual([false, true]);
  says(410, { error: { code: "bridge_over" } });
  await expect(bridgeModel.structure(request)).rejects.toThrow();
  expect([isBridgeOpen(START + DAY), mayAgree()]).toEqual([false, false]);
});

it("without a purchase to show the note does not leave the phone", async () => {
  agreeToBridge();
  world.headers = null;
  await expect(bridgeModel.structure(request)).rejects.toThrow();
  expect(fetched).not.toHaveBeenCalled();
  expect([isBridgeOpen(), isBridgeOpen(START + DAY)]).toEqual([false, true]);
});

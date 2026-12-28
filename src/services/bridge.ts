import { z } from "zod";
import { useLive, write } from "@/db/client";
import { kvGet, kvSet } from "@/db/kv";
import { AiError, type CallOptions, type EditRequest, type StructureRequest, type TextModel } from "@/kapka-ai";
import { callJson } from "@/kapka-ai/http";
import { DAY } from "@/lib/dates";
import { bridgeHeaders } from "./api";

/**
 * SPEC 25.32: in the first seven days of Kapka Pro notes go through the Kapka server to OpenAI, if the person has agreed.
 * Only the address turns it on: a build without it never mentions the internet.
 */
const URL = (process.env.EXPO_PUBLIC_BRIDGE_URL ?? "").replace(/\/$/, "");
export const HAS_BRIDGE = URL !== "";
export const BRIDGE_ENGINE = "bridge";
const DAYS = 7;
const TIMEOUT_MS = 20_000;
const HOUR_SEC = 3600;

/** `agreedAt`: the first yes, the days count from it. `isOff`: taken back in Settings. `isOver`: the server will not work for this person any more. */
type Bridge = { agreedAt: number | null; isOff?: boolean; isOver?: boolean; quietUntil?: number };
// WHY a new name: the yes of 1.1.1 (11) was only for the time while the model downloads.
const KEY = "bridgeWeek";
const read = (): Bridge => JSON.parse(kvGet(KEY) ?? '{"agreedAt":null}') as Bridge;
const patch = (change: Partial<Bridge>): void => write(() => kvSet(KEY, JSON.stringify({ ...read(), ...change })));

export const agreeToBridge = (): void => patch({ agreedAt: read().agreedAt ?? Date.now(), isOff: false });
export const leaveBridge = (): void => patch({ isOff: true });
export const hasAgreed = (): boolean => { const { agreedAt, isOff } = read(); return HAS_BRIDGE && agreedAt !== null && isOff !== true; };
export const useAgreed = (): boolean => useLive(hasAgreed);
/** Said yes once, even if taken back since: until the days are over the switch stays where it was. */
export const useSaidYes = (): boolean => useLive(() => read().agreedAt !== null);
/** There is something to agree to: false without an address, and when the days or the server's patience are over. */
export const mayAgree = (now: number = Date.now()): boolean => {
  const { agreedAt, isOver } = read();
  return HAS_BRIDGE && isOver !== true && (agreedAt === null || now < agreedAt + DAYS * DAY);
};
/** Whether the next note may go there. */
export const isBridgeOpen = (now: number = Date.now()): boolean => hasAgreed() && mayAgree(now) && now >= (read().quietUntil ?? 0);

const structureSchema = z.object({
  title: z.string(), cleanText: z.string(), summary: z.string().nullable(), folderId: z.string().nullable(), newFolderName: z.string().nullable(), tags: z.array(z.string()), language: z.string(),
  items: z.array(z.object({
    kind: z.enum(["task", "reminder", "event"]), title: z.string(), dueAt: z.string().nullable(), allDay: z.boolean(),
    repeat: z.enum(["daily", "weekdays", "weekly", "monthly", "yearly"]).nullable(), minutes: z.number().nullish(), place: z.string().optional(),
  })),
});
const editSchema = z.object({ text: z.string() });

const ask = async <T>(path: "structure" | "edit", request: StructureRequest | EditRequest, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> => {
  const stop = new AbortController();
  const abort = (): void => stop.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal?.addEventListener("abort", abort);
  try {
    const headers = await bridgeHeaders();
    // Nothing to show means a certain no, so the note does not leave the phone.
    if (headers === null) throw new AiError("rejected", 401);
    // "About me" and the wishes in it are not in what the person has agreed to send, so they stay here.
    const answer = schema.safeParse(await callJson(`${URL}/api/v1/bridge/${path}`, headers, { ...request, about: undefined, wishes: undefined }, () => null, stop.signal));
    if (!answer.success) throw new AiError("bad_output");
    return answer.data;
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    if (error.status === 410) patch({ isOver: true });
    if ([401, 402, 429, 503].includes(error.status ?? 0)) patch({ quietUntil: Date.now() + (error.retryAfterSec ?? HOUR_SEC) * 1000 });
    throw error.code === "cancelled" && signal?.aborted !== true ? new AiError("network") : error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
};

export const bridgeModel: TextModel = {
  engine: BRIDGE_ENGINE,
  structure: async (request, options?: CallOptions) => {
    const answer = await ask("structure", request, structureSchema, options?.signal);
    return { ...answer, folderId: request.folders.some(({ id }) => id === answer.folderId) ? answer.folderId : null };
  },
  edit: async (request, options?: CallOptions) => (await ask("edit", request, editSchema, options?.signal)).text,
};

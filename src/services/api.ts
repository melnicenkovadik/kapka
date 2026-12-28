import { randomUUID } from "expo-crypto";
import { fetch } from "expo/fetch";
import { kapkaNative } from "@modules/kapka-native";
import Purchases from "react-native-purchases";
import type { z } from "zod";
import { write } from "@/db/client";
import { kvGet, kvSet } from "@/db/kv";
import {
  connectionsResponseSchema, errorSchema, linkCodeResponseSchema, mirrorSyncResponseSchema, okResponseSchema,
  type Connection, type LinkCode, type MirrorSyncRequest, type MirrorSyncResponse,
} from "./contract";
import { isPro } from "./entitlement";
import { HAS_STORE } from "./store-key";

/** The site: privacy, terms, support. The variable is for a site under development. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://kapka-nu.vercel.app").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(readonly code: string, message: string, /** Only with recording_too_long. */ readonly maxSeconds?: number) {
    super(message);
    this.name = "ApiError";
  }
}

const deviceId = (): string => {
  const known = kvGet("deviceId");
  if (known !== null) return known;
  const id = randomUUID();
  write(() => kvSet("deviceId", id));
  return id;
};

type Request = { method: "GET" | "POST" | "DELETE"; locale: string; body?: string | FormData; timeoutMs?: number; /** Calls about one note count as one. */ noteId?: string; signal?: AbortSignal; /** The secret that opens the copy for assistants. */ mirror?: string };

/** The server asks RevenueCat about this id; nothing the app says about its own plan is used. */
const storeUser = async (): Promise<Record<string, string>> => {
  if (HAS_STORE) return { "x-kapka-rc-user": await Purchases.getAppUserID() };
  // The test store has no real purchases; a development server knows this name (DEV_PRO_USERS).
  return isPro() ? { "x-kapka-rc-user": "tester" } : {};
};

/** Only slows down a flood of requests. WHY not `deviceId`: a number that stays the same would be one more thing known about the person. */
const runId = randomUUID();
/** For the bridge, see `bridge.ts`: the purchase as Apple signed it says who may ask. Null when there is no purchase to show. */
export const bridgeHeaders = async (): Promise<Record<string, string> | null> => {
  if (!HAS_STORE) return { "x-kapka-device": runId, ...(await storeUser()) };
  const proof = (await kapkaNative?.purchaseProof()) ?? null;
  return proof === null ? null : { "x-kapka-device": runId, "x-kapka-purchase": proof };
};

const call = async <T>(path: string, schema: z.ZodType<T>, { method, locale, body, timeoutMs = 15_000, noteId, signal, mirror }: Request): Promise<T> => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  const stop = () => abort.abort();
  signal?.addEventListener("abort", stop);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      body,
      signal: abort.signal,
      headers: {
        "x-kapka-device": deviceId(),
        "x-kapka-locale": locale,
        ...(noteId === undefined ? {} : { "x-kapka-note": noteId }),
        ...(mirror === undefined ? {} : { "x-kapka-mirror": mirror }),
        ...(noteId === undefined && mirror === undefined ? {} : await storeUser()),
        ...(typeof body === "string" ? { "content-type": "application/json" } : {}),
      },
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const problem = errorSchema.safeParse(payload);
      throw problem.success ? new ApiError(problem.data.error.code, problem.data.error.message, problem.data.error.maxSeconds) : new ApiError("http", `HTTP ${response.status}`);
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new ApiError("bad_response", parsed.error.message);
    return parsed.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(signal?.aborted === true ? "cancelled" : abort.signal.aborted ? "timeout" : "offline", error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
};

/** Only the assistants talk to a server of ours, and they are parked: see ASSISTANTS_ON. */
export const api = {
  mirrorSync: (mirror: string, request: MirrorSyncRequest): Promise<MirrorSyncResponse> =>
    call("/api/v1/mirror/sync", mirrorSyncResponseSchema, { method: "POST", locale: request.locale, body: JSON.stringify(request), timeoutMs: 60_000, mirror }),
  mirrorDelete: (mirror: string, locale: string): Promise<{ ok: true }> => call("/api/v1/mirror", okResponseSchema, { method: "DELETE", locale, mirror }),
  linkCode: (mirror: string, locale: string): Promise<LinkCode> => call("/api/v1/mirror/link-code", linkCodeResponseSchema, { method: "POST", locale, mirror }),
  connections: (mirror: string, locale: string): Promise<{ connections: Connection[] }> => call("/api/v1/mirror/connections", connectionsResponseSchema, { method: "GET", locale, mirror }),
  disconnect: (mirror: string, id: string, locale: string): Promise<{ ok: true }> => call(`/api/v1/mirror/connections/${id}`, okResponseSchema, { method: "DELETE", locale, mirror }),
};

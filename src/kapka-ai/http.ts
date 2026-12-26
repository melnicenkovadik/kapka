import { AiError, type AiErrorCode } from "./errors";

/** Fields of a vendor's error body that name the cause. Messages are for people and may change, so nothing reads them. */
export type VendorError = { status: number; codes: string[] };

const TIMEOUT_MS = 120_000;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const errorCodes = (body: unknown): string[] => {
  // WHY: Gemini wraps some errors in a one-element list.
  const root = Array.isArray(body) ? body[0] : body;
  const error = isRecord(root) && isRecord(root.error) ? root.error : {};
  const details = isRecord(error.details) ? [error.details] : records(error.details);
  return [error.code, error.type, error.status, ...details.flatMap(({ error_code, reason }) => [error_code, reason])]
    .filter((code): code is string => typeof code === "string")
    .map((code) => code.toLowerCase());
};

const byStatus = (status: number): AiErrorCode => {
  if (status === 401) return "invalid_key";
  if (status === 402) return "quota";
  if (status === 403) return "no_access";
  if (status === 404) return "model_not_found";
  if (status === 429) return "rate_limit";
  return status === 408 || status >= 500 ? "busy" : "rejected";
};

const retryAfter = (response: Response): number | null => {
  const seconds = Number(response.headers.get("retry-after") ?? Number.NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : null;
};

/** One call to a vendor: a POST, or a GET without a body. `classify` names the causes that the HTTP status alone does not tell apart. */
export const callJson = async (
  url: string,
  headers: Record<string, string>,
  body: object | null,
  classify: (error: VendorError) => AiErrorCode | null,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> => {
  if (signal?.aborted) throw new AiError("cancelled");
  // WHY: React Native has no AbortSignal.timeout or AbortSignal.any.
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal?.addEventListener("abort", abort);

  let response: Response;
  let raw: string;
  try {
    response = await fetch(url, {
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
      signal: controller.signal,
    });
    raw = await response.text();
  } catch {
    // WHY: fetch reports every connection problem as a bare TypeError, so there is no finer cause to keep.
    throw new AiError(signal?.aborted ? "cancelled" : "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }

  const { status } = response;
  let answer: unknown = null;
  try {
    answer = JSON.parse(raw);
  } catch {
    // A proxy or a hotel Wi-Fi page may answer with HTML.
    if (response.ok) throw new AiError("bad_output", status);
  }
  if (!response.ok) {
    throw new AiError(classify({ status, codes: errorCodes(answer) }) ?? byStatus(status), status, retryAfter(response));
  }
  if (!isRecord(answer)) throw new AiError("bad_output", status);
  return answer;
};

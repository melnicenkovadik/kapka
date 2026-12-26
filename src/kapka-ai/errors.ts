export type AiErrorCode =
  /** The key is wrong, revoked or expired. */
  | "invalid_key"
  /** The key works, but not for this model, project or country. */
  | "no_access"
  /** Too many requests in a short time. Waiting helps. */
  | "rate_limit"
  /** No money left, or a spending or daily limit is reached. Waiting a minute does not help. */
  | "quota"
  /** No connection, or no answer in time. */
  | "network"
  /** The vendor is overloaded or broken. */
  | "busy"
  /** The model does not exist or is retired. */
  | "model_not_found"
  /** The vendor's safety rules declined this text. */
  | "refused"
  /** The model answered with something unusable. Trying again can help. */
  | "bad_output"
  /** The vendor did not accept the request, e.g. the model lacks a needed feature. */
  | "rejected"
  /** The app itself stopped the call. */
  | "cancelled";

/** WHY: vendor messages stay out, because some of them repeat part of the key or of the note. */
export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly status: number | null;
  readonly retryAfterSec: number | null;

  constructor(code: AiErrorCode, status: number | null = null, retryAfterSec: number | null = null) {
    super(`AI call failed: ${code}${status === null ? "" : ` (HTTP ${status})`}`);
    this.name = "AiError";
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

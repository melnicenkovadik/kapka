/**
 * Direct calls from the phone to a vendor, paid by the owner of the key.
 * Plain fetch: the vendors' SDKs are large and partly need Node.
 */
import { AiError, type AiErrorCode } from "./errors";
import { type VendorError, isRecord, callJson, records } from "./http";
import { type Generate, createTextModel } from "./model";
import type { CallOptions, TextModel } from "./types";

export const VENDORS = ["openai", "anthropic", "google"] as const;
export type Vendor = (typeof VENDORS)[number];

export type VendorModel = {
  id: string;
  name: string;
  /** US dollars per million tokens, standard rate, checked on 2026-12-24. Show them as approximate. */
  inputPrice: number;
  outputPrice: number;
};

/** The first model of each vendor is the default: cheap and good enough for notes. Any other model id works too. */
export const VENDOR_MODELS: Record<Vendor, readonly [VendorModel, ...VendorModel[]]> = {
  openai: [
    { id: "gpt-6-luna", name: "GPT-6 Luna", inputPrice: 0.1, outputPrice: 0.5 },
    { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", inputPrice: 1, outputPrice: 5 },
    { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", inputPrice: 2, outputPrice: 10 },
  ],
  anthropic: [
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", inputPrice: 0.1, outputPrice: 0.5 },
    { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", inputPrice: 2, outputPrice: 10 },
    { id: "claude-opus-5-6", name: "Claude Opus 5.6", inputPrice: 4, outputPrice: 20 },
  ],
  google: [
    { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", inputPrice: 0.3, outputPrice: 2.5 },
    { id: "gemini-helium", name: "Gemini Helium", inputPrice: 1.5, outputPrice: 7.5 },
  ],
};

/** Where the user creates a key and where they add money. */
export const VENDOR_LINKS: Record<Vendor, { keys: string; billing: string }> = {
  openai: { keys: "https://platform.openai.com/settings/organization/api-keys", billing: "https://platform.openai.com/settings/organization/billing" },
  anthropic: { keys: "https://platform.claude.com/keys/api-keys", billing: "https://platform.claude.com/spending/billing" },
  google: { keys: "https://aistudio.google.com/apikey", billing: "https://aistudio.google.com/billing" },
};

const oneOf = (codes: string[], known: readonly string[]): boolean => codes.some((code) => known.includes(code));

const joinText = (parts: Record<string, unknown>[]): string =>
  parts.map(({ text }) => (typeof text === "string" ? text : "")).join("");

const usable = (text: string): string => {
  if (!text) throw new AiError("bad_output");
  return text;
};

// https://developers.openai.com/api/docs/guides/error-codes
const OPENAI_QUOTA = [
  "insufficient_quota", "credit_balance_exhausted", "organization_spend_limit_exceeded", "project_spend_limit_exceeded",
  "api_key_spend_limit_exceeded", "organization_usage_limit_exceeded",
];
const openAiCause = ({ codes }: VendorError): AiErrorCode | null => {
  if (oneOf(codes, OPENAI_QUOTA)) return "quota";
  if (oneOf(codes, ["model_not_found"])) return "model_not_found";
  return oneOf(codes, ["invalid_prompt", "content_policy_violation"]) ? "refused" : null;
};

const openAiHeaders = (key: string): Record<string, string> => ({ authorization: `Bearer ${key}` });

const openAi = (key: string, model: string): Generate => async ({ system, input, schema, signal }) => {
  const answer = await callJson(
    "https://api.openai.com/v1/responses",
    openAiHeaders(key),
    {
      model,
      instructions: system,
      input,
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema", name: schema.name, strict: true, schema: schema.json } },
      // WHY: responses are kept on OpenAI's side by default; private notes must not be.
      store: false,
    },
    openAiCause,
    signal,
  );
  const parts = records(answer.output).filter(({ type }) => type === "message").flatMap(({ content }) => records(content));
  const filtered = isRecord(answer.incomplete_details) && answer.incomplete_details.reason === "content_filter";
  if (filtered || parts.some(({ type }) => type === "refusal")) throw new AiError("refused");
  if (answer.status !== "completed") throw new AiError("bad_output");
  return usable(joinText(parts.filter(({ type }) => type === "output_text")));
};

// https://platform.claude.com/docs/en/api/errors
const anthropicCause = ({ codes }: VendorError): AiErrorCode | null =>
  oneOf(codes, ["enforced_spend_limit_reached", "billing_error"]) ? "quota" : null;

const anthropicHeaders = (key: string): Record<string, string> => ({
  authorization: `Bearer ${key}`,
  "anthropic-version": "2026-10-21",
});

const anthropic = (key: string, model: string): Generate => async ({ system, input, schema, signal }) => {
  // WHY: a safety classifier may decline a harmless note; the API then retries on another model.
  // Claude Haiku has no server-side fallback.
  const fallback = !model.includes("haiku");
  const answer = await callJson(
    "https://api.anthropic.com/v1/messages",
    {
      ...anthropicHeaders(key),
      ...(fallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
    },
    {
      model,
      // Room for the longest note (20 000 characters) returned in full, plus thinking.
      max_tokens: 32_000,
      system,
      messages: [{ role: "user", content: input }],
      output_config: { effort: "low", format: { type: "json_schema", schema: schema.json } },
      ...(fallback ? { fallbacks: "default" } : {}),
    },
    anthropicCause,
    signal,
  );
  if (answer.stop_reason === "refusal") throw new AiError("refused");
  if (answer.stop_reason !== "end_turn") throw new AiError("bad_output");
  return usable(joinText(records(answer.content).filter(({ type }) => type === "text")));
};

// https://ai.google.dev/gemini-api/docs/api-errors
const GOOGLE_BLOCKED = ["safety", "recitation", "language", "prohibited_content", "spii", "blocklist", "content_blocked"];
const googleCause = ({ codes }: VendorError): AiErrorCode | null => {
  // WHY: Gemini answers 400, not 401, to a wrong key.
  if (oneOf(codes, ["api_key_invalid", "authentication"])) return "invalid_key";
  if (oneOf(codes, ["payment_required", "quota_exceeded", "failed_precondition"])) return "quota";
  return oneOf(codes, GOOGLE_BLOCKED) ? "refused" : null;
};

const googleHeaders = (key: string): Record<string, string> => ({ "x-goog-api-key": key });

const google = (key: string, model: string): Generate => async ({ system, input, schema, signal }) => {
  const answer = await callJson(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    googleHeaders(key),
    {
      model,
      system_instruction: system,
      input,
      generation_config: { thinking_level: "low" },
      response_format: { type: "text", mime_type: "application/json", schema: schema.json },
      // WHY: interactions are kept on Google's side by default; private notes must not be.
      store: false,
    },
    googleCause,
    signal,
  );
  if (isRecord(answer.error)) throw new AiError(oneOf([String(answer.error.code)], GOOGLE_BLOCKED) ? "refused" : "bad_output");
  if (answer.status !== "completed") throw new AiError("bad_output");
  return usable(joinText(records(answer.steps).filter(({ type }) => type === "model_output").flatMap(({ content }) => records(content))));
};

export type OwnKey = { vendor: Vendor; key: string; model?: string | undefined };

type Connection = {
  generate: (key: string, model: string) => Generate;
  models: string;
  headers: (key: string) => Record<string, string>;
  classify: (error: VendorError) => AiErrorCode | null;
  /** Ids of the listed models that can write text. The lists also hold speech, image and embedding models. */
  textModels: (answer: Record<string, unknown>) => unknown[];
};

const CONNECTIONS: Record<Vendor, Connection> = {
  openai: {
    generate: openAi,
    models: "https://api.openai.com/v1/models",
    headers: openAiHeaders,
    classify: openAiCause,
    // ponytail: OpenAI's list does not say what a model can do, so this goes by name.
    // GPT-4 and older do not take the reasoning setting; dated ids repeat the plain ones.
    textModels: ({ data }) =>
      records(data)
        .map(({ id }) => String(id))
        .filter((id) => /^gpt-(?![1-4]\b|[1-4]\.|4o)\d/.test(id) && !/audio|image|realtime|transcribe|tts|search|codex|chat|instruct|healthcare|-\d{4}/.test(id)),
  },
  anthropic: {
    generate: anthropic,
    models: "https://api.anthropic.com/v1/models?limit=1000",
    headers: anthropicHeaders,
    classify: anthropicCause,
    textModels: ({ data }) => records(data).map(({ id }) => id),
  },
  google: {
    generate: google,
    models: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    headers: googleHeaders,
    classify: googleCause,
    textModels: ({ models }) =>
      records(models)
        .filter(({ supportedGenerationMethods: methods }) => Array.isArray(methods) && methods.includes("generateContent"))
        .map(({ name }) => String(name).replace(/^models\//, ""))
        .filter((id) => id.startsWith("gemini-") && !/audio|image|banana|omni|live|tts|transcribe|embedding|robotics|computer|customtools|preview/.test(id)),
  },
};

const cleanKey = (key: string): string => {
  const clean = key.trim();
  // WHY: fetch refuses such a header with the same error as a lost connection, which would mislead the user.
  if (!/^[\x21-\x7e]+$/.test(clean)) throw new AiError("invalid_key");
  return clean;
};

/** A model paid by the user's own key. Throws AiError("invalid_key") when the text cannot be a key at all. */
export const createOwnKeyModel = ({ vendor, key, model }: OwnKey): TextModel => {
  const id = model?.trim() || VENDOR_MODELS[vendor][0].id;
  return createTextModel(`${vendor}/${id}`, CONNECTIONS[vendor].generate(cleanKey(key), id));
};

/**
 * Checks a key for free and returns the ids of the text models it may use, for a "more models" list.
 * It cannot see an empty balance: that comes as "quota" with the first note.
 */
export const checkKey = async ({ vendor, key }: Pick<OwnKey, "vendor" | "key">, options?: CallOptions): Promise<string[]> => {
  const { models, headers, classify, textModels } = CONNECTIONS[vendor];
  const answer = await callJson(models, headers(cleanKey(key)), null, classify, options?.signal);
  return textModels(answer).filter((id): id is string => typeof id === "string");
};

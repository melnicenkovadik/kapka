/**
 * Kapka API contract, v1. The single source of truth for request and response shapes.
 * Depends on zod only, so the app can copy this file as is.
 */
import { z } from "zod";

export const LIMITS = {
  jsonBytes: 256 * 1024,
  textChars: 20_000,
  instructionChars: 1_000,
  folders: 200,
  audioBytes: 25 * 1024 * 1024,
  imageBytes: 8 * 1024 * 1024,
  supportChars: 5_000,
  /** Vercel sends at most 4.5 MB in one answer. */
  backupBytes: 4 * 1024 * 1024,
  /** One sync request. Vercel takes at most 4.5 MB. */
  syncBytes: 4 * 1024 * 1024,
  syncRecords: 2_000,
  noteTitleChars: 2_000,
  noteBodyChars: 200_000,
  connections: 10,
} as const;

/** Notes a device can send to cloud AI each week without Kapka Cloud, so also with Kapka Pro. */
export const FREE_CLOUD_NOTES = 10;
/** The longest recording cloud AI transcribes without Kapka Cloud. The server can change it; the refusal tells the real number. */
export const FREE_TRANSCRIBE_SECONDS = 300;
/** Fair use of one Kapka Cloud subscriber in a week. The server can change both; GET /usage tells the real numbers. */
export const CLOUD_NOTES_PER_WEEK = 300;
export const CLOUD_MINUTES_PER_WEEK = 120;
/** Calls with the same x-kapka-note that count as one note; the next one starts a new note. */
export const CLOUD_CALLS_PER_NOTE = 4;

/** First byte of an encrypted backup and the x-kapka-backup-format header. The format is described in API.md. */
export const BACKUP_FORMAT = 1;

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    // WHY: Intl throws RangeError for an unknown zone; that throw is the validation signal.
    return false;
  }
};

const isoWithOffset = z.iso.datetime({ offset: true });

export const localeSchema = z
  .string()
  .regex(/^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})*$/, "Use a locale tag such as en-US or uk-UA");

export const deviceIdSchema = z.uuid();

export const noteIdSchema = z.uuid("Send the note id in x-kapka-note as a UUID");

export const backupIdSchema = z.string().regex(/^[0-9a-f]{64}$/, "The backup id is 64 lowercase hex characters");

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** Only with quota_exceeded, cloud_notes_limit and cloud_minutes_limit: when the week starts again. */
    resetsAt: isoWithOffset.optional(),
    /** Only with recording_too_long: the longest recording this plan can send. */
    maxSeconds: z.number().int().positive().optional(),
  }),
});

export const aiProviderSchema = z.enum(["openai", "google", "anthropic", "mock"]);

/** Remote switches. When the server cannot be reached, the app keeps the last answer it saw, or its built-in defaults. */
export const configResponseSchema = z.object({
  features: z.object({ ownKey: z.boolean(), onDeviceModel: z.boolean(), chatgptSignIn: z.boolean() }),
});

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
  ai: z.object({ provider: aiProviderSchema, live: z.boolean() }),
});

export const repeatSchema = z.enum(["daily", "weekdays", "weekly", "monthly", "yearly"]);
export const itemKindSchema = z.enum(["task", "reminder", "event"]);

export const structureRequestSchema = z.object({
  text: z.string().trim().min(1).max(LIMITS.textChars),
  locale: localeSchema,
  now: isoWithOffset,
  timezone: z.string().refine(isTimeZone, "Unknown IANA time zone"),
  source: z.enum(["voice", "text", "image", "share"]),
  folders: z
    .array(z.object({ id: z.string().min(1).max(100), name: z.string().min(1).max(100) }))
    .max(LIMITS.folders),
});

export const structureItemSchema = z.object({
  kind: itemKindSchema,
  title: z.string().min(1),
  /** Instant with the user's UTC offset. For all-day items it is local midnight. */
  dueAt: isoWithOffset.nullable(),
  allDay: z.boolean(),
  repeat: repeatSchema.nullable(),
});

export const structureResponseSchema = z.object({
  title: z.string().min(1),
  cleanText: z.string(),
  summary: z.string().nullable(),
  folderId: z.string().nullable(),
  newFolderName: z.string().nullable(),
  tags: z.array(z.string()),
  items: z.array(structureItemSchema),
  language: z.string(),
});

export const editActionSchema = z.enum([
  "fix", "shorten", "clarify", "summarize", "checklist", "extract", "translate", "tone", "title", "continue", "custom",
]);
export const toneSchema = z.enum(["neutral", "friendly", "formal"]);

export const editRequestSchema = z
  .object({
    /** The whole note or the selected part. */
    text: z.string().trim().min(1).max(LIMITS.textChars),
    action: editActionSchema,
    /** Required for "custom", ignored by the other actions. */
    instruction: z.string().trim().max(LIMITS.instructionChars).optional(),
    locale: localeSchema,
    /** Required for "translate". */
    targetLocale: localeSchema.optional(),
    /** Required for "tone". */
    tone: toneSchema.optional(),
  })
  .superRefine(({ action, instruction, targetLocale, tone }, context) => {
    const missing = { custom: !instruction && "instruction", translate: !targetLocale && "targetLocale", tone: !tone && "tone" };
    const field = action === "custom" || action === "translate" || action === "tone" ? missing[action] : false;
    if (field) context.addIssue({ code: "custom", path: [field], message: `Required for the action "${action}"` });
  });

export const editResponseSchema = z.object({
  /** Empty only for "extract", when the note holds nothing to do. */
  text: z.string(),
  engine: aiProviderSchema,
});

export const transcribeResponseSchema = z.object({
  text: z.string(),
  language: z.string(),
  /** 0 when the container does not tell the duration. */
  durationSec: z.number().nonnegative(),
});

export const visionResponseSchema = z.object({
  text: z.string(),
  description: z.string(),
  suggestedTitle: z.string(),
});

/** "cloud" includes everything in "pro". Only "cloud" raises the weekly allowance. */
export const planSchema = z.enum(["free", "pro", "cloud"]);

export const usageResponseSchema = z.object({
  plan: planSchema,
  /** Notes sent to cloud AI this week, the ceiling of this plan and what is left. */
  cloudUsed: z.number().int().nonnegative(),
  cloudLimit: z.number().int().positive(),
  cloudLeft: z.number().int().nonnegative(),
  /** Minutes of cloud transcription. null without Kapka Cloud: a recording then counts as a free note. */
  transcription: z
    .object({
      minutesUsed: z.number().int().nonnegative(),
      minutesLimit: z.number().int().positive(),
      minutesLeft: z.number().int().nonnegative(),
    })
    .nullable(),
  resetsAt: isoWithOffset,
});

export const supportRequestSchema = z.object({
  email: z.email().max(254),
  message: z.string().trim().min(5).max(LIMITS.supportChars),
  appVersion: z.string().trim().min(1).max(50),
  locale: localeSchema,
});

/**
 * Mirror for assistants. The phone is the source of truth: it pushes whole records and pulls what assistants changed.
 * Times are epoch milliseconds, as in the app's database. The rules both sides follow are in src/lib/mirror-rules.ts.
 */
const instant = z.number().int().nonnegative();

/** x-kapka-mirror: 32 random bytes in hex, made by the phone and kept in its keychain. It opens the mirror and encrypts it. */
export const mirrorSecretSchema = z.string().regex(/^[0-9a-f]{64}$/, "Send x-kapka-mirror as 64 lowercase hex characters");

export const mirrorFolderSchema = z.object({ id: z.uuid(), name: z.string().min(1).max(200) });

/** What an assistant can change in a note. */
export const mirrorNoteFieldsSchema = z.object({
  title: z.string().max(LIMITS.noteTitleChars),
  /** Checklist lines are "- [ ] text" and "- [x] text". */
  body: z.string().max(LIMITS.noteBodyChars),
  folderId: z.uuid().nullable(),
  tags: z.array(z.string().min(1).max(100)).max(100),
  pinned: z.boolean(),
  /** Set while the note is in Trash. */
  deletedAt: instant.nullable(),
});
export const mirrorNoteSchema = mirrorNoteFieldsSchema.extend({
  id: z.uuid(),
  hasAudio: z.boolean(),
  images: z.number().int().nonnegative(),
  createdAt: instant,
  updatedAt: instant,
});

/** What an assistant can change in a plan (a row of the app's `reminders` table). */
export const mirrorPlanFieldsSchema = z.object({
  title: z.string().min(1).max(LIMITS.noteTitleChars),
  kind: itemKindSchema,
  noteId: z.uuid().nullable(),
  /** For all-day plans: local midnight. */
  dueAt: instant.nullable(),
  allDay: z.boolean(),
  repeat: repeatSchema.nullable(),
  snoozedUntil: instant.nullable(),
  doneAt: instant.nullable(),
});
export const mirrorPlanSchema = mirrorPlanFieldsSchema.extend({ id: z.uuid(), createdAt: instant, updatedAt: instant });

/** One record touched by an assistant. `before` is null for a new record; `after` then holds every field. */
export const mirrorEditSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("note"), id: z.uuid(),
    before: mirrorNoteFieldsSchema.partial().nullable(), after: mirrorNoteFieldsSchema.partial(),
  }),
  z.object({
    type: z.literal("plan"), id: z.uuid(),
    before: mirrorPlanFieldsSchema.partial().nullable(), after: mirrorPlanFieldsSchema.partial(),
  }),
]);

/** One action of an assistant. Its edits are applied together or not at all. */
export const mirrorChangeSchema = z.object({
  id: z.uuid(),
  /** Changes made close together share a batch. A batch the app already knows can grow in a later answer. */
  batchId: z.uuid(),
  /** The name the person gave to the connection. */
  assistant: z.string(),
  tool: z.string(),
  /** For people, in the language of the last sync. */
  summary: z.string(),
  at: instant,
  /** "skipped": the phone changed one of these records first, so the server has already taken the change back. */
  status: z.enum(["pending", "skipped"]),
  edits: z.array(mirrorEditSchema),
});

export const mirrorSyncRequestSchema = z.object({
  /** Replaces the whole mirror. For the first upload and after mirror_not_found. Unread changes are dropped. */
  reset: z.boolean().default(false),
  /** More records follow in the next request. Assistants wait until a request comes without it. */
  more: z.boolean().default(false),
  locale: localeSchema,
  timezone: z.string().refine(isTimeZone, "Unknown IANA time zone"),
  /** Whole records that are new or changed on the phone since the last successful sync. */
  folders: z.array(mirrorFolderSchema).max(LIMITS.syncRecords).default([]),
  notes: z.array(mirrorNoteSchema).max(LIMITS.syncRecords).default([]),
  plans: z.array(mirrorPlanSchema).max(LIMITS.syncRecords).default([]),
  /** Records deleted for good on the phone. A note in Trash is not here: send it in `notes` with deletedAt. */
  deleted: z.array(z.object({ type: z.enum(["folder", "note", "plan"]), id: z.uuid() })).max(LIMITS.syncRecords).default([]),
  /** What the phone did with the changes of the last answer. Unanswered changes come again. */
  acks: z.array(z.object({ changeId: z.uuid(), status: z.enum(["applied", "skipped"]) })).max(LIMITS.syncRecords).default([]),
});
export const mirrorSyncResponseSchema = z.object({
  /** Oldest first. */
  changes: z.array(mirrorChangeSchema),
  /** The answer was full: acknowledge these and sync again. */
  more: z.boolean(),
});

export const connectionSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Address that got the access through the sign-in page, such as claude.ai. null for a token copied from the app. */
  host: z.string().nullable().default(null),
  createdAt: instant,
});
/** The person types `code` on the Kapka page that the assistant opens. It works once, until `expiresAt`. `url` is the address to paste into the assistant. */
export const linkCodeResponseSchema = z.object({ code: z.string(), expiresAt: instant, url: z.url() });
export const connectionRequestSchema = z.object({ name: z.string().trim().min(1).max(60) });
export const connectionsResponseSchema = z.object({ connections: z.array(connectionSchema) });
/** `token` is shown once: the server keeps only its hash. The assistant sends it as "Authorization: Bearer <token>" to `url`. */
export const newConnectionResponseSchema = connectionSchema.extend({ token: z.string(), url: z.url() });

export const okResponseSchema = z.object({ ok: z.literal(true) });

/** Loose on purpose: RevenueCat adds fields and event types without notice. */
export const revenueCatEventSchema = z.looseObject({
  event: z.looseObject({
    id: z.string(),
    type: z.string(),
    app_user_id: z.string().optional(),
    product_id: z.string().nullish(),
    entitlement_ids: z.array(z.string()).nullish(),
    environment: z.string().optional(),
    expiration_at_ms: z.number().nullish(),
  }),
});

export type AiProviderId = z.infer<typeof aiProviderSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Usage = z.infer<typeof usageResponseSchema>;
export type StructureRequest = z.infer<typeof structureRequestSchema>;
export type StructureItem = z.infer<typeof structureItemSchema>;
export type StructureResponse = z.infer<typeof structureResponseSchema>;
export type EditAction = z.infer<typeof editActionSchema>;
export type Tone = z.infer<typeof toneSchema>;
export type EditRequest = z.infer<typeof editRequestSchema>;
export type EditResponse = z.infer<typeof editResponseSchema>;
export type TranscribeResponse = z.infer<typeof transcribeResponseSchema>;
export type VisionResponse = z.infer<typeof visionResponseSchema>;
export type SupportRequest = z.infer<typeof supportRequestSchema>;
export type ConfigResponse = z.infer<typeof configResponseSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type MirrorFolder = z.infer<typeof mirrorFolderSchema>;
export type MirrorNote = z.infer<typeof mirrorNoteSchema>;
export type MirrorPlan = z.infer<typeof mirrorPlanSchema>;
export type MirrorEdit = z.infer<typeof mirrorEditSchema>;
export type MirrorChange = z.infer<typeof mirrorChangeSchema>;
export type MirrorSyncRequest = z.input<typeof mirrorSyncRequestSchema>;
export type MirrorSyncResponse = z.infer<typeof mirrorSyncResponseSchema>;
export type Connection = z.infer<typeof connectionSchema>;
export type LinkCode = z.infer<typeof linkCodeResponseSchema>;
export type NewConnection = z.infer<typeof newConnectionResponseSchema>;
export type RevenueCatEvent = z.infer<typeof revenueCatEventSchema>;
export type Repeat = z.infer<typeof repeatSchema>;

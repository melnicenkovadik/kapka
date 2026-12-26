import { z } from "zod";

export type StructureRequest = {
  text: string;
  locale: string;
  /** ISO instant. */
  now: string;
  /** IANA name, e.g. Europe/Kyiv. */
  timezone: string;
  source: "voice" | "text" | "image" | "share";
  folders: Array<{ id: string; name: string }>;
  /** What the person wrote about themselves in Settings. */
  about?: string | undefined;
  /** How the person wants notes sorted into folders. */
  wishes?: string | undefined;
  /** Tags already in use, the most frequent first. */
  tags?: string[] | undefined;
  /** A title that names the details, not only the topic. */
  longTitles?: boolean | undefined;
};

const kindSchema = z.enum(["task", "reminder", "event"]);
const repeatSchema = z.enum(["daily", "weekdays", "weekly", "monthly", "yearly"]);

export type StructureResponse = {
  title: string;
  cleanText: string;
  summary: string | null;
  folderId: string | null;
  newFolderName: string | null;
  tags: string[];
  items: Array<{
    kind: z.infer<typeof kindSchema>;
    title: string;
    dueAt: string | null;
    allDay: boolean;
    repeat: z.infer<typeof repeatSchema> | null;
    minutes?: number | null;
    place?: string;
  }>;
  language: string;
};

/**
 * What a model fills in. Dates are local wall time: models are unreliable at UTC offsets,
 * so the code adds the offset itself.
 */
export const modelStructureSchema = z.object({
  title: z.string(),
  cleanText: z.string(),
  summary: z.string().nullable(),
  folderId: z.string().nullable(),
  newFolderName: z.string().nullable(),
  tags: z.array(z.string()),
  items: z.array(
    z.object({
      kind: kindSchema,
      title: z.string(),
      dueLocal: z.string().nullable().describe("YYYY-MM-DDTHH:mm in the user's local time, or null"),
      allDay: z.boolean(),
      repeat: repeatSchema.nullable(),
      minutes: z.number().int().nullable(),
      place: z.string().nullable(),
    }),
  ),
  language: z.string(),
});
export type ModelStructure = z.infer<typeof modelStructureSchema>;

export const modelEditSchema = z.object({ text: z.string() });
export type ModelEdit = z.infer<typeof modelEditSchema>;

export const EDIT_ACTIONS = [
  "fix", "shorten", "clarify", "summarize", "checklist", "extract", "translate", "tone", "title", "continue", "custom",
] as const;
export type EditAction = (typeof EDIT_ACTIONS)[number];

export const TONES = ["neutral", "friendly", "formal"] as const;
export type Tone = (typeof TONES)[number];

export type EditRequest = {
  text: string;
  action: EditAction;
  /** The user's own words. Required for "custom", ignored by the other actions. */
  instruction?: string | undefined;
  /** The app's language; the note may be written in another one. */
  locale: string;
  /** Required for "translate". */
  targetLocale?: string | undefined;
  /** Required for "tone". */
  tone?: Tone | undefined;
  /** What the person wrote about themselves in Settings. */
  about?: string | undefined;
};

export type CallOptions = { signal?: AbortSignal; /** Work that nobody waits for: any other question goes first. */ isLater?: boolean };

/** Anything that can sort and edit notes: a vendor with the user's key, a model on the phone. */
export type TextModel = {
  /** Which engine made the result, e.g. "openai/gpt-6-luna". Store it with the note. */
  engine: string;
  structure: (request: StructureRequest, options?: CallOptions) => Promise<StructureResponse>;
  edit: (request: EditRequest, options?: CallOptions) => Promise<string>;
  /** Any other question; the answer is JSON after the schema. */
  answer?: (question: { system: string; input: string; schema: Record<string, unknown> }, options?: CallOptions) => Promise<string>;
  /** Only the folder and the tags, when asking for less is cheaper. Folders with `notes`, titles of what is in them, are the person's own. */
  place?: (request: Omit<StructureRequest, "folders"> & { folders: Array<StructureRequest["folders"][number] & { notes?: string[] }> }, options?: CallOptions) => Promise<Pick<StructureResponse, "folderId" | "tags">>;
};

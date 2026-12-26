export type Repeat = "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
export type ItemKind = "task" | "reminder" | "event";
export type NoteSource = "voice" | "text" | "image" | "share";

export const REPEATS: readonly Repeat[] = ["daily", "weekdays", "weekly", "monthly", "yearly"];
export const SOURCES: readonly NoteSource[] = ["voice", "text", "image", "share"];

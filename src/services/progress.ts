import { all, first, run, useLive, write } from "@/db/client";
import { kvDelete, kvGet, kvSet } from "@/db/kv";
import { effectiveTime, listOpen } from "@/db/reminders";
import { addDays, dayFromKey, dayKey, startOfDay } from "@/lib/dates";
import { currentStreak, levelFromXp, moodFor, streakBonus, XP_RULES, type LevelState, type Mood, type XpKind } from "@/lib/xp";

const previousDay = (key: string): string => dayKey(addDays(dayFromKey(key), -1));
const number = (sql: string, ...params: (string | number)[]): number => first<{ n: number | null }>(sql, ...params)?.n ?? 0;
const totalXp = (): number => number("SELECT sum(amount) AS n FROM xp_events");
const countKind = (kind: XpKind): number => number("SELECT count(*) AS n FROM xp_events WHERE kind = ?", kind);
const countOf = (table: "folders" | "note_tags"): number =>
  table === "folders" ? number("SELECT count(*) AS n FROM folders WHERE is_default = 0") : number("SELECT count(DISTINCT tag) AS n FROM note_tags WHERE note_id IN (SELECT id FROM notes WHERE is_example = 0)");
const used = (feature: string): number => number("SELECT count(*) AS n FROM xp_events WHERE kind = 'firstUse' AND ref = ?", feature);

// A streak day is one capture or one finished task.
const streakNow = (): number =>
  currentStreak(new Set(all<{ day: string }>("SELECT DISTINCT day FROM xp_events WHERE kind IN ('note', 'task')").map((row) => row.day)), dayKey(Date.now()), previousDay);

const LEVEL_UP = "levelUp";
const CELEBRATE = "celebrate";

/** Every event is recorded, so statistics stay honest; past the daily cap it is worth nothing. */
const award = (kind: XpKind, ref: string | null, amount: number = XP_RULES[kind].amount): number => {
  if (ref !== null && number("SELECT count(*) AS n FROM xp_events WHERE kind = ? AND ref = ?", kind, ref) > 0) return 0;
  const day = dayKey(Date.now());
  const today = number("SELECT count(*) AS n FROM xp_events WHERE kind = ? AND day = ? AND amount > 0", kind, day);
  const points = today < XP_RULES[kind].dailyCap ? amount : 0;
  const before = levelFromXp(totalXp()).level;
  run("INSERT INTO xp_events (kind, ref, amount, day, created_at) VALUES (?, ?, ?, ?, ?)", kind, ref, points, day, Date.now());
  const after = levelFromXp(totalXp()).level;
  if (after > before) {
    kvSet(CELEBRATE, String(after));
    kvSet(LEVEL_UP, String(Date.now()));
  }
  return points;
};

const ACHIEVEMENTS = [
  { id: "firstNote", icon: "pencil", target: 1, value: () => countKind("note") },
  { id: "notes10", icon: "text", target: 10, value: () => countKind("note") },
  { id: "notes100", icon: "inbox", target: 100, value: () => countKind("note") },
  { id: "firstVoice", icon: "mic", target: 1, value: () => countKind("voice") },
  { id: "voice50", icon: "mic", target: 50, value: () => countKind("voice") },
  { id: "firstImage", icon: "image", target: 1, value: () => countKind("image") },
  { id: "images25", icon: "image", target: 25, value: () => countKind("image") },
  { id: "firstTask", icon: "check", target: 1, value: () => countKind("task") },
  { id: "tasks25", icon: "list", target: 25, value: () => countKind("task") },
  { id: "tasks250", icon: "star", target: 250, value: () => countKind("task") },
  { id: "onTime20", icon: "clock", target: 20, value: () => countKind("onTime") },
  { id: "streak3", icon: "flame", target: 3, value: () => bestStreak() },
  { id: "streak10", icon: "flame", target: 10, value: () => bestStreak() },
  { id: "streak50", icon: "flame", target: 50, value: () => bestStreak() },
  { id: "folder", icon: "folder", target: 1, value: () => countOf("folders") },
  { id: "tags10", icon: "tag", target: 10, value: () => countOf("note_tags") },
  { id: "repeat", icon: "repeat", target: 1, value: () => used("repeat") },
  { id: "calendar", icon: "calendar", target: 1, value: () => used("calendar") },
  { id: "backup", icon: "download", target: 1, value: () => used("backup") },
  { id: "poke100", icon: "face", target: 100, value: () => Number(kvGet("pokes") ?? 0) },
] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number]["id"];
export type Achievement = { id: AchievementId; icon: (typeof ACHIEVEMENTS)[number]["icon"]; target: number; value: number; unlockedAt: number | null };

const bestStreak = (): number => Number(kvGet("bestStreak") ?? 0);

const checkAchievements = (): void => {
  const done = new Set(all<{ id: string }>("SELECT id FROM achievements").map((row) => row.id));
  for (const item of ACHIEVEMENTS) {
    if (done.has(item.id) || item.value() < item.target) continue;
    run("INSERT INTO achievements (id, unlocked_at) VALUES (?, ?)", item.id, Date.now());
    award("achievement", item.id);
  }
};

const activity = (): number => {
  const streak = streakNow();
  if (streak > bestStreak()) kvSet("bestStreak", String(streak));
  const day = dayKey(Date.now());
  return award("streak", day, streakBonus(streak));
};

/** Returns the points earned, to show next to the result. */
export const awardCapture = (noteId: string, source: "voice" | "text" | "image" | "share"): number =>
  write(() => {
    let points = award("note", noteId);
    if (source === "voice") points += award("voice", noteId);
    if (source === "image") points += award("image", noteId);
    points += activity();
    checkAchievements();
    return points;
  });
export const awardDone = (ref: string, onTime: boolean): void =>
  write(() => {
    award("task", ref);
    if (onTime) award("onTime", ref);
    activity();
    checkAchievements();
  });
/** The first time a feature is used it pays once. */
export const awardFirstUse = (feature: "repeat" | "calendar" | "backup" | "widget" | "search" | "quickAdd"): void =>
  write(() => {
    award("firstUse", feature);
    checkAchievements();
  });
export const countPoke = (): void =>
  write(() => {
    kvSet("pokes", String(Number(kvGet("pokes") ?? 0) + 1));
    checkAchievements();
  });

export type Progress = LevelState & { xp: number; streak: number; best: number; mood: Mood; doneToday: number; plannedToday: number };

export const getProgress = (): Progress => {
  const now = Date.now();
  const from = startOfDay(now).getTime();
  const to = addDays(from, 1).getTime();
  // An event is not a task: nobody ticks it, so it is not in "2 of 5".
  const open = listOpen().filter((item) => !item.isExample && item.kind !== "event");
  // Overdue plans stand in the same list on the home screen, so "all done" has to wait for them too.
  const openToday = open.filter((item) => (effectiveTime(item) ?? Infinity) < to).length;
  const doneToday = number("SELECT count(*) AS n FROM reminders WHERE is_example = 0 AND done_at >= ? AND done_at < ?", from, to);
  const xp = totalXp();
  const levelUp = kvGet(LEVEL_UP);
  const last = first<{ at: number | null }>("SELECT max(created_at) AS at FROM xp_events")?.at ?? null;
  return {
    ...levelFromXp(xp), xp, streak: streakNow(), best: bestStreak(), doneToday, plannedToday: doneToday + openToday,
    mood: moodFor({
      now, doneToday, openToday, lastActivity: last, lastLevelUp: levelUp === null ? null : Number(levelUp),
      nextDue: open.find((item) => !item.allDay && (effectiveTime(item) ?? 0) > now)?.dueAt ?? null,
    }),
  };
};
export const useProgress = (): Progress => useLive(getProgress);

const achievements = (): Achievement[] => {
  const dates = new Map(all<{ id: string; unlocked_at: number }>("SELECT id, unlocked_at FROM achievements").map((row) => [row.id, row.unlocked_at]));
  return ACHIEVEMENTS.map(({ id, icon, target, value }) => ({ id, icon, target, value: Math.min(target, value()), unlockedAt: dates.get(id) ?? null }))
    .sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0) || b.value / b.target - a.value / a.target);
};
export const useAchievements = (): Achievement[] => useLive(achievements);
const stats = () => ({ notes: countKind("note"), tasks: countKind("task"), voice: countKind("voice") });
export const useStats = (): ReturnType<typeof stats> => useLive(stats);

const celebration = (): number | null => {
  const level = kvGet(CELEBRATE);
  return level === null ? null : Number(level);
};
export const useCelebration = (): number | null => useLive(celebration);
export const endCelebration = (): void => write(() => kvDelete(CELEBRATE));

/** Demo data only: a believable history of the last days. */
export const seedProgress = (days: number, perDay: number): void =>
  write(() => {
    for (let back = days; back >= 1; back -= 1) {
      const at = addDays(Date.now(), -back);
      (["note", "task"] as const).forEach((kind) => run("INSERT INTO xp_events (kind, ref, amount, day, created_at) VALUES (?, ?, ?, ?, ?)", kind, `demo:${kind}:${back}`, perDay / 2, dayKey(at), at.getTime()));
    }
    kvSet(CELEBRATE, String(levelFromXp(totalXp()).level));
    checkAchievements();
    activity();
  });

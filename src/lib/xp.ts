export const MAX_LEVEL = 100;

export type XpKind = "note" | "voice" | "image" | "task" | "onTime" | "streak" | "firstUse" | "achievement";

/** Points for one event and how many events a day still count. */
export const XP_RULES: Record<XpKind, { amount: number; dailyCap: number }> = {
  note: { amount: 10, dailyCap: 6 },
  voice: { amount: 5, dailyCap: 5 },
  image: { amount: 5, dailyCap: 4 },
  // Finishing pays more than writing down, so junk notes are not worth it.
  task: { amount: 12, dailyCap: 8 },
  onTime: { amount: 5, dailyCap: 6 },
  streak: { amount: 5, dailyCap: 1 },
  firstUse: { amount: 15, dailyCap: 20 },
  achievement: { amount: 30, dailyCap: 20 },
};

/**
 * Points needed to go from `level` to the next one. Paced for about 90 points on a normal day:
 * level 2 after the first note, level 11 in about 10 days, level 21 in about 6 weeks, level 100 in years.
 */
export const xpStep = (level: number): number => Math.round(10 * level ** 1.25);

const TOTALS: readonly number[] = Array.from({ length: MAX_LEVEL }).reduce<number[]>(
  (totals, _, index) => (index === 0 ? [0] : [...totals, (totals[index - 1] ?? 0) + xpStep(index)]),
  [],
);

/** Total points at which `level` starts. */
export const xpForLevel = (level: number): number => TOTALS[Math.min(MAX_LEVEL, Math.max(1, level)) - 1] ?? 0;

export type LevelState = { level: number; into: number; needed: number; progress: number; stage: number };

export const stageForLevel = (level: number): number => Math.min(10, Math.floor((level - 1) / 10) + 1);

export const levelFromXp = (xp: number): LevelState => {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpForLevel(level + 1)) level += 1;
  const into = xp - xpForLevel(level);
  const needed = level === MAX_LEVEL ? 0 : xpStep(level);
  return { level, into, needed, progress: needed === 0 ? 1 : into / needed, stage: stageForLevel(level) };
};

/** A longer streak pays a little more, up to +10. */
export const streakBonus = (days: number): number => XP_RULES.streak.amount + Math.min(10, Math.max(0, days - 1));

/** Missed days that are forgiven inside any seven days in a row. */
export const FREEZES = 2;

/** Active days up to today. Up to two missed days a week do not break the streak; they just do not count. */
export const currentStreak = (activeDays: ReadonlySet<string>, today: string, previousDay: (key: string) => string): number => {
  let days = 0;
  let key = today;
  const missed: number[] = [];
  for (let ago = 0; ago < 4000; ago += 1, key = previousDay(key)) {
    if (activeDays.has(key)) days += 1;
    // Today is not over yet, so an empty today is not a miss.
    else if (ago > 0) {
      missed.push(ago);
      if (missed.filter((day) => day > ago - 7).length > FREEZES) break;
    }
  }
  return days;
};

export type Mood = "happy" | "sleepy" | "worried" | "proud";

export type MoodInput = {
  now: number;
  /** The nearest open item with a clock time. */
  nextDue: number | null;
  doneToday: number;
  openToday: number;
  lastActivity: number | null;
  lastLevelUp: number | null;
};

const HOUR = 3_600_000;

/** Kapka never blames: late plans do not change its mood. */
export const moodFor = ({ now, nextDue, doneToday, openToday, lastActivity, lastLevelUp }: MoodInput): Mood => {
  if (nextDue !== null && nextDue > now && nextDue - now <= HOUR) return "worried";
  if (lastLevelUp !== null && now - lastLevelUp < HOUR) return "proud";
  if (doneToday > 0 && openToday === 0) return "proud";
  return lastActivity !== null && now - lastActivity > 36 * HOUR ? "sleepy" : "happy";
};

/** Small changes inside a stage: 0..4 sparkles and a body that keeps growing until the next stage. */
export const detailForLevel = (level: number): { sparkles: number; grow: number } => {
  const inStage = (level - 1) % 10;
  return { sparkles: [1, 2, 4, 6].filter((step) => inStage >= step).length, grow: 0.94 + inStage * 0.012 };
};

import type { StructureItem } from "../src/lib/heuristic";

/** `ask`: a question is as good as the right date, whatever date it stands with. The last part is what else was said about the plan. */
export type HardPlan = [title: RegExp, when: string, kind?: "ask" | undefined, more?: { lead?: number; minutes?: number; kind?: "reminder" }];
export type Hard = { id?: string; text: string; plans: HardPlan[]; /** A plan that is fine to find and fine to leave out. */ may?: RegExp; folder?: string; also?: string };
/** `wrong`: a day or an hour that nobody said, with a tick. The worst that can happen to a person. */
export type Verdict = "right" | "small" | "missed" | "wrong";

/** "25" is 25 December all day, "25T09:00", "01-05T10:00" is January, "-" has no date; a repeat follows after a space. */
export const when = ({ dueAt, allDay, repeat }: Pick<StructureItem, "dueAt" | "allDay" | "repeat">): string => {
  if (dueAt === null) return "-";
  const [day, time] = [dueAt.slice(5, 10), dueAt.slice(11, 16)];
  return `${day.startsWith("12-") ? day.slice(3) : day}${allDay ? "" : `T${time}`}${repeat === null ? "" : ` ${repeat}`}`;
};

export const judge = ({ plans, may }: Hard, items: StructureItem[]): Verdict => {
  const free = [...items];
  const take = (fits: (item: StructureItem) => boolean): StructureItem | undefined => { const at = free.findIndex(fits); return at === -1 ? undefined : free.splice(at, 1)[0]; };
  const isRight = ([, said]: HardPlan, item: StructureItem): boolean => said.split("/").includes(when(item));
  const exact = plans.map((plan) => take((item) => plan[0].test(item.title) && isRight(plan, item)));
  const verdicts = plans.map((plan, index): Verdict => {
    const [title, , kind, more] = plan;
    const item = exact[index] ?? take((one) => title.test(one.title));
    if (item === undefined || (item.dueAt === null && !isRight(plan, item) && kind !== "ask")) return "missed";
    if (item.isDoubtful === true) return kind === "ask" ? "right" : "small";
    if (!isRight(plan, item)) return item.dueAt === null ? "missed" : "wrong";
    return more !== undefined && ((item.lead ?? 0) !== (more.lead ?? 0) || (more.minutes !== undefined && item.minutes !== more.minutes) || (more.kind !== undefined && item.kind !== more.kind)) ? "small" : "right";
  });
  const extra = free.filter(({ title }) => may?.test(title) !== true).map(({ dueAt, isDoubtful }): Verdict => (dueAt !== null && isDoubtful !== true ? "wrong" : "small"));
  const all = [...verdicts, ...extra];
  return (["wrong", "missed", "small"] as const).find((one) => all.includes(one)) ?? "right";
};

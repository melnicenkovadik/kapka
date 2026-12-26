import { describe, expect, it } from "vitest";
import { swingOn, type Swing } from "./spring";

const REST: Swing = { at: 0, speed: 0 };
const FRAME = 1 / 60;
const play = (from: Swing, seconds: number, push: (at: number) => number): Swing[] => {
  const path: Swing[] = [];
  for (let at = 0, now = from; at < seconds; at += FRAME) path.push(now = swingOn(now, push(at), FRAME));
  return path;
};
const reach = (path: Swing[]): number => Math.max(...path.map(({ at }) => Math.abs(at)));
/** Five times a second there and back, at one and a half g. */
const shake = (at: number): number => 15 * Math.sin(at * 34);

describe("the soft body", () => {
  it("stays still on a table", () => expect(reach(play(REST, 2, (at) => 0.4 * Math.sin(at * 50)))).toBe(0));
  it("goes to its limit when shaken and never past it", () => {
    const far = reach(play(REST, 1, shake));
    expect(far).toBeGreaterThan(0.7);
    expect(reach(play(REST, 1, (at) => 4 * shake(at)))).toBeLessThanOrEqual(1.2);
  });
  it("swings on after the shake and rests within a second and a half", () => {
    const shaken = play(REST, 1, shake).at(-1) ?? REST;
    const after = play({ at: 1, speed: shaken.speed }, 2.5, () => 0);
    expect(reach(after.slice(30, 40))).toBeGreaterThan(0.03);
    expect(reach(after.slice(90))).toBeLessThan(0.05);
    expect(after.at(-1)).toEqual(REST);
  });
  it("leans away from the push", () => expect(swingOn(REST, 10, FRAME).at).toBeLessThan(0));
});

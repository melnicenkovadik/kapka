/** One direction of the soft body: how far it is from rest (1 is as far as it looks good) and how fast it goes. */
export type Swing = { at: number; speed: number };

/** How strongly the body answers to the phone. The only number to turn when the feel is tuned on a real phone. */
const GAIN = 60;
/** Trembling of a hand and noise of the sensor, in m/s2. */
const DEAD = 0.6;
/** Together: about three swings a second that die down in a bit over a second. */
const PULL = 298;
const DRAG = 6;
const LONGEST_STEP = 0.032;

/** A weight on a spring inside the phone: it stays behind when the phone moves. `push` is the phone's own acceleration without gravity, in m/s2. */
export const swingOn = ({ at, speed }: Swing, push: number, seconds: number): Swing => {
  "worklet";
  const step = Math.min(seconds, LONGEST_STEP);
  const force = Math.abs(push) < DEAD ? 0 : -push * GAIN;
  const next = speed + (force - PULL * at - DRAG * speed) * step;
  // It stops at the edge instead of flying away, and rests for good when nobody would see it move.
  const there = Math.max(-1.2, Math.min(1.2, at + next * step));
  return Math.abs(there) < 0.004 && Math.abs(next) < 0.08 && force === 0 ? { at: 0, speed: 0 } : { at: there, speed: Math.abs(there) === 1.2 ? 0 : next };
};

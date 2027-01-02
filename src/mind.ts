// What a computer player knows and how well it does: eyes that look one way, ears, a memory that fades, hands that are late and shake.
// What it then does is up to the game. A `Mind` is plain data, so that it can be kept, and sent to whoever takes over a match.
// Distances are in the game's own units and angles in radians, from any direction and either way round, as long as it is always the same.
import { angDiff, clamp, hyp } from './math';
import type { Rng } from './rng';

/** How good somebody is. Make some with `wits`, and change what does not suit. */
export interface Wits {
  /** Seconds from seeing somebody to acting on it. */
  react: number;
  /** How far off the aim is at first, in radians. It gets better while the foe stays in view and worse while that one moves. */
  err: number;
  /** How fast they turn, in radians a second. */
  turn: number;
  /** How far to each side they see, in radians. */
  view: number;
  /** How far they see. */
  far: number;
}
/** From 0, easy, over 0.5, a fair foe, to 1, hard. They see as far as you like, so say `far` yourself. */
export function wits(level: number): Wits {
  const k = clamp(level, 0, 1) * 2, mix = (easy: number, fair: number, hard: number) => (k < 1 ? easy + (fair - easy) * k : fair + (hard - fair) * (k - 1));
  return { react: mix(0.75, 0.48, 0.28), err: mix(0.085, 0.05, 0.026), turn: mix(4, 6, 9), view: mix(0.9, 1, 1.1), far: Infinity };
}

export interface Mind {
  /** The `id` of whom it sees, or -1. */
  foe: number;
  /** For how many seconds already. */
  seen: number;
  /** Where somebody was last seen or heard, and for how many seconds that is still worth something. */
  hint: [x: number, y: number] | null;
  hintT: number;
  /** Where it looks, to the side and up. */
  yaw: number; pitch: number;
  /** How far off its aim is just now. */
  ex: number; ey: number;
  /** Steps until it thinks again, see `thinks`. */
  wait: number;
  /** How often in a row it had hardly moved, and where it was then, see `stuck`. */
  stuck: number; px: number; py: number;
}
/** `wait` spreads the thinking of many over the steps: give each another number, such as its place in the list. */
export const newMind = (yaw = 0, wait = 0): Mind => ({ foe: -1, seen: 0, hint: null, hintT: 0, yaw, pitch: 0, ex: 0, ey: 0, wait, stuck: 0, px: 0, py: 0 });

/** How the game's people see each other. `T` is whatever they are in the game. */
export interface Eyes<T> {
  /** Whether nothing stands between them: a wall, or smoke. This usually costs most, so it is asked last. */
  clear(me: T, other: T): boolean;
  /** How far apart they are. Without it from `x` and `y`. */
  far?(me: T, other: T): number;
  /** In which direction the other one is. Without it from `x` and `y`, where 0 points to the right. */
  toward?(me: T, other: T): number;
  /** Nearer than this one is noticed from behind. */
  feel?: number;
}
/** Whom it sees: of all in front of it, the nearest one that nothing hides. It does not change its mind for a little. Looking is dear, so not in every step. */
export function lookOut<T extends { id: number; x: number; y: number }>(m: Mind, w: Pick<Wits, 'view' | 'far'>, me: T, others: Iterable<T>, eyes: Eyes<T>): T | null {
  let best: T | null = null, near = Infinity;
  for (const o of others) {
    if (o === me) continue;
    const d = eyes.far ? eyes.far(me, o) : hyp(o.x - me.x, o.y - me.y), v = o.id === m.foe ? d * 0.7 : d;
    if (v >= near || d > w.far) continue;
    if (d > (eyes.feel ?? 0) && Math.abs(angDiff(eyes.toward ? eyes.toward(me, o) : Math.atan2(o.y - me.y, o.x - me.x), m.yaw)) > w.view) continue;
    if (eyes.clear(me, o)) { near = v; best = o; }
  }
  return best;
}
/**
 * Tells it whom it sees now, -1 for nobody. With somebody new it has to react first and its aim is off. `ready`, from 0 to 1, is how
 * much of the reaction is done already, as for one that waited just there, and `wild` how many times the usual its aim is off.
 */
export function notice(m: Mind, w: Pick<Wits, 'react' | 'err'>, rng: Rng, foe: number, ready = 0, wild = 2.2): void {
  if (foe === m.foe) return;
  m.foe = foe;
  m.seen = foe < 0 ? 0 : w.react * ready;
  const off = w.err * wild;
  m.ex = rng.range(-off, off);
  m.ey = rng.range(-off, off) * 0.6;
}
/** Once a step while it sees somebody: time goes by and the hand gets steadier. `speed` is how fast that one moves, in what the game calls fast at about 4, and `hard` makes it harder, such as by distance. */
export function steady(m: Mind, w: Pick<Wits, 'err'>, rng: Rng, dt: number, speed = 0, hard = 1): void {
  const calm = 1 - dt * 2.6, err = w.err * hard;
  m.seen += dt;
  m.ex = m.ex * calm + rng.range(-1, 1) * err * (0.12 + 0.05 * speed);
  m.ey = m.ey * calm + rng.range(-1, 1) * err * 0.09;
}
/** Whether it has seen its foe for long enough to act. */
export const reacts = (m: Mind, w: Pick<Wits, 'react'>): boolean => m.foe >= 0 && m.seen > w.react;

/** Somebody is there or was: seen, told by a friend, or felt by a hit. Worth something for so many seconds. */
export function remember(m: Mind, x: number, y: number, secs: number): void { m.hint = [x, y]; m.hintT = Math.max(m.hintT, secs); }
/** It hears something there, and knows only roughly where: up to `blur` off each way. Whether it is near enough to hear it is for the game to say. */
export function hear(m: Mind, rng: Rng, x: number, y: number, blur: number, secs: number): void { remember(m, x + rng.range(-blur, blur), y + rng.range(-blur, blur), secs); }
/** Once a step: what it remembers fades. */
export function fade(m: Mind, dt: number): void { m.hintT -= dt; }
/** Where it believes somebody to be, or null. */
export const hunch = (m: Mind): [x: number, y: number] | null => (m.hintT > 0 ? m.hint : null);

/** Turns from one direction towards another, by `most` at most. With `ease` under 1 it only goes that share of the rest, so that it slows down at the end. */
export function turnTo(from: number, to: number, most: number, ease = 1): number { return angDiff(from + clamp(angDiff(to, from) * ease, -most, most), 0); }

/** Once a step: whether it is time to think again. That is about every so many steps, never quite the same, so that many do not think at once. */
export function thinks(m: Mind, every: number, rng: Rng): boolean {
  if (--m.wait > 0) return false;
  m.wait = Math.round(every * (0.7 + rng.next() * 0.6));
  return true;
}
/** Ask about twice a second while it walks: how often in a row it had moved by less than `least`. From 2 on it stands in front of something, so let it step aside. */
export function stuck(m: Mind, x: number, y: number, least: number): number {
  m.stuck = hyp(x - m.px, y - m.py) < least ? m.stuck + 1 : 0;
  m.px = x;
  m.py = y;
  return m.stuck;
}

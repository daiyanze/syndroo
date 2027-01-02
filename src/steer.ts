// Walking among others, and meeting what moves. Seen from above, in any unit.
import type { Disc } from './hits';

/**
 * Which way to walk so as not to run into the others: (wx, wy) is where one wants to go, with a length of at most 1, and so is what
 * comes back. Two that meet head on both pass on the same side. `room` is how near the others' edges may come before it matters.
 * Whoever wants to stand only gives way to those that are in the same place. Walls are not its business, see `moveRound` and `Grid`.
 */
export function among(me: Disc, wx: number, wy: number, others: Iterable<Disc>, room: number, out = { x: 0, y: 0 }): { x: number; y: number } {
  const want = Math.sqrt(wx * wx + wy * wy);
  let x = wx, y = wy, met = false;
  for (const o of others) {
    if (o === me) { met = true; continue; }
    let dx = me.x - o.x, dy = me.y - o.y;
    const reach = me.r + o.r + room;
    if (dx >= reach || dx <= -reach || dy >= reach || dy <= -reach) continue;
    const d = Math.sqrt(dx * dx + dy * dy), gap = d - me.r - o.r;
    if (gap >= room || (want === 0 && gap >= 0)) continue;
    if (d > 0) { dx /= d; dy /= d; } else { dx = met ? 1 : -1; dy = 0; }
    const near = Math.min(1, 1 - gap / (room || 1)), front = want ? Math.max(0, -(wx * dx + wy * dy) / want) : 0;
    // Away from it, more so where it is in the way, and past it.
    const off = gap < 0 ? 1 - (gap / (me.r + o.r)) * 4 : near * near * 0.6, past = near * front * 0.9;
    // On the side where it is already, and always the same one where that is hard to tell.
    const side = wx * dy - wy * dx < -0.15 * want ? -1 : 1;
    x += dx * off - wy * past * side;
    y += dy * off + wx * past * side;
  }
  const l = Math.sqrt(x * x + y * y), k = l > 1 ? 1 / l : 1;
  out.x = x * k;
  out.y = y * k;
  return out;
}

/** Where something with that speed, a shot or somebody who gives chase, meets what goes on moving as it does now, and after how many seconds. Null where it never does. */
export function intercept(x: number, y: number, speed: number, target: { x: number; y: number }, vx: number, vy: number): { x: number; y: number; secs: number } | null {
  const dx = target.x - x, dy = target.y - y, a = vx * vx + vy * vy - speed * speed, b = dx * vx + dy * vy, c = dx * dx + dy * dy;
  let t: number;
  if (c === 0) t = 0;
  else if (Math.abs(a) < 1e-9 * (speed * speed + 1e-9)) { if (b >= 0) return null; t = -c / (2 * b); }
  else {
    const q = b * b - a * c;
    if (q < 0) return null;
    const s = Math.sqrt(q), t1 = (-b - s) / a, t2 = (-b + s) / a, low = Math.min(t1, t2), high = Math.max(t1, t2);
    t = low >= 0 ? low : high;
    if (t < 0) return null;
  }
  return { x: target.x + vx * t, y: target.y + vy * t, secs: t };
}

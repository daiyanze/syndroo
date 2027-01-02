import { hyp, hyp3 } from './math';

/** How far it is to a goal from every cell, counted in fifths of a cell. */
export interface Way {
  readonly far: Uint16Array;
  /** Whether it has been worked out once. Until then some cells still say `NO_WAY`. */
  readonly done: boolean;
}
export const NO_WAY = 65535;

/** How people get about on a `Grid`. */
export interface Walking {
  /** How many goals it remembers the way to, 96 if not said. */
  keep?: number;
  /** False where nobody walks aslant, as in a game that goes from cell to cell. */
  aslant?: boolean;
  /** How high they can jump. Then ways also lead up onto things, and down from any height. Without it they keep to cells of height 0. */
  jump?: number;
  /** How many cells of detour a jump up is worth. Whole numbers up to 20, 1 if not said. */
  effort?: number;
}
/** The next part of a way: where to, and whether one can walk there, has to jump up, or takes a `link`. */
export interface Leg { x: number; z: number; how: 'walk' | 'jump' | 'link' }

/** From cell to cell where no step would lead, and what it costs in fifths of a cell. */
interface Link { from: number; to: number; price: number }
/** The dearest single step has to be less than this. */
const RINGS = 256;
/** What counts as the same height. */
const LEVEL = 0.05;

/** `stale` is one that the ground has changed under since its work began. */
interface Task { far: Uint16Array; done: boolean; goal: number; stale: boolean; used: number }

/**
 * Ground made of cells, each as high as what stands on it: 0 is open, `Infinity` nobody ever gets
 * over. It answers where one can stand, how far a shot goes and which way leads where. The height
 * of a cell may change at any time, and the ways follow by themselves, a part of the work per step,
 * always the same part, so that two machines that run the same rules stay the same. Until a way is
 * worked out anew, the old one goes on being used, so nobody stops because a wall fell somewhere.
 *
 * x goes right, z towards the camera, y up. One cell is one unit.
 */
export class Grid {
  readonly high: Float32Array;
  private ways = new Map<number, Task>();
  /** The one that is being worked on, and those that wait for it. */
  private now: Task | null = null;
  private line: Task[] = [];
  private turn = false;
  /** Where that work goes on: a ring of eight lists is enough on plain ground, because no step costs more than seven. */
  private into: Uint16Array;
  private spare: Uint16Array;
  private rings: number[][] = Array.from({ length: 8 }, () => []);
  private dist = 0;
  private left = 0;
  private clock = 0;
  private keep: number;
  /** Whether there is more to a step than straight or aslant. Plain ground stays as quick as it was. */
  private rich = false;
  private aslant = true;
  private jump = 0;
  private effort = 5;
  /** How many times the usual each cell costs, less one. */
  private dear: Uint8Array | null = null;
  private links: Link[] = [];
  /** What `find` came to. */
  private tx = 0;
  private tz = 0;
  private how: Leg['how'] = 'walk';
  /** For `flee`: when each cell was last reached, and from where. */
  private reached: Int32Array | null = null;
  private before = new Int32Array(0);
  private round = 0;

  /** `walking` is how many goals it remembers the way to, or all there is to say about how people get about. */
  constructor(readonly w: number, readonly h: number, walking: number | Walking = 96) {
    this.high = new Float32Array(w * h);
    this.into = this.spare = new Uint16Array(w * h);
    const { keep = 96, aslant = true, jump = 0, effort = 1 } = typeof walking === 'number' ? { keep: walking } : walking;
    this.keep = keep;
    this.aslant = aslant;
    this.jump = jump;
    this.effort = Math.max(0, Math.min(20, Math.round(effort))) * 5;
    if (!aslant || jump > 0) this.enrich();
  }
  private enrich(): void {
    if (this.rich) return;
    this.rich = true;
    this.rings = Array.from({ length: RINGS }, () => []);
    // What is half done was begun by other rules.
    if (this.now) { this.now.stale = true; this.line.unshift(this.now); this.now = null; }
  }
  private outdated(): void { for (const t of this.ways.values()) if (!t.stale) { t.stale = true; if (t !== this.now) this.line.push(t); } }

  /** How high the cell is. Beyond the edge nobody gets. */
  at(x: number, z: number): number { return x < 0 || z < 0 || x >= this.w || z >= this.h ? Infinity : this.high[z * this.w + x]; }
  /** The same for any place, not only for whole cells. */
  over(x: number, z: number): number { return this.at(Math.floor(x), Math.floor(z)); }
  set(x: number, z: number, high: number): void {
    const c = z * this.w + x, was = this.high[c];
    if (was === high) return;
    this.high[c] = high;
    // Only whether one can walk there matters for the ways, unless they jump.
    if (this.jump > 0 || (was > 0) !== (high > 0)) this.outdated();
  }
  fill(x: number, z: number, w: number, d: number, high: number): void {
    for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) this.set(i, j, high);
  }

  /**
   * Makes cells dearer to walk on, such as mud, or what lies under fire: 3 is three times as dear as usual, 1 as usual again.
   * Ways then go around where that is cheaper. Whole numbers up to 20. It slows nobody down; that is up to the game.
   */
  cost(x: number, z: number, times: number, w = 1, d = 1): void {
    const more = Math.max(1, Math.min(20, Math.round(times))) - 1;
    if (!this.dear && !more) return;
    this.enrich();
    const dear = (this.dear ??= new Uint8Array(this.w * this.h));
    let changed = false;
    for (let j = Math.max(0, z); j < Math.min(this.h, z + d); j++) for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) {
      const c = j * this.w + i;
      if (dear[c] !== more) { dear[c] = more; changed = true; }
    }
    if (changed) this.outdated();
  }
  /**
   * Lets ways lead from one cell to another that is no neighbour: over a gap, up a ladder, through a portal. One way only, so
   * twice for both. `cells` is how much walking it is worth, 1 to 50. What one does there is up to the game, see `leg`.
   * Gives back what takes it away again.
   */
  link(x: number, z: number, x2: number, z2: number, cells = 2): () => void {
    const l: Link = { from: z * this.w + x, to: z2 * this.w + x2, price: Math.max(1, Math.min(50, Math.round(cells))) * 5 };
    this.enrich();
    this.links.push(l);
    this.outdated();
    return () => { const i = this.links.indexOf(l); if (i >= 0) { this.links.splice(i, 1); this.outdated(); } };
  }

  // ---- standing ------------------------------------------------------------------------------

  /** The highest ground under a round foot that is no higher than the foot itself. */
  floor(x: number, z: number, r: number, feet: number): number {
    let top = 0;
    for (let cz = Math.floor(z - r); cz <= Math.floor(z + r); cz++) {
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
        const h = this.at(cx, cz);
        if (h > top && h <= feet + 0.05 && hyp(x - Math.max(cx, Math.min(cx + 1, x)), z - Math.max(cz, Math.min(cz + 1, z))) < r) top = h;
      }
    }
    return top;
  }
  /** Pushes a round body out of whatever is higher than its feet. */
  push(p: { x: number; z: number }, r: number, feet: number): void {
    for (let n = 0; n < 2; n++) {
      for (let cz = Math.floor(p.z - r); cz <= Math.floor(p.z + r); cz++) {
        for (let cx = Math.floor(p.x - r); cx <= Math.floor(p.x + r); cx++) {
          if (this.at(cx, cz) <= feet + 0.05) continue;
          const nx = Math.max(cx, Math.min(cx + 1, p.x)), nz = Math.max(cz, Math.min(cz + 1, p.z));
          const dx = p.x - nx, dz = p.z - nz, d = hyp(dx, dz);
          if (d >= r || d === 0) continue;
          p.x = nx + (dx / d) * r;
          p.z = nz + (dz / d) * r;
        }
      }
    }
  }

  // ---- seeing and shooting -------------------------------------------------------------------

  /** How far a ray gets before a cell or the ground stops it. Its direction has length 1. Cells no higher than `under` do not count. */
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, under = 0): number {
    if (dy < 0) max = Math.min(max, -y / dy);
    let cx = Math.floor(x), cz = Math.floor(z);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ix = Math.abs(1 / dx), iz = Math.abs(1 / dz);
    let tx = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x : x - cx) * ix;
    let tz = dz === 0 ? Infinity : (dz > 0 ? cz + 1 - z : z - cz) * iz;
    let t = 0;
    while (t < max) {
      const out = Math.min(tx, tz), h = this.at(cx, cz);
      if (h > under) {
        if (y + dy * t < h) return t;
        // Comes down onto the top of it before it leaves the cell.
        if (dy < 0) { const hit = (h - y) / dy; if (hit < out && hit <= max) return hit; }
      }
      t = out;
      if (tx < tz) { cx += sx; tx += ix; } else { cz += sz; tz += iz; }
    }
    return max;
  }
  /** Whether nothing stands between two places. */
  clear(x: number, y: number, z: number, x2: number, y2: number, z2: number): boolean {
    const dx = x2 - x, dy = y2 - y, dz = z2 - z, d = hyp3(dx, dy, dz);
    return d < 1e-6 || this.cast(x, y, z, dx / d, dy / d, dz / d, d) >= d - 1e-6;
  }

  // ---- finding the way -----------------------------------------------------------------------

  /** Whether a body as wide as `r` on each side can walk there in a straight line. */
  straight(x: number, z: number, x2: number, z2: number, r = 0.33): boolean {
    const d = hyp(x2 - x, z2 - z);
    if (d < 1e-3) return true;
    const ux = (x2 - x) / d, uz = (z2 - z) / d;
    const sx = ux > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1, ix = Math.abs(1 / ux), iz = Math.abs(1 / uz);
    // Along both sides of it and the middle. Everybody asks this for many cells a step, so it goes along them by itself: for
    // `cast`, and for a list of the three, the browser would have to put away every number.
    for (let n = -1; n < 2; n++) {
      const px = x - uz * (n * r), pz = z + ux * (n * r);
      let cx = Math.floor(px), cz = Math.floor(pz), t = 0;
      let tx = ux === 0 ? Infinity : (ux > 0 ? cx + 1 - px : px - cx) * ix, tz = uz === 0 ? Infinity : (uz > 0 ? cz + 1 - pz : pz - cz) * iz;
      while (t < d) {
        if (this.at(cx, cz) > 0.1) { if (t < d - 1e-3) return false; break; }
        if (tx < tz) { t = tx; cx += sx; tx += ix; } else { t = tz; cz += sz; tz += iz; }
      }
    }
    return true;
  }
  /** The way to a cell. The work is done by `work`, so a new one is empty at first. */
  way(x: number, z: number): Way {
    const goal = Math.floor(z) * this.w + Math.floor(x);
    let t = this.ways.get(goal);
    if (!t) {
      if (this.ways.size >= this.keep) {
        let old: Task | null = null;
        for (const o of this.ways.values()) if (!old || o.used < old.used) old = o;
        this.ways.delete(old!.goal);
        this.line = this.line.filter((o) => o !== old);
        if (this.now === old) this.now = null;
      }
      t = { far: new Uint16Array(this.w * this.h).fill(NO_WAY), done: false, goal, stale: true, used: 0 };
      this.line.push(t);
      this.ways.set(goal, t);
    }
    t.used = ++this.clock;
    return t;
  }
  /** Goes on with the ways that are not done, for so many cells. */
  work(cells = Infinity): void {
    while (cells > 0 && (this.now || this.begin())) cells = this.spread(this.now!, cells);
  }
  /** Takes the next in line. Every second time one that nobody can use yet goes first. */
  private begin(): boolean {
    if (!this.line.length) return false;
    this.turn = !this.turn;
    const fresh = this.turn ? this.line.findIndex((t) => !t.done) : -1, [t] = this.line.splice(Math.max(0, fresh), 1);
    this.now = t;
    t.stale = false;
    // The first time there is nothing to lose, and what is known already is of use.
    this.into = t.done ? this.spare : t.far;
    this.into.fill(NO_WAY);
    this.into[t.goal] = 0;
    for (const r of this.rings) r.length = 0;
    this.rings[0].push(t.goal);
    this.dist = 0;
    this.left = 1;
    return true;
  }
  private spread(t: Task, cells: number): number {
    const { w, h, high, into: far, rings } = this;
    while (this.left > 0) {
      const at = this.dist, now = rings[at & (rings.length - 1)];
      while (now.length) {
        if (cells-- <= 0) return 0;
        const c = now.pop()!;
        this.left--;
        if (far[c] !== at) continue;
        const x = c % w, z = (c / w) | 0;
        if (this.rich) { this.around(c, x, z, at); continue; }
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const nx = x + a, nz = z + b;
          if ((!a && !b) || nx < 0 || nz < 0 || nx >= w || nz >= h || high[nz * w + nx] > 0) continue;
          // Nobody squeezes through between two corners.
          if (a && b && (high[z * w + nx] > 0 || high[nz * w + x] > 0)) continue;
          const n = nz * w + nx, d = at + (a && b ? 7 : 5);
          if (d < far[n]) { far[n] = d; rings[d & 7].push(n); this.left++; }
        }
      }
      this.dist++;
    }
    if (t.done) { this.spare = t.far; t.far = far; }
    t.done = true;
    this.now = null;
    // Something changed meanwhile, so once more, after the others.
    if (t.stale) this.line.push(t);
    return cells;
  }
  /** What a step between neighbours costs, or 0 where there is none. */
  private step(x: number, z: number, x2: number, z2: number): number {
    const { high, w } = this, from = high[z * w + x], to = high[z2 * w + x2], skew = x !== x2 && z !== z2;
    if (to === Infinity || (skew && !this.aslant)) return 0;
    let price = skew ? 7 : 5;
    if (!this.jump) { if (to > 0 || (skew && (high[z * w + x2] > 0 || high[z2 * w + x] > 0))) return 0; }
    // Whoever got stuck in a wall may leave it.
    else if (from !== Infinity) {
      if (to - from > this.jump) return 0;
      // Up, down and along an edge only straight.
      if (skew && (Math.abs(to - from) > LEVEL || Math.abs(high[z * w + x2] - from) > LEVEL || Math.abs(high[z2 * w + x] - from) > LEVEL)) return 0;
      if (this.dear) price *= this.dear[z2 * w + x2] + 1;
      return to - from > LEVEL ? price + this.effort : price;
    }
    return this.dear ? price * (this.dear[z2 * w + x2] + 1) : price;
  }
  /** `spread` for ground where steps differ. The work goes from the goal outwards, so the steps are those that lead here. */
  private around(c: number, x: number, z: number, at: number): void {
    const { w, h, high, into: far } = this;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const nx = x + a, nz = z + b;
      if ((!a && !b) || nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const n = nz * w + nx;
      if (high[n] === Infinity || (!this.jump && high[n] > 0)) continue;
      const price = this.step(nx, nz, x, z);
      if (price) this.near(n, at + price, far);
    }
    for (const l of this.links) if (l.to === c && high[l.from] !== Infinity) this.near(l.from, at + l.price, far);
  }
  private near(n: number, d: number, far: Uint16Array): void { if (d < far[n]) { far[n] = d; this.rings[d & (RINGS - 1)].push(n); this.left++; } }

  /** As `straight`, along cells as high as the first, none of them dearer than `most`. */
  private even(x: number, z: number, x2: number, z2: number, most: number, r = 0.33): boolean {
    const d = hyp(x2 - x, z2 - z), level = this.over(x, z);
    if (d < 1e-3) return true;
    const ux = (x2 - x) / d, uz = (z2 - z) / d;
    const sx = ux > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1, ix = Math.abs(1 / ux), iz = Math.abs(1 / uz);
    for (let n = -1; n < 2; n++) {
      const px = x - uz * (n * r), pz = z + ux * (n * r);
      let cx = Math.floor(px), cz = Math.floor(pz), t = 0;
      let tx = ux === 0 ? Infinity : (ux > 0 ? cx + 1 - px : px - cx) * ix, tz = uz === 0 ? Infinity : (uz > 0 ? cz + 1 - pz : pz - cz) * iz;
      while (t < d - 1e-3) {
        const high = this.at(cx, cz);
        if (high === Infinity || Math.abs(high - level) > LEVEL || (this.dear && this.dear[cz * this.w + cx] > most)) return false;
        if (tx < tz) { t = tx; cx += sx; tx += ix; } else { t = tz; cz += sz; tz += iz; }
      }
    }
    return true;
  }
  /** `next` and `leg` for ground where steps differ. */
  private find(far: Uint16Array, px: number, pz: number, ahead: number): boolean {
    const { w, h, high, dear } = this;
    let x = Math.floor(px), z = Math.floor(pz), any = false;
    if (x < 0 || z < 0 || x >= w || z >= h) return false;
    let most = dear ? dear[z * w + x] : 0;
    this.how = 'walk';
    for (let n = 0; n < ahead; n++) {
      const c = z * w + x, low = high[c] === Infinity ? NO_WAY : far[c];
      let best = Infinity, nx = x, nz = z, link = false;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const cx = x + a, cz = z + b;
        if ((!a && !b) || cx < 0 || cz < 0 || cx >= w || cz >= h || far[cz * w + cx] >= low) continue;
        const price = this.step(x, z, cx, cz), all = far[cz * w + cx] + price;
        if (price && all < best) { best = all; nx = cx; nz = cz; }
      }
      for (const l of this.links) if (l.from === c && far[l.to] < low && far[l.to] + l.price < best) { best = far[l.to] + l.price; nx = l.to % w; nz = (l.to / w) | 0; link = true; }
      if (best === Infinity) break;
      const to = nz * w + nx, rise = this.jump && high[c] !== Infinity ? high[to] - high[c] : 0;
      // First to where one leaves the ground, and only from there on.
      if (link || Math.abs(rise) > LEVEL) {
        if (!any) { this.tx = nx + 0.5; this.tz = nz + 0.5; this.how = link ? 'link' : rise > 0 ? 'jump' : 'walk'; any = true; }
        break;
      }
      x = nx; z = nz;
      if (dear && dear[to] > most) most = dear[to];
      if (any && !this.even(px, pz, x + 0.5, z + 0.5, most)) break;
      this.tx = x + 0.5; this.tz = z + 0.5; any = true;
    }
    return any;
  }
  /**
   * As `next`, and it also says how to get there: on foot, by a jump up, or by a `link`. A jump and a link are only told once
   * somebody stands on the cell where they begin; until then it is the way to that cell.
   */
  leg(way: Way, px: number, pz: number, ahead = 9): Leg | null {
    if (this.rich) return this.find(way.far, px, pz, ahead) ? { x: this.tx, z: this.tz, how: this.how } : null;
    const to = this.next(way, px, pz, ahead);
    return to && { x: to[0], z: to[1], how: 'walk' };
  }
  /**
   * Where to run from somebody: `way` is the way to them. Of the cells within so many steps it takes the one that is farthest from
   * them by foot and that one reaches first, so nobody runs into a dead end that can be seen from there. It stays on the level. Null
   * where no place is better than this one.
   */
  flee(way: Way, px: number, pz: number, steps = 12): [x: number, z: number] | null {
    const { w, h, high } = this, { far } = way, x0 = Math.floor(px), z0 = Math.floor(pz), first = z0 * w + x0;
    if (x0 < 0 || z0 < 0 || x0 >= w || z0 >= h || far[first] === NO_WAY) return null;
    if (!this.reached) { this.reached = new Int32Array(w * h); this.before = new Int32Array(w * h); }
    const { reached, before } = this, round = ++this.round, edge = [first];
    reached[first] = round;
    let best = first, most = far[first], from = 0;
    for (let n = 1; n <= steps; n++) {
      const to = edge.length;
      for (; from < to; from++) {
        const c = edge[from], x = c % w, z = (c / w) | 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const nx = x + a, nz = z + b, k = nz * w + nx;
          if ((!a && !b) || nx < 0 || nz < 0 || nx >= w || nz >= h || reached[k] === round || Math.abs(high[k] - high[c]) > LEVEL || !this.step(x, z, nx, nz)) continue;
          // They would be there sooner.
          if (far[k] === NO_WAY || far[k] <= n * 6) continue;
          reached[k] = round; before[k] = c; edge.push(k);
          if (far[k] - n > most) { most = far[k] - n; best = k; }
        }
      }
    }
    if (best === first) return null;
    // Back along the way there, to the last place that one can walk to straight.
    for (let c = best; ; c = before[c]) {
      const x = (c % w) + 0.5, z = ((c / w) | 0) + 0.5;
      if (before[c] === first || this.even(px, pz, x, z, 20)) return [x, z];
    }
  }
  /**
   * Where to head for from a place to follow a way: the last of the next `ahead` cells that can be
   * walked to in a straight line. Null where there is none, or where it is not known yet.
   */
  next(way: Way, px: number, pz: number, ahead = 9): [x: number, z: number] | null {
    if (this.rich) return this.find(way.far, px, pz, ahead) ? [this.tx, this.tz] : null;
    const { w, h } = this, { far } = way;
    let x = Math.floor(px), z = Math.floor(pz), bx = 0, bz = 0, any = false;
    for (let n = 0; n < ahead; n++) {
      let low = this.at(x, z) === Infinity ? NO_WAY : far[z * w + x], nx = x, nz = z;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const cx = x + a, cz = z + b;
        if (cx < 0 || cz < 0 || cx >= w || cz >= h || far[cz * w + cx] >= low || (a && b && (this.at(x, cz) > 0 || this.at(cx, z) > 0))) continue;
        low = far[cz * w + cx]; nx = cx; nz = cz;
      }
      if (nx === x && nz === z) break;
      x = nx; z = nz;
      if (any && !this.straight(px, pz, x + 0.5, z + 0.5)) break;
      bx = x + 0.5; bz = z + 0.5; any = true;
    }
    return any ? [bx, bz] : null;
  }
}

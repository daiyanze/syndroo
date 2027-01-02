// Voices in a room with many people, as the server passes them on. Nothing here knows a page.

/** With more than so many people in one channel of a server, what they say goes by way of the server. Up to then everybody is connected straight to everybody. */
export const CROWD = 8;
/** Milliseconds of sound in one bit, and how many bits a player sends at once. */
export const BIT = 20;
export const BITS = 3;
/** How many may be heard at once in one channel. Whoever begins later has to wait until somebody is silent, as no one could follow them anyway. */
const AT_ONCE = 6;
/** Whoever sends nothing for as many milliseconds has finished. */
const DONE = 400;
/** What everybody said is gathered for so long and sent as one message, so that six who talk cost no more messages than one. */
const GATHER = BIT * BITS;
/** As many characters in one bit. One of 24 kbit/s has about 80. */
const LONGEST = 400;

/** From a player to the server: the bits of its voice, and the number of the first one. */
export interface Said { t: 'said'; n: number; d: string[] }
/** From the server to everybody in the channel: who, the number of the first bit, the bits. */
export interface Heard { t: 'heard'; all: [id: number, n: number, d: string[]][] }

/** Gathers what is said and gives it to those in the same channel, and to nobody else. */
export class Voices {
  private at = new Map<number, string>();
  private now = new Map<string, Map<number, number>>();
  private kept = new Map<string, Map<number, [number, string[]]>>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private send: (to: number[], what: Heard) => void) {}

  /** Everything that a `Voice` tells. True when it is only for here. */
  heard(from: number, w: any): boolean {
    if (w?.t === 'hi' || w?.t === 'at') { this.at.set(from, String(w.channel ?? '').slice(0, 40)); return false; }
    if (w?.t === 'bye') { this.gone(from); return false; }
    if (w?.t !== 'said') return false;
    const channel = this.at.get(from), now = performance.now();
    if (!channel || !Number.isSafeInteger(w.n) || w.n < 0 || !Array.isArray(w.d) || !w.d.length || w.d.length > BITS * 2 || !w.d.every((b: unknown) => typeof b === 'string' && b.length <= LONGEST)) return true;
    const talk = this.now.get(channel) ?? this.now.set(channel, new Map()).get(channel)!;
    for (const [id, last] of talk) if (now - last > DONE) talk.delete(id);
    if (!talk.has(from) && talk.size >= AT_ONCE) return true;
    talk.set(from, now);
    const kept = this.kept.get(channel) ?? this.kept.set(channel, new Map()).get(channel)!, was = kept.get(from);
    // Two that came right behind each other go together, unless something is missing in between.
    if (was && was[0] + was[1].length === w.n && was[1].length < BITS * 3) was[1].push(...w.d); else kept.set(from, [w.n, [...w.d]]);
    this.timer ??= setTimeout(() => this.out(), GATHER);
    return true;
  }
  gone(id: number): void { this.at.delete(id); for (const m of [...this.now.values(), ...this.kept.values()]) m.delete(id); }
  close(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; this.at.clear(); this.now.clear(); this.kept.clear(); }

  private out(): void {
    this.timer = null;
    for (const [channel, kept] of this.kept) {
      // Whoever has gone elsewhere meanwhile is not heard here any more.
      const all: Heard['all'] = [...kept].filter(([id]) => this.at.get(id) === channel).map(([id, [n, d]]) => [id, n, d]);
      const to = [...this.at].filter(([id, c]) => c === channel && !(all.length === 1 && all[0][0] === id)).map(([id]) => id);
      if (all.length && to.length) this.send(to, { t: 'heard', all });
    }
    this.kept.clear();
  }
}

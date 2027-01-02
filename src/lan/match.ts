import { ahead, blend, carry, copy, diff, patch, type Plain, type Smooth, swap } from './patch';
import { type Grain, grainOf, Packer, settle, Unpacker } from './pack';
import type { Seat } from './room';

/** What a match needs of its room: a `Room`, the `FrameRoom` of a game with mods, or a `ServerRoom`. */
export interface MatchRoom {
  /** The own seat, or -1 for a server, which has none. */
  readonly me: number;
  readonly lead: number;
  readonly host: boolean;
  readonly closed: boolean;
  readonly linked?: boolean;
  readonly seats: readonly Seat[];
  lock(on?: boolean): Promise<void>;
  /** Whether the host is a server that reaches everybody over a line on which nothing gets lost by itself. */
  readonly served?: boolean;
  /** @internal */
  send(to: number, note: any, fast?: boolean): void;
  /** The same for several, for a room that can save work that way. @internal */
  sendAll?(to: readonly number[], note: any, fast?: boolean): void;
  /** @internal */
  attend(fn: ((from: number, note: any) => void) | null, swap?: (() => void) | null, how?: { round: number; fresh: (id: number) => void } | null): void;
}

export interface Rules<S, I> extends Smooth {
  /** What this player does in this step. Runs on every device. */
  read: () => I;
  /** One step of the rules, by seat. A seat without an entry has no player, or one who is not answering. Only runs on the host. */
  step: (inputs: Record<number, I>) => void;
  /** Everything that is needed to draw. Only runs on the host. Plain data without NaN or Infinity. */
  save: () => S;
  /**
   * For a room with `handover`: this device is the host from now on, and `step` goes on from this state,
   * the newest that came in. Nothing had come yet when it is null; then the round begins anew. What the
   * rules need and `save` does not give is lost, so chance has to be in there too, see `Rng.state`.
   */
  load?: (state: S | null) => void;
  /** What happened and is not in the state, for sounds and sparks. On a guest it runs when the picture gets there. */
  told?: (what: any) => void;
  /** Guests can send anything. Returns what the rules may take, or null. */
  check?: (input: any) => I | null;
  /** What goes on when an input is late: the last one, without what must only count once, such as a jump. */
  hold?: (input: I) => I;
  /** Others may come in while the match is on. */
  late?: boolean;
  /** Steps from one state that is sent to the next. 1 unless said otherwise; more sends less, and shows it later. */
  every?: number;
  /**
   * By the name of a number, wherever it is in the state: the smallest step that anybody would see, as in
   * `{ x: 0.01, yaw: 0.01 }`. Without it numbers keep three digits. Only counts on a server, where less is sent for it.
   */
  grain?: Record<string, number>;
  /**
   * When the network is too crowded for everybody to send in every step, all send less often until it
   * is calm again. Only the host looks, and only its numbers count. What is left out is as in `CROWD`;
   * false never sends less.
   */
  crowd?: Partial<Crowd> | false;
  /** For a guest whose own player is to move at once, and not only when the host has answered. */
  own?: Own<S, I>;
}

/**
 * A guest works out ahead what its own player does. The host still decides: when its answer differs,
 * the player glides over to where the host has it.
 */
export interface Own<S, I> {
  /** What belongs to the player in this seat, as an object inside the state. Nothing while there is none. */
  of: (state: S, seat: number) => any;
  /**
   * One step of the rules for `mine` alone, the same that `step` does with it. Changes `mine` and
   * nothing else, and runs several times for one input, so no sounds in here. `state` is the newest there is.
   */
  move: (mine: any, input: I, state: S) => void;
}

/** When a match sends less because the network is crowded, and when it goes back. Steps are 60 to a second. */
export interface Crowd {
  /** Fewer players than this, the host among them, never send less: they do not fill a network by themselves. */
  players: number;
  /** Steps from one message to the next while it is crowded, for the host and the guests. */
  every: number;
  /** An answer that takes this many steps more than the quickest one so far counts as late. */
  late: number;
  /** How many of those who answer have to be late, from 0 to 1. One alone may just be far from the router. */
  share: number;
  /** Steps over which the host looks, and how many such looks in a row have to be bad. */
  look: number;
  looks: number;
  /** Steps without lateness before it tries to send everything again. Twice as long after each try that failed, up to `most`. */
  calm: number;
  most: number;
}
/** Worked out with a made-up Wi-Fi, not yet with real phones. This is the one place to change them. */
export const CROWD: Readonly<Crowd> = { players: 5, every: 2, late: 4, share: 0.5, look: 30, looks: 2, calm: 300, most: 3600 };

/**
 * `ages` is how many steps old the newest state was that the guest knew, for each message since the last look,
 * and `best` the least so far. `done` is the last input that was used, `spare` the fewest that were left over in the last `seen` steps.
 */
interface Line { queue: [number, any][]; last: unknown; got: number; dry: number; ack: number; done: number; spare: number; seen: number; ages: number[]; best: number;
  /** On a server: the steps of the last three states that this guest has, the newest first, the last thing it was told, and when it last had to begin anew. */
  chain: number[]; told: number; anew: number }

/** Messages in which a guest repeats an input, in case one gets lost, and the longest it may be told to wait between two. */
const TIMES = 4;
const RARE = 4;
/** Looks after a try in which the host makes up its mind at once. */
const TRIAL = 6;
/** Steps for which a late input goes on, and inputs that may wait before some are left out. */
const HOLD = 15;
const QUEUE = 3;
/** Steps for which old states are kept, to build on. */
const KEPT = 120;
/** Steps over which a guest looks at how late states are, and how far its picture goes on without the next one. */
const LOOK = 60;
const REACH = 4;
/** Text up to this many bytes fits into one packet as it is. Packing it would only take time. */
const SMALL = 1000;
/** Inputs without an answer after which the own player waits, too. */
const AHEAD = 30;
/** With more players than this a server lets them say what they do only as often as it says how things stand. */
const MANY = 8;
/** The first byte of what a server sends, where the others have whether it is packed. */
const SERVED = 2;
const line = (done: number): Line => ({ queue: [], last: undefined, got: done, dry: 0, ack: 0, done, spare: Infinity, seen: 0, ages: [], best: Infinity, chain: [], told: 0, anew: -1 });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The first byte says whether the rest is packed. What is small goes out at once, without a promise in between. */
function squeeze(text: string, send: (data: ArrayBuffer) => void): void {
  const mark = (packed: number, data: Uint8Array) => { const out = new Uint8Array(data.length + 1); out[0] = packed; out.set(data, 1); send(out.buffer); };
  const raw = new TextEncoder().encode(text);
  if (raw.length <= SMALL) mark(0, raw);
  else void new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer().then((data) => mark(1, new Uint8Array(data)));
}
function unfold(data: ArrayBuffer, take: (text: string) => void): void {
  if (new Uint8Array(data)[0] > 1) return;
  const rest = data.slice(1);
  if (!new Uint8Array(data)[0]) take(new TextDecoder().decode(rest));
  else void new Response(new Blob([rest]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(take).catch(() => {});
}

/**
 * One round that everybody in a room plays. The host runs the rules. Guests send what they do and
 * draw the newest that the host has said. Where the next state is not there yet, what moves goes on
 * for a moment, and glides over when it went another way. Their own player goes ahead, see `own`.
 * Call `step` in every step of the loop, on every device, and draw `state`.
 */
export class Match<S, I> {
  private lines = new Map<number, Line>();
  /** What was sent, or has come in, by its step. */
  private states = new Map<number, Plain>();
  private now = 0;
  /** Guests: where the picture is, in steps of the host. */
  private head = -1;
  private pace = 1;
  private newest = -1;
  private at = 0;
  /** Guests: what is left of the way from where the picture went on to, to where things really are. */
  private drift: { from: Plain; to: Plain; k: number } | null = null;
  /** Guests: the step that was drawn last, and the newest state at that time. */
  private drawn = -1;
  private knew = -1;
  /** Guests: how far the newest state was ahead of the own steps, for the last `LOOK` of them. */
  private leads: number[] = [];
  /** Guests with `own`: inputs without an answer, and the last of them that the newest state has in it. */
  private open: [number, I | null][] = [];
  private done = 0;
  private based = -1;
  /** The own player after the last step and the one before, and what is left of the way over to it. */
  private mine: Plain = null;
  private was: Plain = null;
  private slip: { from: Plain; to: Plain; k: number } | null = null;
  private events: [number, unknown][] = [];
  private sent: [number, unknown][] = [];
  private every: number;
  private crowd: Crowd | null;
  /** Steps from one input message to the next. More than 1 while the network is crowded. */
  private gap = 1;
  /** Host: bad looks in a row, steps since the last change or bad look, and how long it has to be calm before the next try. */
  private bad = 0;
  private quiet = 0;
  private wait = 0;
  /** Tells this match from the one before in the same room. */
  private round: number;
  /** Whether this device runs the rules. It changes when another one becomes the host. */
  private leading: boolean;
  /** Counts the hosts, so that nothing of the last one is taken for the next one's. */
  private era = 0;
  /** The last inputs of everybody that the newest state has in it. */
  private dones: Record<number, number> = {};
  /** The last picture under the old host, until there is one from the new one. */
  private kept: Plain = null;
  private grain: Grain;
  private packer: Packer;
  /** A server: what happened, with a number for each, and the number of the last one when a state was sent. */
  private news: { at: number; no: number; d: Plain }[] = [];
  private no = 0;
  private noAt = new Map<number, number>();
  /** A server: the step of the last state that was sent. */
  private put = -1;
  /** Guests of a server: the states as they came. The ones in `states` go to the game, which may change them. */
  private pure = new Map<number, Plain>();
  /** Guests of a server: that it is one, the steps from one message to the next, and a state that could not be read. */
  private sure = false;
  private rest = 1;
  private lost = 0;

  constructor(readonly room: MatchRoom, private rules: Rules<S, I>, round = 0) {
    this.every = rules.every ?? 1;
    this.crowd = rules.crowd === false ? null : { ...CROWD, ...rules.crowd };
    this.round = round;
    this.grain = grainOf(rules.grain);
    this.packer = new Packer(this.grain);
    this.leading = room.host;
    room.attend((from, note) => (this.leading ? this.fromGuest(from, note) : this.fromHost(note)), rules.load ? () => this.swap() : null, { round, fresh: (id) => this.lines.delete(id) });
    if (room.host && !rules.late) void room.lock();
  }

  /** What to draw. `between` is how far the loop is into its next step. Nothing until the first state is there. */
  state(between = 0): S | null {
    if (this.leading) { const s = this.rules.save(); return this.drift ? (carry(s as Plain, this.drift.from, this.drift.to, this.drift.k, this.rules) as S) : s; }
    if (this.head < 0) return this.kept as S | null;
    const s = this.picture(between);
    const old = this.mine && this.rules.own!.of(s, this.room.me);
    return old ? (swap(s as Plain, old, this.mineAt(between)) as S) : s;
  }
  private picture(between: number): S {
    // Something new came in after the picture had gone on without it: it glides over from there.
    if (this.knew >= 0 && this.knew !== this.newest && this.drawn > this.knew) {
      const was = this.stateAt(this.drawn, this.knew);
      this.drift = { from: this.drift ? carry(was, this.drift.from, this.drift.to, this.drift.k, this.rules) : was, to: this.stateAt(this.drawn, this.newest), k: 1 };
    }
    if (this.kept) { this.drift = { from: this.kept, to: this.stateAt(this.head + between * this.pace, this.newest), k: 1 }; this.kept = null; }
    this.knew = this.newest;
    this.drawn = this.head + between * this.pace;
    const s = this.stateAt(this.drawn, this.newest);
    return (this.drift ? carry(s, this.drift.from, this.drift.to, this.drift.k, this.rules) : s) as S;
  }
  /** The state at a step, or in between, or a little after the newest one, as if nothing after `last` was there. */
  private stateAt(t: number, last: number): Plain {
    if (t > last) {
      const [c, b, a] = [...this.states.keys()].filter((k) => k <= last).sort((x, y) => y - x);
      const s = this.states.get(c)!;
      return a === undefined || c - a > 12 ? s : ahead(s, this.states.get(b)!, this.states.get(a)!, c - b, b - a, Math.min(REACH, t - c), this.rules);
    }
    let [lo, hi] = [-1, Infinity];
    for (const k of this.states.keys()) { if (k <= t && k > lo) lo = k; if (k > t && k < hi) hi = k; }
    if (lo < 0) return this.states.get(hi)!;
    if (hi === Infinity) return this.states.get(lo)!;
    return blend(this.states.get(lo), this.states.get(hi), (t - lo) / (hi - lo), this.rules);
  }
  /** Guests: nothing has come from the host for a second. It may be looking at something else. */
  get waiting(): boolean { return !this.leading && performance.now() - this.at > 1000; }

  /** Whether everybody sends less at the moment, because the network is crowded. See `Rules.crowd`. */
  get slowed(): boolean { return this.gap > 1; }

  step(): void {
    // Some games bring a room of their own, with only what they need. One that does not say that it is out is not.
    if (this.room.closed || (this.leading && this.room.linked === false)) return;
    if (this.leading) this.lead(); else this.follow();
  }

  /** Only the host: goes to `told` on every device. */
  tell(what: unknown): void {
    // A server sends it along with the next state.
    if (this.room.served) this.news.push({ at: this.now, no: ++this.no, d: copy(what) });
    else     for (const s of this.room.seats) if (s.id !== this.room.me) this.room.send(s.id, { k: 'tell', r: this.round, at: this.now, d: copy(what) });
    this.rules.told?.(what);
  }
  /** The room stays, for another round. */
  end(): void { this.room.attend(null); }

  /** Another one is the host. This device takes the rules over, hands them on, or listens to somebody else. */
  private swap(): void {
    const was = this.leading;
    if (was && this.room.host) return;
    const seen = was ? copy(this.rules.save()) : (this.state() as Plain);
    this.leading = this.room.host;
    const last = this.states.get(this.newest);
    this.era++;
    for (const [, what] of this.events.splice(0)) this.rules.told?.(what);
    this.states.clear();
    this.pure.clear();
    this.lines.clear();
    this.drift = this.kept = null;
    this.at = performance.now();
    if (this.leading) {
      this.rules.load!(last === undefined ? null : (structuredClone(last) as S));
      this.now = Math.max(0, this.newest);
      for (const [id, n] of Object.entries(this.dones)) if (+id !== this.room.me) this.lines.set(+id, line(n));
      if (seen) this.drift = { from: seen, to: copy(this.rules.save()), k: 1 };
    } else {
      if (was) { this.open = []; this.sent = []; this.mine = this.was = this.slip = null; }
      this.kept = seen;
      this.leads = [];
    }
    this.newest = this.head = this.knew = this.based = this.drawn = -1;
    this.done = this.bad = this.quiet = this.wait = 0;
    this.gap = 1;
  }

  // ---- host ----
  private lead(): void {
    // A server has no player of its own.
    const inputs: Record<number, I> = this.room.me < 0 ? {} : { [this.room.me]: this.rules.read() };
    const here = new Set<number>();
    for (const s of this.room.seats) if (!s.gone) here.add(s.id);
    for (const id of [...this.lines.keys()]) if (!here.has(id)) this.lines.delete(id);
    for (const [id, l] of this.lines) {
      // Too many waiting: those that say the same as the next one are not missed.
      while (l.queue.length > QUEUE + this.batch - 1 && (l.queue.length > 12 || this.idle(l))) l.queue.shift();
      // Some that are left over in every step only make all that follow late.
      if (l.seen >= 60) { if (l.spare && this.idle(l)) l.queue.shift(); l.seen = 0; l.spare = Infinity; }
      if (l.queue.length) { const [n, input] = l.queue.shift()!; l.last = input; l.done = n; l.dry = 0; inputs[id] = input; }
      else if (l.last !== undefined && l.dry++ < HOLD) inputs[id] = this.rules.hold ? this.rules.hold(l.last as I) : (l.last as I);
      l.seen++;
      l.spare = Math.min(l.spare, l.queue.length);
    }
    this.now++;
    if (this.drift && (this.drift.k *= 0.85) < 0.01) this.drift = null;
    this.rules.step(inputs);
    if (this.crowd) this.look(this.crowd);
    if (this.now % Math.max(this.every, this.gap) === 0) this.publish();
  }
  /**
   * On a crowded network messages wait in line, so answers come later and later. Then the host and the
   * guests send less, all at once: what one side saves alone goes into receipts for the other.
   */
  private look(c: Crowd): void {
    this.quiet++;
    if (this.now % c.look) return;
    let heard = 0, late = 0;
    for (const l of this.lines.values()) {
      // Somebody who is looking at something else says nothing, and does not count.
      if (!l.ages.length) continue;
      const usual = l.ages.sort((a, b) => a - b)[l.ages.length >> 1];
      l.best = Math.min(l.best, l.ages[0]);
      l.ages = [];
      heard++;
      // While less is sent, the newest state is older for that reason alone.
      if (usual - l.best - (this.gap - 1) >= c.late) late++;
    }
    const full = heard + 1 >= c.players && late >= heard * c.share;
    this.bad = full ? this.bad + 1 : 0;
    if (!this.slowed) {
      // Just after a try it is known to have been crowded, so the first bad look is enough.
      if (this.bad >= (this.wait && this.quiet <= c.look * TRIAL ? 1 : c.looks)) {
        // Soon after a try: it came too early, so the next one waits longer.
        this.wait = this.wait && this.quiet < c.most ? Math.min(c.most, this.wait * 2) : c.calm;
        this.gap = c.every;
        this.quiet = 0;
      }
    } else if (full) this.quiet = 0;
    else if (this.quiet >= this.wait) { this.gap = 1; this.quiet = 0; }
  }
  /** Whether nobody misses the next input: the one after it says the same, or it has nothing that counts once. */
  private idle({ queue: [a, b] }: Line): boolean {
    return !!b && (same(a[1], b[1]) || (!!this.rules.hold && same(a[1], this.rules.hold(a[1]))));
  }
  /** A server with many players: how many steps of a guest come at once. */
  private get batch(): number { return this.room.served && this.lines.size > MANY ? Math.min(RARE, this.every) : 1; }
  /**
   * From a server nothing gets lost by itself, so what it sent last is what a guest has. Nearly everybody has the same,
   * and it is written only once. A guest gets its first state when it has said something, so that it is there to hear it.
   */
  private serve(): void {
    const last = this.states.get(this.put), now = settle(this.rules.save(), last, this.grain);
    this.states.set((this.put = this.now), now);
    this.noAt.set(this.now, this.no);
    for (const k of this.states.keys()) if (k <= this.now - KEPT) { this.states.delete(k); this.noAt.delete(k); }
    while (this.news.length && this.news[0].at <= this.now - KEPT) this.news.shift();
    const by = new Map<string, Line[]>(), ids = new Map<Line, number>();
    for (const s of this.room.seats) {
      const l = s.gone ? undefined : this.lines.get(s.id);
      if (!l) continue;
      if (l.chain.length && !this.states.has(l.chain[0])) l.chain = [];
      l.chain = l.chain.filter((n) => this.states.has(n));
      const key = `${l.chain} ${l.told}`;
      ids.set(l, s.id);
      const all = by.get(key); if (all) all.push(l); else by.set(key, [l]);
    }
    const rest = this.batch, p = this.packer;
    for (const all of by.values()) {
      const { chain, told } = all[0];
      p.start(SERVED);
      for (const n of [this.round, this.now, this.gap - 1, rest - 1, chain.length]) p.count(n);
      for (const n of chain) p.count(this.now - n);
      if (chain.length) p.state(now, this.states.get(chain[0]), this.states.get(chain[1]), this.states.get(chain[2])); else p.whole(now);
      p.whole(this.news.filter((e) => e.no > told).map((e) => [this.now - e.at, e.d]));
      // What its own player has done so far is different for each, but all of them together are only a few bytes.
      p.whole(this.rules.own ? [...this.lines].map(([id, l]) => [id, this.now - l.done]) : null);
      const data = p.done(), to = all.map((l) => ids.get(l)!);
      if (this.room.sendAll) this.room.sendAll(to, data, true); else for (const id of to) this.room.send(id, data, true);
      for (const l of all) { l.chain = [this.now, ...chain].slice(0, 3); l.told = this.no; if (!chain.length) l.anew = this.now; }
    }
  }
  private publish(): void {
    if (this.room.served) return this.serve();
    const guests = this.room.seats.filter((s) => s.id !== this.room.me && !s.gone);
    if (!guests.length) return;
    const now = copy(this.rules.save());
    this.states.set(this.now, now);
    for (const k of this.states.keys()) if (k <= this.now - KEPT) this.states.delete(k);
    // Most guests know the same state, so there is little to work out more than once.
    const by = new Map<number, number[]>();
    for (const { id } of guests) {
      const ack = this.lines.get(id)?.ack ?? 0;
      const base = this.states.has(ack) ? ack : 0;
      by.set(base, [...(by.get(base) ?? []), id]);
    }
    const e = this.slowed ? this.gap : undefined;
    const i = this.rules.own && Object.fromEntries([...this.lines].map(([id, l]) => [id, l.done]));
    for (const [base, ids] of by) {
      const text = JSON.stringify({ r: this.round, n: this.now, b: base, e, i, d: base ? diff(this.states.get(base), now) : now });
      squeeze(text, (data) => { for (const id of ids) this.room.send(id, data, true); });
    }
  }
  private legal(input: any): I | null { return this.rules.check ? this.rules.check(input) : input ?? null; }
  private fromGuest(from: number, m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (m instanceof ArrayBuffer || m.k !== 'do' || m.r !== this.round || !Array.isArray(m.i)) return;
    let l = this.lines.get(from);
    if (!l) this.lines.set(from, (l = line(0)));
    const n = Number(m.n);
    if (!Number.isSafeInteger(n)) return;
    const a = Number(m.a);
    if (a > l.ack) l.ack = a;
    if (a > 0 && a <= this.now) l.ages.push(this.now - a);
    // A state did not get through to this guest, or it could not be used. It goes on from the last one that did.
    if (Number(m.w) > l.anew) {
      l.chain = l.ack && this.states.has(l.ack) ? [l.ack] : [];
      l.told = Math.min(l.told, this.noAt.get(l.ack) ?? l.told);
      l.anew = this.now;
    }
    // Each message repeats the last few inputs, in case one got lost. On a sure line it says how often each of them is meant.
    const times: unknown[] = Array.isArray(m.t) ? m.t : [];
    const all = m.i.slice(0, TIMES * RARE).flatMap((i, k) => (times.length ? Array<unknown>(Math.max(1, Math.min(RARE * RARE, Number(times[k]) || 1))).fill(i) : [i]));
    for (let i = all.length - 1; i >= 0; i--) if (n - i > l.got) {
      l.got = n - i;
      const input = this.legal(all[i]);
      if (input !== null && input !== undefined) l.queue.push([n - i, input]);
      // Its guest need not wait for an answer to what is not taken.
      else if (l.queue.length) l.queue[l.queue.length - 1][0] = n - i; else l.done = n - i;
      // The host may be looking at something else for a long time.
      if (l.queue.length > 60) l.queue.shift();
    }
  }

  // ---- guest ----
  private follow(): void {
    this.now++;
    const input = this.rules.read();
    if (this.sure) this.say(copy(input));
    else this.sent = [[this.now, copy(input)] as [number, unknown], ...this.sent].slice(0, TIMES * this.gap);
    if (!this.sure && this.now % this.gap === 0) this.room.send(this.room.lead, { k: 'do', r: this.round, n: this.now, a: Math.max(0, this.newest), i: this.sent.map((s) => s[1]) }, true);
    if (this.rules.own) this.guess(this.legal(copy(input)));
    if (this.newest < 0) return;
    if (this.drift && (this.drift.k *= 0.7) < 0.02) this.drift = null;
    this.leads.push(this.newest - this.now);
    if (this.leads.length > LOOK) this.leads.shift();
    const goal = this.goal();
    const off = goal - this.head - 1;
    // A little faster or slower gets it there without a jump.
    if (this.head < 0 || Math.abs(off) > 30) { this.head = Math.max(0, goal); this.pace = 1; this.leads = []; this.drift = null; this.knew = -1; }
    else {
      this.pace = Math.max(0, Math.min(this.newest + REACH - this.head, 1 + Math.max(-0.2, Math.min(1, off * (off > 1 ? 0.2 : 0.1)))));
      this.head += this.pace;
    }
    while (this.events.length && this.events[0][0] <= this.head) this.rules.told?.(this.events.shift()![1]);
    // The host may still build on a state that the picture has passed.
    for (const k of this.states.keys()) if (k < this.newest - KEPT) this.states.delete(k);
  }
  /** To a server: everything once, and what goes on for several steps as one. */
  private say(input: Plain): void {
    this.sent.unshift([this.now, input]);
    if (this.now % Math.max(this.gap, this.rest)) return;
    const i: unknown[] = [], t: number[] = [];
    for (const [, x] of this.sent) if (t.length && same(x, i[i.length - 1])) t[t.length - 1]++; else { i.push(x); t.push(1); }
    this.sent = [];
    this.room.send(this.room.lead, { k: 'do', r: this.round, n: this.now, a: Math.max(0, this.newest), i, t, w: this.lost || undefined }, false);
  }
  /**
   * Where the picture should be: at the newest state, going by when they usually came in the last
   * second. The later ones are made up for by going on without them.
   */
  private goal(): number {
    const usual = [...this.leads].sort((a, b) => a - b)[Math.floor(this.leads.length * 0.4)];
    // After a long frame, here or at the host, some steps are left out, and all states come sooner or later from then on.
    const [soon, late] = [this.leads.slice(-8), this.leads.slice(-12)];
    if (soon.length === 8 && Math.min(...soon) > usual + 1) { this.leads = soon; return this.goal(); }
    if (late.length === 12 && Math.max(...late) < usual - 1) { this.leads = late; return this.goal(); }
    return this.now + usual;
  }

  /** Takes the own player one step on, and starts again from the host's word when there is a new one. */
  private guess(input: I | null): void {
    const { of, move } = this.rules.own!;
    const s = this.states.get(this.newest) as S | undefined;
    const base = s && of(s, this.room.me);
    if (this.based !== this.newest) {
      this.based = this.newest;
      this.open = this.open.filter(([n]) => n > this.done);
      const seen = this.mine && this.mineAt(1);
      this.mine = base ? structuredClone(base) : null;
      if (this.mine) for (const [, i] of this.open.slice(0, AHEAD)) if (i !== null) move(this.mine, i, s!);
      this.slip = seen && this.mine ? { from: seen, to: structuredClone(this.mine), k: 1 } : null;
    }
    if (this.slip && (this.slip.k *= 0.85) < 0.01) this.slip = null;
    // The host may be looking at something else for a long time.
    if (this.open.length > 200) this.open.shift();
    this.open.push([this.now, input]);
    this.was = this.mine;
    // A new host has said nothing yet.
    if (!this.mine || !s || input === null || this.open.length > AHEAD) return;
    this.mine = structuredClone(this.mine);
    move(this.mine, input, s!);
  }
  private mineAt(between: number): Plain {
    const at = blend(this.was, this.mine, between, this.rules);
    return this.slip ? carry(at, this.slip.from, this.slip.to, this.slip.k, this.rules) : at;
  }

  private fromHost(m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (!(m instanceof ArrayBuffer)) {
      if (m.k === 'tell' && m.r === this.round) this.events.push([Number(m.at), m.d]);
      return;
    }
    if (new Uint8Array(m, 0, 1)[0] === SERVED) { this.fromServer(m); return; }
    const era = this.era;
    unfold(m, (text) => {
      if (era !== this.era) return;
      let s: { r: number; n: number; b: number; d: Plain; e?: number; i?: Record<number, number> };
      try { s = JSON.parse(text); } catch { return; }
      if (s.r !== this.round || (s.b && !this.states.has(s.b))) return;
      this.at = performance.now();
      this.states.set(s.n, s.b ? patch(this.states.get(s.b), s.d) : s.d);
      if (s.n > this.newest) { this.newest = s.n; this.gap = Math.max(1, Math.min(RARE, Math.floor(Number(s.e)) || 1)); this.dones = s.i ?? {}; this.done = this.dones[this.room.me] ?? 0; }
    });
  }
  private fromServer(m: ArrayBuffer): void {
    const u = new Unpacker(m, this.grain);
    let n = 0;
    try {
      if (u.count() !== this.round) return;
      n = u.count();
      const gap = u.count() + 1, rest = u.count() + 1, chain: number[] = [];
      for (let k = Math.min(3, u.count()); k > 0; k--) chain.push(n - u.count());
      if (n <= this.newest) return;
      if (!chain.every((k) => this.pure.has(k))) { this.lost = n; return; }
      const was = this.pure.get(this.newest), [a, b, c] = chain.map((k) => this.pure.get(k));
      const now = chain.length ? u.state(a, b, c) : u.whole();
      const news = u.whole() as [number, Plain][], dones = u.whole() as [number, number][] | null;
      this.pure.set(n, now);
      this.states.set(n, mirror(now, was, this.states.get(this.newest)));
      for (const k of this.pure.keys()) if (k < n - KEPT) this.pure.delete(k);
      for (const [ago, d] of news) this.events.push([n - ago, d]);
      this.dones = dones ? Object.fromEntries(dones.map(([id, ago]) => [id, n - ago])) : {};
      // Until now it was not known that this is a server. What is under way has been said already.
      if (!this.sure) { this.sure = true; this.sent = []; }
      this.at = performance.now();
      this.newest = n;
      this.gap = Math.min(RARE, gap);
      this.rest = Math.min(RARE, rest);
      this.done = this.dones[this.room.me] ?? 0;
      this.lost = 0;
    } catch { this.lost = n; }
  }
}
/** `v` for the game: new objects, but what is the same as in `was` is the same object again as in `out`, which was made from that. */
function mirror(v: Plain, was: Plain, out: Plain): Plain {
  if (typeof v !== 'object' || v === null) return v;
  if (v === was && out !== undefined) return out;
  const [a, b] = [was, out].map((x) => (typeof x === 'object' && x !== null ? x : {}) as Record<string, Plain>);
  if (Array.isArray(v)) return v.map((x, i) => mirror(x, a[i], b[i]));
  const o: Record<string, Plain> = {};
  for (const k in v) o[k] = mirror(v[k], a[k], b[k]);
  return o;
}

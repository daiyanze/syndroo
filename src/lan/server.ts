// A room that no player holds: a program in Node, Bun or anywhere else runs it and the rules, and the players connect to it.
// It needs no page.
import { type MatchRoom, Match, type Rules } from './match';
import { key, type Why } from './meet';
import type { Sign } from './nearby';
import { BIG, clean, FRESH, type Hearer, isPart, newId, type Note, type Part, type Pass, SILENT, type Seat } from './room';
import { Voices } from './voices';
import { type Knock, type Parcel, unwrap, wrap } from './wire';

export interface ServerAbout {
  /** The same as in the `About` of the players. */
  game: string;
  version: string | number;
  /** How many can play. 8 unless said otherwise. */
  seats?: number;
  /** What the players come in with. The server decides what that is; the room only tells them. */
  code?: string;
  /** For so many seconds the seat of somebody who dropped out is kept. The players need `back` in their `About` as well. */
  back?: number;
}
/** The line to one device, such as a WebSocket. Nothing may get lost on it or change its order. */
export interface ServerLine {
  /** `data` is plain, for `JSON.stringify`. */
  send(data: unknown): void;
  /** The same with `data` as JSON already. What goes to everybody is then only written once. */
  text?(json: string): void;
  /** For bytes, where the line can carry them as they are, as a WebSocket can. They take a quarter less than as text. */
  bytes?(data: Uint8Array): void;
  close(): void;
  /** Whether much of what was sent has not gone out yet. What may get lost is then left out, so that the rest is not late. */
  behind?(): boolean;
}
interface ServerEvents {
  /** Somebody came, went, dropped out or was away. */
  seats: (all: readonly Seat[]) => void;
  /** Somebody said something to everybody or to the server. */
  said: (from: number, data: any) => void;
}
/** What a server has with one device. It gets its seat with its first word. */
interface Guest { id: number; line: ServerLine; in: boolean; heard: number; asked: number }

/** One message, for as many as it is for. Each way to write it down is only gone once. */
class Mail {
  readonly raw: Uint8Array | null;
  private made: Parcel | null = null;
  private json = '';
  constructor(private note: object | ArrayBuffer, readonly fast: boolean) { this.raw = note instanceof ArrayBuffer ? new Uint8Array(note) : null; }
  get parcel(): Parcel { return (this.made ??= wrap(this.note, this.fast)); }
  get text(): string { return (this.json ||= JSON.stringify(this.parcel)); }
}

const NOBODY = -1;
/** Milliseconds for the first words of a device. */
const FIRST = 5000;
/** Steps that are made up for at once after the program stood still. */
const CATCH = 5;

/** Runs `step` so many times a second, without a page. Returns what stops it. */
export function steady(hz: number, step: () => void): () => void {
  const each = 1000 / hz;
  let next = performance.now() + each, on = true;
  let timer = setTimeout(turn, each);
  function turn(): void {
    for (let n = 0; on && next <= performance.now(); n++) {
      if (n === CATCH) { next = performance.now() + each; break; }
      next += each;
      step();
    }
    if (on) timer = setTimeout(turn, Math.max(0, next - performance.now()));
  }
  return () => { on = false; clearTimeout(timer); };
}

/**
 * The room on a server. It is the host but has no seat: `me` and `lead` are -1, and everybody in `seats` is a player.
 * The players use the same `Room.join`, `Match`, `Chat` and `Voice` as without a server, with a `Meet` that leads here,
 * such as `meetServer`. The program that runs it takes their lines, by WebSocket or otherwise, and hands them to `enter`.
 */
export class ServerRoom implements MatchRoom {
  readonly me = NOBODY;
  readonly lead = NOBODY;
  readonly host = true;
  readonly linked = true;
  readonly served = true;
  /** The same on every device that is in this room. */
  readonly id = newId();
  private all: Seat[] = [];
  private guests = new Map<number, Guest>();
  /** Those who have not said yet who they are. They already have the number of their seat. */
  private keys: Record<number, string> = {};
  private since = new Map<number, number>();
  private shut = false;
  private over = false;
  private own: number | null = null;
  private notes: ((from: number, note: any) => void) | null = null;
  private fresh: ((id: number) => void) | null = null;
  private early: [number, Note][] = [];
  private beat: (() => void) | null = null;
  private ticked = performance.now();
  private timer = setInterval(() => this.tick(), 1000);
  private listeners: { [K in keyof ServerEvents]: Set<ServerEvents[K]> } = { seats: new Set(), said: new Set() };
  private parts = new Map<Part, Hearer>();
  private named: string;
  /** Many voices go by way of this room, see voices.ts. */
  private voices = new Voices((to, d) => this.sendAll(to, { k: 'call', from: NOBODY, d }, true));

  constructor(private about: ServerAbout) { this.named = about.code ?? ''; }

  get seats(): readonly Seat[] { return this.all; }
  get closed(): boolean { return this.over; }
  get locked(): boolean { return this.shut; }
  /** The number of the round that is on, or null. */
  get round(): number | null { return this.own; }
  /** What people come in with. A new one is told to everybody who is in. */
  get code(): string { return this.named; }
  set code(code: string) { if (code === this.named) return; this.named = code; this.spread(); this.stir(); }

  /** Returns what stops the listening again. */
  on<K extends keyof ServerEvents>(what: K, fn: ServerEvents[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }

  /** A device has connected. Hand on what comes in on its line, and say when the line is gone. */
  enter(line: ServerLine): { heard(data: unknown): void; lost(): void } {
    let g: Guest | null = null, done = false;
    const refuse = (no: Why) => { done = true; clearTimeout(late); line.send({ no }); line.close(); };
    const late = setTimeout(() => { if (!g) { done = true; line.close(); } else if (!g.in) { done = true; this.drop(g); } }, FIRST);
    return {
      heard: (data) => {
        if (done) return;
        if (g) {
          if (this.guests.get(g.id) !== g) return;
          g.heard = performance.now();
          const m = unwrap(data);
          if (m && !(m instanceof ArrayBuffer) && typeof (m as Note).k === 'string') this.hear(g, m as Note, 'f' in (data as object));
          return;
        }
        const m = (data ?? {}) as Partial<Knock> & { game?: unknown; version?: unknown; back?: Pass };
        if (this.over) return refuse('closed');
        if (m.game !== this.about.game) return refuse('game');
        // One that looks for a player at the other end is too old to know servers.
        if (m.version !== this.about.version || !m.line) return refuse('version');
        const id = m.back ? this.again(m.back) : this.shut ? 'closed' : this.place();
        if (typeof id === 'string') return refuse(id);
        g = { id, line, in: false, heard: performance.now(), asked: 0 };
        this.guests.set(id, g);
        line.send({ yes: 1 });
      },
      lost: () => { clearTimeout(late); done = true; if (g) this.drop(g, true); },
    };
  }

  /** To everybody, or only to the seat `to`, or to several. It comes from -1. `fast` may get lost and never waits. At most 64 KB. */
  say(data: unknown, how: { to?: number | readonly number[]; fast?: boolean } = {}): void {
    const { to, fast } = how, some = typeof to === 'object' ? to : null;
    const mail = new Mail({ k: 'say', from: NOBODY, to: some ? undefined : (to as number | undefined), d: data }, !!fast);
    // A few more for what is around it.
    if (mail.text.length > BIG + 16) throw new Error('too much for one message');
    for (const g of [...this.guests.values()]) if (g.in && (some ? some.includes(g.id) : to === undefined || to === g.id)) this.post(g, mail);
  }
  /** Nobody new comes in, or they may again. Those whose seat is kept always may. */
  async lock(on = true): Promise<void> { if (this.shut !== on) { this.shut = on; this.spread(); this.stir(); } }
  /** Also gives a seat free that is kept for somebody. */
  remove(id: number): void {
    const g = this.guests.get(id);
    if (g) { this.send(id, { k: 'bye', how: 'removed' }); this.drop(g); } else if (this.all.some((s) => s.id === id)) { this.vacate(id); this.tellSeats(); }
  }
  /** It is over for everybody. */
  close(): void {
    if (this.over) return;
    this.over = true;
    clearInterval(this.timer);
    this.beat?.();
    this.beat = null;
    for (const g of this.guests.values()) { this.send(g.id, { k: 'bye', how: 'left' }); g.line.close(); }
    this.guests.clear();
    this.since.clear();
    this.voices.close();
    this.all = [];
    for (const part of [...this.parts.values()]) part.over();
    this.emit('seats', this.all);
  }

  /**
   * Begins a round and runs its rules by itself, `hz` steps a second, until `end` of the match or of the room. The
   * players must take the same number of steps. They make a `Match` with the same `round`.
   */
  play<S, I>(rules: Omit<Rules<S, I>, 'read' | 'load' | 'told'>, { round = 0, hz = 60 } = {}): Match<S, I> {
    this.beat?.();
    const match = new Match<S, I>(this, { ...rules, read: () => { throw new Error('a server has no player'); } }, round);
    this.beat = steady(hz, () => match.step());
    return match;
  }

  // ---- seats ----
  private place(): number | Why {
    return Array.from({ length: this.about.seats ?? 8 }, (_, i) => i).find((i) => !this.guests.has(i) && !this.all.some((s) => s.id === i)) ?? 'full';
  }
  private again(pass: Pass): number | Why {
    const id = Number(pass.id), old = this.guests.get(id);
    if (!this.about.back || !Object.hasOwn(this.keys, id) || this.keys[id] !== pass.key) return 'closed';
    // Back before anybody has noticed. Should there still be a page, it was copied, and this one counts.
    if (old) { this.send(id, { k: 'bye', how: 'moved' }); this.drop(old, true); }
    return id;
  }
  /** `lost` is one who did not say goodbye. */
  private drop(g: Guest, lost = false): void {
    if (this.guests.get(g.id) !== g) return;
    this.guests.delete(g.id);
    this.voices.gone(g.id);
    g.line.close();
    if (!g.in) return;
    if (this.about.back && lost) {
      this.all = this.all.map((s) => (s.id === g.id ? { ...s, gone: true, away: true, ping: 0 } : s));
      this.since.set(g.id, performance.now());
    } else this.vacate(g.id);
    this.tellSeats();
  }
  private vacate(id: number): void { this.all = this.all.filter((s) => s.id !== id); delete this.keys[id]; this.since.delete(id); }
  private word(k: string): Note { return { k, t: 0, id: NOBODY, room: this.id, server: true, seats: this.all, shut: this.shut, code: this.named, round: this.own }; }
  private spread(): void { const mail = new Mail(this.word('seats'), false); for (const g of [...this.guests.values()]) if (g.in) this.post(g, mail); }
  private tellSeats(): void { this.spread(); this.stir(); this.emit('seats', this.all); }
  private stir(): void { this.parts.get('near')?.heard(NOBODY, null); }
  /** For `Beacon`. @internal */
  get sign(): Sign { return { game: this.about.game, version: this.about.version, most: this.about.seats ?? 8, term: 0, door: !this.over }; }
  private emit<K extends keyof ServerEvents>(what: K, ...args: Parameters<ServerEvents[K]>): void { for (const fn of [...this.listeners[what]]) (fn as (...a: unknown[]) => void)(...args); }

  // ---- what they say ----
  private hear(g: Guest, m: Note, fast: boolean): void {
    const seat = this.all.find((s) => s.id === g.id);
    if (!g.in) {
      if (m.k !== 'hello') return;
      g.in = true;
      if (seat) { Object.assign(seat, { gone: false, away: false, ping: 0 }); this.since.delete(g.id); this.fresh?.(g.id); }
      else {
        this.all = [...this.all, { id: g.id, name: clean(m.name), away: false, ping: 0, gone: false }].sort((a, b) => a.id - b.id);
        this.keys[g.id] = key();
      }
      this.send(g.id, { ...this.word('hello'), you: g.id, key: this.keys[g.id] });
      this.tellSeats();
    } else if (m.k === 'say' || isPart(m.k)) { if (JSON.stringify(m).length > BIG) return; m.from = g.id; if (m.k !== 'call' || !this.voices.heard(g.id, m.d)) this.pass(m, fast); }
    else if (m.k === 'pong') { if (seat) seat.ping = Math.round(performance.now() - g.asked); }
    else if (m.k === 'away') { if (seat && seat.away !== !!m.on) { seat.away = !!m.on; this.tellSeats(); } }
    else if (m.k === 'bye') this.drop(g, m.page === true);
    else if (!isOurs(m.k)) this.note(g.id, m);
  }
  private pass(m: Note, fast: boolean): void {
    const mail = new Mail(m, fast);
    for (const g of [...this.guests.values()]) if (g.in && g.id !== m.from && (m.to === undefined || m.to === g.id)) this.post(g, mail);
    if (m.from === NOBODY || (m.to !== undefined && m.to !== NOBODY)) return;
    if (m.k === 'say') this.emit('said', Number(m.from), m.d); else if (isPart(m.k)) this.parts.get(m.k)?.heard(Number(m.from), m.d);
  }
  /** For `Match`: straight to one seat. @internal */
  send(to: number, note: Note | ArrayBuffer, fast = false): void {
    const g = this.guests.get(to);
    if (g) this.post(g, new Mail(note, fast));
  }
  /** For `Match`: the same to several. @internal */
  sendAll(to: readonly number[], note: Note | ArrayBuffer, fast = false): void {
    const mail = new Mail(note, fast);
    for (const id of to) { const g = this.guests.get(id); if (g) this.post(g, mail); }
  }
  private post({ line }: Guest, mail: Mail): void {
    if (mail.fast && line.behind?.()) return;
    if (mail.raw && line.bytes) line.bytes(mail.raw); else if (line.text) line.text(mail.text); else line.send(mail.parcel);
  }
  private note(from: number, note: Note): void {
    if (this.notes) this.notes(from, note);
    // A player may begin before the server has got around to it.
    else if (this.early.push([from, note]) > 200) this.early.shift();
  }
  /** `Match` begins to listen, or stops with null. @internal */
  attend(fn: ((from: number, note: any) => void) | null, _swap: (() => void) | null = null, how: { round: number; fresh: (id: number) => void } | null = null): void {
    this.notes = fn;
    this.fresh = how?.fresh ?? null;
    if (!fn) { this.beat?.(); this.beat = null; }
    const own = how?.round ?? null;
    if (own !== this.own) { this.own = own; this.spread(); this.stir(); }
    if (fn) for (const [from, note] of this.early.splice(0)) fn(from, note);
  }

  /** `Teams` or `Beacon` begins to listen, or stops with null. @internal */
  answer(part: Part, by: Hearer | null): void { if (by) this.parts.set(part, by); else this.parts.delete(part); }
  /** For `Teams`: to everybody or to one seat. @internal */
  call(part: Part, data: unknown, to?: number): void { this.pass({ k: part, from: NOBODY, to, d: data }, false); }

  private tick(): void {
    const now = performance.now();
    // The computer slept. What the others said meanwhile is still to come.
    if (now - this.ticked > FRESH) for (const g of this.guests.values()) g.heard = now;
    this.ticked = now;
    const free = [...this.since].filter(([, at]) => now - at > this.about.back! * 1000);
    for (const [id] of free) this.vacate(id);
    if (free.length) this.tellSeats();
    for (const g of [...this.guests.values()]) if (now - g.heard > SILENT) this.drop(g, true); else if (g.in) { g.asked = now; this.send(g.id, { k: 'ping', t: 0, id: NOBODY }); }
  }
}
/** What only devices without a server have to say to each other. */
const isOurs = (k: string): boolean => k === 'mesh' || k === 'beat' || k === 'lead' || k === 'hello';

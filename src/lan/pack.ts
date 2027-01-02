// How a server writes the state of a match: as bits, each thing by how far it is from what was to be expected. Both ends have
// the last few states, so both expect the same: a clock goes on ticking, who walks goes on walking, and what stands still costs
// nothing. It needs a line on which nothing gets lost or changes its order.
import type { Plain } from './patch';

type Bag = Record<string, Plain>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number';

/** By name: how many steps there are to 1. Numbers that are not in it keep three digits. Both ends need the same. */
export type Grain = ReadonlyMap<string, number>;
const FINE = 1000;
export const grainOf = (of: Record<string, number> = {}): Grain => new Map(Object.entries(of).map(([k, step]) => [k, Math.max(1, Math.round(1 / step))]));

/**
 * A copy of what the rules have saved, as the other end will have it: rounded, its keys in the order that `last` had them.
 * Whatever is as in `last` is the very same object.
 */
export function settle(v: unknown, last: Plain, grain: Grain): Plain {
  const go = (v: unknown, a: Plain, by: number): Plain => {
    if (typeof v === 'number') return Number.isFinite(v) ? (Number.isInteger(v) ? v : Math.round(v * by) / by) + 0 : null;
    if (Array.isArray(v)) {
      const was = Array.isArray(a) ? a : null, out: Plain[] = new Array(v.length);
      let same = was?.length === v.length;
      for (let i = 0; i < v.length; i++) { const o = was?.[i], n = go(v[i], beside(was, v[i], i) ?? o, by) ?? null; out[i] = n; if (n !== o) same = false; }
      return same ? a : out;
    }
    if (!isBag(v)) return typeof v === 'string' || typeof v === 'boolean' || v === null ? v : undefined;
    const was = isBag(a) && !Array.isArray(a) ? a : null, out: Bag = {};
    let same = !!was, n = 0;
    if (was) for (const k in was) {
      const x = Object.hasOwn(v, k) ? go(v[k], was[k], grain.get(k) ?? by) : undefined;
      if (x === undefined) { same = false; continue; }
      out[k] = x; n++;
      if (x !== was[k]) same = false;
    }
    for (const k in v) if (!(was && Object.hasOwn(was, k)) && k !== '__proto__' && Object.hasOwn(v, k)) {
      const x = go(v[k], undefined, grain.get(k) ?? by);
      if (x !== undefined) { out[k] = x; same = false; }
    }
    return same ? a : out;
  };
  return go(v, last, FINE);
}
/** What `x` was in another list: things with an `id` are found by it, others by their place. */
function beside(list: Plain, x: unknown, i: number): Plain {
  if (!Array.isArray(list)) return undefined;
  const id = isBag(x) ? x.id : undefined;
  if (id === undefined) return list[i];
  const o = list[i];
  if (isBag(o) && o.id === id) return o;
  return list.find((y) => isBag(y) && y.id === id);
}

// ---- what is to be expected ----
/** What `guess` has to say: what comes next, in steps, and how far off the same guess was the last time. */
let next = 0, off = 0;
/** A number stays, or goes on as it went, whichever was closer to the truth the last time. */
function guess(a: number, b: Plain, c: Plain, by: number): void {
  const p = Math.round(a * by);
  next = p; off = -1;
  if (!isNum(b)) return;
  const q = Math.round(b * by);
  off = Math.abs(p - q);
  if (!isNum(c)) return;
  const line = Math.abs(p - 2 * q + Math.round(c * by));
  if (line < off) { off = line; next = 2 * p - q; }
}
/** Whether it was guessed right the last time. Most of these are right again, so they are asked about together. */
const calm = (a: Plain, b: Plain, c: Plain, by: number): boolean => { if (!isNum(a)) return a === b; guess(a, b, c, by); return off === 0; };
/** How many bits to begin with for what is usually so far off. */
const width = (off: number): number => (off < 0 ? 5 : off < 2 ? 0 : 31 - Math.clz32(Math.min(off, 0x3fffffff)));
/** Zeros in front of a length that no length has: what follows is written out in full. */
const FULL = 31;
/** Further than this from the guess a number is written out. */
const FAR = 2 ** 30;

/** Where a list of things goes on in the list before: at the next one, at another, or nowhere. */
const placeIn = (a: Plain[], x: Plain, from: number): number => {
  const id = isBag(x) ? x.id : undefined;
  if (id === undefined) return -1;
  const o = a[from];
  if (isBag(o) && o.id === id) return from;
  return a.findIndex((y) => isBag(y) && y.id === id);
};
const named = (l: Plain[]): boolean => l.length > 0 && l.every((x) => isBag(x) && !Array.isArray(x) && x.id !== undefined);
const alike = (v: Plain[], a: Plain[]): boolean => v.length === a.length && v.every((x, i) => { const y = a[i]; return (isBag(x) ? x.id : undefined) === (isBag(y) ? y.id : undefined); });
const sameKeys = (v: string[], a: string[]): boolean => { if (v.length !== a.length) return false; for (let i = 0; i < v.length; i++) if (v[i] !== a[i]) return false; return true; };
const TAG = { null: 0, no: 1, yes: 2, number: 3, text: 4, list: 5, shape: 6, known: 7 };

const utf = new TextEncoder(), read = new TextDecoder();
const float = new DataView(new ArrayBuffer(8));

/** Writes. Begin with `start`, and take what there is with `done`. */
export class Packer {
  private buf = new Uint8Array(4096);
  private at = 0;
  private texts = new Map<string, number>();
  private shapes = new Map<string, number>();
  constructor(private grain: Grain = new Map()) {}

  start(kind: number): void { this.at = 0; this.texts.clear(); this.shapes.clear(); this.bits(kind, 8); }
  done(): ArrayBuffer { return this.buf.slice(0, (this.at + 7) >> 3).buffer; }

  private bit(on: boolean): void {
    const i = this.at >> 3, m = 128 >> (this.at & 7);
    if (i >= this.buf.length) { const more = new Uint8Array(this.buf.length * 2); more.set(this.buf); this.buf = more; }
    if (on) this.buf[i] |= m; else this.buf[i] &= ~m;
    this.at++;
  }
  private bits(v: number, n: number): void { for (let i = n - 1; i >= 0; i--) this.bit(((v >>> i) & 1) === 1); }
  /** A whole number from 0, short when it is about as large as `k` bits. */
  count(v: number, k = 2): void {
    const top = Math.floor(v / 2 ** k) + 1, n = 31 - Math.clz32(top);
    for (let i = 0; i < n; i++) this.bit(false);
    this.bits(top, n + 1);
    if (k) this.bits(v % 2 ** k, k);
  }

  /** All of `v`. */
  whole(v: Plain, by = FINE): void {
    if (v === null || v === undefined) this.bits(TAG.null, 3);
    else if (v === false || v === true) this.bits(v ? TAG.yes : TAG.no, 3);
    else if (typeof v === 'number') { this.bits(TAG.number, 3); this.number(v, by); }
    else if (typeof v === 'string') { this.bits(TAG.text, 3); this.text(v); }
    else if (Array.isArray(v)) {
      this.bits(TAG.list, 3);
      this.count(v.length);
      // One thing in a list is often much like the one before.
      for (let i = 0; i < v.length; i++) { const like = i > 0 && near(v[i], v[i - 1]); if (i > 0) this.bit(like); if (like) this.change(v[i], v[i - 1], undefined, undefined, by); else this.whole(v[i], by); }
    } else {
      const keys = Object.keys(v), name = JSON.stringify(keys), known = this.shapes.get(name);
      if (known !== undefined) { this.bits(TAG.known, 3); this.count(known); }
      else { this.shapes.set(name, this.shapes.size); this.bits(TAG.shape, 3); this.count(keys.length, 3); for (const k of keys) this.text(k); }
      for (const k of keys) this.whole(v[k], this.grain.get(k) ?? by);
    }
  }
  private number(v: number, by: number): void {
    const kind = Number.isInteger(v) && Math.abs(v) < FAR ? 0 : Math.abs(v * by) < FAR && Math.round(v * by) / by === v ? 1 : 2;
    this.bit(kind === 0);
    if (kind) this.bit(kind === 1);
    if (kind === 2) { float.setFloat64(0, v); this.bits(float.getUint32(0), 32); this.bits(float.getUint32(4), 32); return; }
    const n = kind ? Math.round(v * by) : v;
    this.bit(n < 0);
    this.count(Math.abs(n), kind ? 9 : 2);
  }
  private text(s: string): void {
    const at = this.texts.get(s);
    this.bit(at !== undefined);
    if (at !== undefined) { this.count(at, 4); return; }
    this.texts.set(s, this.texts.size);
    const all = utf.encode(s);
    this.count(all.length, 3);
    for (const b of all) this.bits(b, 8);
  }

  /** How `v` differs from what was to be expected after `a`, before which there were `b` and `c`. */
  state(v: Plain, a: Plain, b: Plain, c: Plain): void { this.change(v, a, b, c, FINE); }
  /** Returns whether there was anything to say. */
  private change(v: Plain, a: Plain, b: Plain, c: Plain, by: number): boolean {
    if (!isBag(a)) return this.leaf(v, a, b, c, by);
    if (v === a && a === b) { this.bit(false); return false; }
    const from = this.at;
    this.bit(true);
    if (!isBag(v) || Array.isArray(v) !== Array.isArray(a)) { this.bit(false); this.bit(false); this.whole(v, by); return true; }
    let any = false;
    if (Array.isArray(v)) {
      const was = a as unknown as Plain[], ids = named(v) && named(was);
      if (ids ? alike(v, was) : v.length === was.length) { this.bit(true); any = this.list(v, was, b, c, by); }
      else { this.bit(false); this.bit(true); this.lists(v, was, b, c, by, ids); return true; }
    } else {
      const keys = Object.keys(v), old = Object.keys(a);
      if (sameKeys(keys, old)) { this.bit(true); any = this.fields(v, a, b, c, by, keys); }
      else {
        const stay = old.filter((k) => Object.hasOwn(v, k)), more = keys.slice(stay.length);
        this.bit(false);
        // Keys that came back at another place are too much to explain.
        if (!sameKeys(keys, [...stay, ...more]) || more.some((k) => Object.hasOwn(a, k))) { this.bit(false); this.whole(v, by); return true; }
        this.bit(true);
        for (const k of old) this.bit(Object.hasOwn(v, k));
        this.count(more.length, 1);
        for (const k of more) { this.text(k); this.whole(v[k], this.grain.get(k) ?? by); }
        this.fields(v, a, b, c, by, stay);
        return true;
      }
    }
    if (!any) { this.at = from; this.bit(false); }
    return any;
  }
  private fields(v: Bag, a: Bag, b: Plain, c: Plain, by: number, keys: string[]): boolean {
    const p: Bag = isBag(b) ? b : NONE, q: Bag = isBag(c) ? c : NONE, from = this.at;
    let any = false, some = false;
    for (const k of keys) { const x = a[k], g = this.grain.get(k) ?? by; if (isBag(x) || !calm(x, p[k], q[k], g)) continue; if (!some) { some = true; this.bit(true); } if (this.leaf(v[k], x, p[k], q[k], g)) any = true; }
    if (some && !any) { this.at = from; this.bit(false); }
    for (const k of keys) { const x = a[k], g = this.grain.get(k) ?? by; if (!isBag(x) && calm(x, p[k], q[k], g)) continue; if (this.change(v[k], x, p[k], q[k], g)) any = true; }
    return any;
  }
  private list(v: Plain[], a: Plain[], b: Plain, c: Plain, by: number): boolean {
    let any = false;
    for (let i = 0; i < v.length; i++) if (this.change(v[i], a[i], beside(b, a[i], i), beside(c, a[i], i), by)) any = true;
    return any;
  }
  /** A list in which something came, went or moved. */
  private lists(v: Plain[], a: Plain[], b: Plain, c: Plain, by: number, ids: boolean): void {
    this.count(v.length);
    this.bit(ids);
    let at = 0;
    for (let i = 0; i < v.length; i++) {
      const j = ids ? placeIn(a, v[i], at) : i < a.length ? i : -1;
      if (ids) { this.bit(j === at); if (j !== at) this.count(j + 1); }
      if (j < 0) { this.whole(v[i], by); continue; }
      this.change(v[i], a[j], beside(b, a[j], j), beside(c, a[j], j), by);
      at = j + 1;
    }
  }
  private leaf(v: Plain, a: Plain, b: Plain, c: Plain, by: number): boolean {
    if (!isNum(a)) { const not = v !== a; this.bit(not); if (not) this.whole(v, by); return not; }
    guess(a, b, c, by);
    const k = width(off), far = isNum(v) ? Math.round(v * by) - next : NaN;
    // What the other end would make of the guess has to be `v` itself.
    const good = Math.abs(far) < FAR && Math.abs(next) < 2 ** 50 && (next + far) / by === v;
    if (good && far === 0) { this.bit(false); return false; }
    this.bit(true);
    if (!good) { for (let i = 0; i < FULL; i++) this.bit(false); this.whole(v, by); return true; }
    this.count(Math.abs(far) - 1, k);
    this.bit(far < 0);
    return true;
  }
}
const NONE: Bag = {};
const near = (v: Plain, a: Plain): boolean => isBag(v) && isBag(a) && !Array.isArray(v) && !Array.isArray(a) && sameKeys(Object.keys(v), Object.keys(a));

/** Reads what `Packer` has written, in the same order. Throws on what nobody has written. */
export class Unpacker {
  private at = 8;
  private buf: Uint8Array;
  private texts: string[] = [];
  private shapes: string[][] = [];
  constructor(data: ArrayBuffer, private grain: Grain = new Map()) { this.buf = new Uint8Array(data); }

  private bit(): boolean { const i = this.at >> 3; if (i >= this.buf.length) throw new Error('cut off'); return (this.buf[i] & (128 >> (this.at++ & 7))) !== 0; }
  private bits(n: number): number { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + (this.bit() ? 1 : 0); return v; }
  /** -1 for `FULL`. */
  private zeros(): number { let n = 0; while (!this.bit()) if (++n === FULL) return -1; return n; }
  private rest(n: number, k: number): number { return (2 ** n + this.bits(n) - 1) * 2 ** k + this.bits(k); }
  count(k = 2): number { const n = this.zeros(); if (n < 0) throw new Error('too long'); return this.rest(n, k); }
  /** So many things cannot be in what is left: each takes a bit at least. */
  private many(k = 2): number { const n = this.count(k); if (n > this.buf.length * 8 - this.at) throw new Error('too many'); return n; }

  whole(by = FINE): Plain {
    switch (this.bits(3)) {
      case TAG.null: return null;
      case TAG.no: return false;
      case TAG.yes: return true;
      case TAG.number: return this.number(by);
      case TAG.text: return this.text();
      case TAG.list: {
        const n = this.many(), out: Plain[] = [];
        for (let i = 0; i < n; i++) out.push(i > 0 && this.bit() ? this.change(out[i - 1], undefined, undefined, by) : this.whole(by));
        return out;
      }
      case TAG.shape: { const n = this.many(3), keys: string[] = []; for (let i = 0; i < n; i++) keys.push(this.text()); this.shapes.push(keys); return this.bag(keys, by); }
      default: { const keys = this.shapes[this.count()]; if (!keys) throw new Error('no such shape'); return this.bag(keys, by); }
    }
  }
  private bag(keys: string[], by: number): Bag { const o: Bag = {}; for (const k of keys) put(o, k, this.whole(this.grain.get(k) ?? by)); return o; }
  private number(by: number): number {
    const int = this.bit();
    if (!int && !this.bit()) { float.setUint32(0, this.bits(32)); float.setUint32(4, this.bits(32)); return float.getFloat64(0); }
    const less = this.bit(), n = this.count(int ? 2 : 9), v = less && n ? -n : n;
    return int ? v : v / by;
  }
  private text(): string {
    if (this.bit()) { const s = this.texts[this.count(4)]; if (s === undefined) throw new Error('no such text'); return s; }
    const all = new Uint8Array(this.many(3));
    for (let i = 0; i < all.length; i++) all[i] = this.bits(8);
    const s = read.decode(all);
    this.texts.push(s);
    return s;
  }

  state(a: Plain, b: Plain, c: Plain): Plain { return this.change(a, b, c, FINE); }
  /** What did not change is the same object as in `a`. */
  private change(a: Plain, b: Plain, c: Plain, by: number): Plain {
    if (!isBag(a)) return this.leaf(a, b, c, by);
    if (!this.bit()) return a === b ? a : expect(a, b, c, by, this.grain);
    if (this.bit()) return Array.isArray(a) ? this.list(a, b, c, by) : this.fields({}, a, b, c, by, Object.keys(a));
    if (!this.bit()) return this.whole(by);
    if (Array.isArray(a)) return this.lists(a, b, c, by);
    const stay = Object.keys(a).filter(() => this.bit()), n = this.many(1), more: Bag = {};
    for (let i = 0; i < n; i++) { const k = this.text(); put(more, k, this.whole(this.grain.get(k) ?? by)); }
    return Object.assign(this.fields({}, a, b, c, by, stay), more);
  }
  private fields(out: Bag, a: Bag, b: Plain, c: Plain, by: number, keys: string[]): Bag {
    const p: Bag = isBag(b) ? b : NONE, q: Bag = isBag(c) ? c : NONE;
    let asked = false, told = false;
    const quiet: Plain[] = [], is: boolean[] = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i], x = a[k], g = this.grain.get(k) ?? by;
      is[i] = !isBag(x) && calm(x, p[k], q[k], g);
      if (!is[i]) continue;
      if (!asked) { asked = true; told = this.bit(); }
      quiet[i] = told ? this.leaf(x, p[k], q[k], g) : isNum(x) ? said(x, p[k], q[k], g) : x;
    }
    for (let i = 0; i < keys.length; i++) { const k = keys[i]; out[k] = is[i] ? quiet[i] : this.change(a[k], p[k], q[k], this.grain.get(k) ?? by); }
    return out;
  }
  private list(a: Plain[], b: Plain, c: Plain, by: number): Plain[] { return a.map((x, i) => this.change(x, beside(b, x, i), beside(c, x, i), by)); }
  private lists(a: Plain[], b: Plain, c: Plain, by: number): Plain[] {
    const n = this.many(), ids = this.bit(), out: Plain[] = [];
    let at = 0;
    for (let i = 0; i < n; i++) {
      const j = ids ? (this.bit() ? at : this.count() - 1) : i < a.length ? i : -1;
      if (j < 0) { out.push(this.whole(by)); continue; }
      if (j >= a.length) throw new Error('no such thing');
      out.push(this.change(a[j], beside(b, a[j], j), beside(c, a[j], j), by));
      at = j + 1;
    }
    return out;
  }
  private leaf(a: Plain, b: Plain, c: Plain, by: number): Plain {
    if (!isNum(a)) return this.bit() ? this.whole(by) : a;
    guess(a, b, c, by);
    const [p, k] = [next, width(off)];
    if (!this.bit()) return p === Math.round(a * by) ? a : p / by + 0;
    const n = this.zeros();
    if (n < 0) return this.whole(by);
    const far = this.rest(n, k) + 1;
    return (p + (this.bit() ? -far : far)) / by + 0;
  }
}
const said = (a: number, b: Plain, c: Plain, by: number): number => { guess(a, b, c, by); return next === Math.round(a * by) ? a : next / by + 0; };
const put = (o: Bag, k: string, v: Plain): void => { if (k === '__proto__') throw new Error('not a name'); o[k] = v; };
/** All as it was to be expected. */
function expect(a: Plain, b: Plain, c: Plain, by: number, grain: Grain): Plain {
  if (isNum(a)) return said(a, b, c, by);
  if (!isBag(a) || a === b) return a;
  if (Array.isArray(a)) { let same = true; const out = a.map((x, i) => { const y = expect(x, beside(b, x, i), beside(c, x, i), by, grain); if (y !== x) same = false; return y; }); return same ? a : out; }
  const p: Bag = isBag(b) ? b : NONE, q: Bag = isBag(c) ? c : NONE, out: Bag = {};
  let same = true;
  for (const k in a) { out[k] = expect(a[k], p[k], q[k], grain.get(k) ?? by, grain); if (out[k] !== a[k]) same = false; }
  return same ? a : out;
}

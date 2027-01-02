import { LanError } from './meet';
import type { Signal, Way } from './peer';

/** What goes over a line to a server: a note, or bytes, which a line of text cannot carry as they are. `f` is for what may get lost. */
export type Parcel = ({ n: object } | { b: string }) & { f?: 1 };
/** The first word of a guest, and the answer to it. */
export type Knock = { line: 1 };

const PART = 8192;
export function wrap(data: object | ArrayBuffer, fast: boolean): Parcel {
  const f = fast ? { f: 1 as const } : {};
  if (!(data instanceof ArrayBuffer)) return { n: data, ...f };
  const all = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < all.length; i += PART) s += String.fromCharCode(...all.subarray(i, i + PART));
  return { b: btoa(s), ...f };
}
/** Null for anything else. */
export function unwrap(m: any): object | ArrayBuffer | null {
  if (m instanceof ArrayBuffer) return m;
  if (m?.n && typeof m.n === 'object') return m.n;
  if (typeof m?.b !== 'string') return null;
  try { return Uint8Array.from(atob(m.b), (c) => c.charCodeAt(0)).buffer; } catch { return null; }
}

/** The way to a server. Everything goes over the line that found it, so there is nothing else to connect. */
export class Wire implements Way {
  readonly ready: Promise<void>;
  heard: Way['heard'] = () => {};
  lost: () => void = () => {};
  shaky: Way['shaky'] = () => {};
  private yes!: () => void;
  private no!: (e: LanError) => void;
  private timer: ReturnType<typeof setTimeout>;
  private gone = false;

  constructor(private tell: (m: unknown) => void, private hang: () => void, private behind: () => boolean = () => false) {
    this.ready = new Promise((yes, no) => { this.yes = yes; this.no = no; });
    this.ready.catch(() => {});
    this.timer = setTimeout(() => this.stop('unreachable'), 5000);
  }
  async offer(): Promise<void> { this.tell({ line: 1 } satisfies Knock); }
  async take(m: Signal & { yes?: unknown }): Promise<void> {
    if (this.gone) return;
    if (m.yes) { clearTimeout(this.timer); this.yes(); return; }
    const data = unwrap(m);
    if (data) this.heard(data instanceof ArrayBuffer ? data : JSON.stringify(data), m instanceof ArrayBuffer || 'f' in m);
  }
  send(data: string | ArrayBuffer, fast: boolean): void { if (!this.gone && !(fast && this.behind())) this.tell(wrap(typeof data === 'string' ? JSON.parse(data) : data, fast)); }
  /** The line broke. */
  broke(): void { if (this.gone) return; this.stop('unreachable'); this.lost(); }
  close(): void { if (!this.gone) this.stop('unreachable'); }
  private stop(why: 'unreachable'): void {
    this.gone = true;
    clearTimeout(this.timer);
    this.no(new LanError(why));
    this.hang();
  }
}

// Heavy sums as WebAssembly, from the same TypeScript file that also runs as it stands.

/** The functions of such a file as the game calls them: with numbers, where a yes is 1. What answers yes or no may give 1 or `true`. */
export type Quick<T> = { [K in keyof T as T[K] extends (...a: never[]) => unknown ? K : never]: T[K] extends (...a: infer A) => infer R ? (...a: { [I in keyof A]: number }) => R extends void ? void : number : never };

/**
 * A file with heavy sums, ready to use. `wasm` is the text that `npx syndroo wasm` has made from it, `plain` the file itself
 * (`import * as plain from './mind'`). `begin` is called once on whichever is used, to fill in tables. Where a browser has no
 * WebAssembly, or a page does not allow it, the file runs as plain JavaScript: the same answers, only slower.
 */
export class Core<T extends object> {
  /** Does without WebAssembly, for tests that compare the two. */
  plainly = false;
  private made: Quick<T> | null = null;
  private tried = false;
  private other: Quick<T> | null = null;
  constructor(private wasm: string, private plain: T, private begin: (f: Quick<T>) => void = () => {}) {}

  private quick(): Quick<T> | null {
    if (this.tried) return this.made;
    this.tried = true;
    let f: Quick<T>;
    // iPhones in lockdown mode have none, and pages with strict rules forbid it.
    try { f = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(this.wasm), (c) => c.charCodeAt(0)))).exports as unknown as Quick<T>; } catch { return null; }
    this.begin(f);
    return (this.made = f);
  }
  /** Whether it is WebAssembly that is used. */
  get fast(): boolean { return !this.plainly && !!this.quick(); }
  /** Its functions. Keep them in a `const` for the length of a search. The two ways have a memory each. */
  get f(): Quick<T> {
    const f = this.plainly ? null : this.quick();
    if (f) return f;
    if (!this.other) this.begin((this.other = this.plain as unknown as Quick<T>));
    return this.other;
  }
}

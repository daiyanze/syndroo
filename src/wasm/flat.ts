// What a file with heavy sums may use, where it runs as plain JavaScript. `npx syndroo wasm` puts npm/flat.ts in its place.
declare global {
  /** A whole number of 32 bits, as AssemblyScript calls it. Here all of these are numbers. */
  type i32 = number;
  /** A place in the memory. */
  type usize = number;
  type f64 = number;
  type bool = boolean;
}

let size = 1 << 16, used = 8, all = new ArrayBuffer(size);
let I8 = new Int8Array(all), U8 = new Uint8Array(all), I16 = new Int16Array(all), I32 = new Int32Array(all), F64 = new Float64Array(all);

/** Room for lists. Only for constants at the top of a file: `const AT = memory.data(64)`. */
export const memory = {
  /** So many bytes, all zero: where they begin. `align` is the size of one entry, for WebAssembly. */
  data(bytes: number, _align = 8): number {
    const p = used;
    used = (used + bytes + 7) & ~7;
    if (used > size) {
      while (size < used) size *= 2;
      const old = I8;
      all = new ArrayBuffer(size);
      I8 = new Int8Array(all); U8 = new Uint8Array(all); I16 = new Int16Array(all); I32 = new Int32Array(all); F64 = new Float64Array(all);
      I8.set(old);
    }
    return p;
  },
};
/** Reads entry `i` of the list at `p`, whose entries have 8 bits: -128 to 127. */
export const i8r = (p: number, i: number): number => I8[p + i];
/** Writes it. */
export const i8w = (p: number, i: number, v: number): void => { I8[p + i] = v; };
/** The same entries, read as 0 to 255. */
export const u8r = (p: number, i: number): number => U8[p + i];
/** Entries of 16 bits, -32768 to 32767. */
export const i16r = (p: number, i: number): number => I16[(p >> 1) + i];
export const i16w = (p: number, i: number, v: number): void => { I16[(p >> 1) + i] = v; };
/** Entries of 32 bits. */
export const i32r = (p: number, i: number): number => I32[(p >> 2) + i];
export const i32w = (p: number, i: number, v: number): void => { I32[(p >> 2) + i] = v; };
/** Numbers with a fraction, 8 bytes each. */
export const f64r = (p: number, i: number): number => F64[(p >> 3) + i];
export const f64w = (p: number, i: number, v: number): void => { F64[(p >> 3) + i] = v; };
/** A number with a fraction as a whole one, the fraction cut off. A cast like `<i32>x` would do nothing in JavaScript. */
export const whole = (v: number): number => Math.trunc(v);
/** Multiplies as 32 bits do, where the product gets too big for that: for random numbers and hashes. */
export const mul = (a: number, b: number): number => Math.imul(a, b);

// What src/wasm/flat.ts is where a file is compiled to WebAssembly. This is AssemblyScript, so the type check of the repository leaves
// it out. `memory` is a part of the language there.
@inline export function i8r(p: usize, i: i32): i32 { return load<i8>(p + <usize>i); }
@inline export function i8w(p: usize, i: i32, v: i32): void { store<i8>(p + <usize>i, v); }
@inline export function u8r(p: usize, i: i32): i32 { return load<u8>(p + <usize>i); }
@inline export function i16r(p: usize, i: i32): i32 { return load<i16>(p + (<usize>i << 1)); }
@inline export function i16w(p: usize, i: i32, v: i32): void { store<i16>(p + (<usize>i << 1), v); }
@inline export function i32r(p: usize, i: i32): i32 { return load<i32>(p + (<usize>i << 2)); }
@inline export function i32w(p: usize, i: i32, v: i32): void { store<i32>(p + (<usize>i << 2), v); }
@inline export function f64r(p: usize, i: i32): f64 { return load<f64>(p + (<usize>i << 3)); }
@inline export function f64w(p: usize, i: i32, v: f64): void { store<f64>(p + (<usize>i << 3), v); }
@inline export function whole(v: f64): i32 { return <i32>v; }
@inline export function mul(a: i32, b: i32): i32 { return a * b; }

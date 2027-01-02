// Heavy sums: `npx syndroo wasm` compiles a file, says when it is out of date and what is wrong with it, and WebAssembly and plain
// JavaScript then give the same answers, for every kind of number. Needs no browser.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const dir = 'test/out/wasm', wasm = (...args) => { const r = spawnSync('node', ['npm/new/syndroo.js', 'wasm', ...args], { encoding: 'utf8' }); return { ok: r.status === 0, said: r.stdout + r.stderr }; };
rmSync(dir, { recursive: true, force: true });
mkdirSync(`${dir}/more`, { recursive: true });
writeFileSync(`${dir}/more/half.ts`, "import { i32r } from 'syndroo/wasm';\nexport function half(p: usize, i: i32): i32 { return (i32r(p, i) / 2) | 0; }\n");
writeFileSync(`${dir}/sums.ts`, `import { f64r, f64w, i16r, i16w, i32r, i32w, i8r, i8w, memory, mul, u8r, whole } from 'syndroo/wasm';
import { half } from './more/half';
const A = memory.data(8), B = memory.data(16, 2), C = memory.data(4 * 40000, 4), D = memory.data(8 * 4, 8);
let seed: i32 = 1, begun: i32 = 0;
export function begin(n: i32): void { begun = n; i32w(C, 39999, n); }
export function start(): i32 { return begun + i32r(C, 39999); }
export function small(v: i32): i32 { i8w(A, 7, v); return i8r(A, 7) * 1000 + u8r(A, 7) + i8r(A, 6); }
export function middle(v: i32): i32 { i16w(B, 7, v); return i16r(B, 7); }
export function large(v: i32): i32 { i32w(C, 3, v); return half(C, 3); }
export function part(v: f64): i32 { f64w(D, 3, v * 1.1); return whole(f64r(D, 3) / 3.0 * 1000.0); }
export function random(): i32 { seed = mul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 12345 | 0; return seed; }
export function odd(v: i32, not: bool): bool { return (v & 1) == (not ? 0 : 1); }
`);
const SUMS = `${dir}/sums.ts`;
check('what is not compiled yet is told', !wasm(SUMS, '--check').ok);
const made = wasm(SUMS);
check('a file is compiled, with one that it imports', made.ok, made.said);
check('now it is as it should be', wasm(SUMS, '--check').ok);
const was = readFileSync(SUMS, 'utf8');
writeFileSync(SUMS, was.replace('12345', '12346'));
check('a file that has changed since is told', wasm(SUMS, '--check').said.includes('Run: npx syndroo wasm'));
writeFileSync(SUMS, was);
writeFileSync(`${dir}/bad.ts`, 'export function bad(n: i32): i32 { const all = [1, 2].map((x) => x * n); return al; }\n');
const bad = wasm(`${dir}/bad.ts`);
check('a mistake is told with its line', !bad.ok && /bad\.ts/.test(bad.said) && /\(1,\d+\)/.test(bad.said), bad.said);
writeFileSync(`${dir}/far.ts`, "import { Rng } from 'syndroo';\nexport function far(): i32 { return 1; }\n");
check('what cannot be compiled along is told', wasm(`${dir}/far.ts`).said.includes('can only import'));
check('the example in the docs is up to date', wasm('docs/demos/files/queens.ts', '--check').ok);

const out = await build({ stdin: { contents: "export { Core } from './src/wasm'; export * as plain from './test/out/wasm/sums'; export { WASM } from './test/out/wasm/sums.wasm';", resolveDir: '.', loader: 'ts' }, bundle: true, format: 'esm', write: false });
const load = () => import(`data:text/javascript;base64,${Buffer.from(`${out.outputFiles[0].text}\n//${Math.random()}`).toString('base64')}`);
const { Core, plain, WASM } = await load();
let begun = 0;
const core = new Core(WASM, plain, (f) => { begun++; f.begin(21); });
const answers = (f) => [f.start(), ...[0, 1, -1, 127, 128, 200, -129].map(f.small), ...[32767, 32768, -5].map(f.middle), ...[7, -7, 2 ** 31 - 1].map(f.large), ...[0.1, -2.7, 12345.678].map(f.part), ...Array.from({ length: 200 }, f.random), ...[3, 4, -3].flatMap((v) => [+f.odd(v, 0), +f.odd(v, 1)])].join();
check('it is WebAssembly', core.fast);
const quick = answers(core.f);
core.plainly = true;
check('it can do without', !core.fast && core.f === plain);
check('both give the same answers', quick === answers(core.f), `\n${quick}\n${answers(core.f)}`);
check('each is begun once', begun === 2 && core.f.start() === 42);
{
  const real = globalThis.WebAssembly;
  for (const [what, with_] of [['a browser without WebAssembly', undefined], ['a page that forbids it', { Module: class { constructor() { throw new Error('no'); } }, Instance: real.Instance }]]) {
    globalThis.WebAssembly = with_;
    const again = await load(), c = new again.Core(WASM, again.plain, (f) => f.begin(21));
    check(`${what} gets plain JavaScript`, !c.fast && answers(c.f) === quick);
  }
  globalThis.WebAssembly = real;
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

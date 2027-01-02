# Heavy sums

Code that counts millions of times, such as the computer player of a board game or a solver, can be compiled to WebAssembly. The language stays TypeScript, compiled by [AssemblyScript](https://www.assemblyscript.org). The same file also runs as JavaScript just as it is, which happens by itself where there is no WebAssembly, with exactly the same answers. Import it from `syndroo/wasm`.

::demo wasm The same file counts twice, once each way, how many ways there are to place 11 queens

## Is it worth it

Measure first. In Chrome a chess game became about 1.8 times as fast, and in an engine like Safari's about 1.3 to 1.6 times. Where a move takes a few milliseconds players notice nothing, and the code still has to be rewritten. Pictures, input and ordinary rules need none of it.

Put long work into a worker first, so that the page does not stand still. The two go together: use the `Core` inside the worker.

## Write the file that does the sums

It uses nothing but functions, whole numbers and one piece of memory, in which all lists lie:

```ts
// src/sums.ts
import { i32r, i32w, memory } from 'syndroo/wasm';

const BEST = memory.data(4 * 100, 4);          // 100 numbers of 32 bits, all 0 to begin with
let n: i32 = 0;

export function add(v: i32): void { i32w(BEST, n, v); n++; }
export function most(): i32 {
  let m = i32r(BEST, 0);
  for (let i: i32 = 1; i < n; i++) if (i32r(BEST, i) > m) m = i32r(BEST, i);
  return m;
}
```

| Name | What it is |
|---|---|
| `i32`, `f64`, `bool`, `usize` | A whole number of 32 bits, a number with a fraction, yes or no, a place in the memory. They are there once you import `syndroo/wasm` |
| `memory.data(bytes, bytes of one)` | Keeps a piece of memory and gives its place. Only for a `const` at the top of the file |
| `i8r`, `i16r`, `i32r`, `f64r` | Read entry number so and so. `u8r` reads 8 bits as 0 to 255 |
| `i8w`, `i16w`, `i32w`, `f64w` | Write it |
| `whole` | Cuts off the fraction and gives a whole number |
| `mul` | Multiplies whole numbers as WebAssembly does also beyond 32 bits, for random numbers |

## Compile it

```bash
npm install --save-dev assemblyscript
npx syndroo wasm src/sums.ts            # writes src/sums.wasm.ts
npx syndroo wasm src/sums.ts --check    # for your tests: fails if you forgot to compile again
```

`sums.wasm.ts` is a piece of text. It is bundled and committed with the rest of the code, and there is no other file to load.

## Use it in the game

<!-- given: declare const WASM: string; declare const plain: { add(v: number): void; most(): number }; -->
```ts
// import * as plain from './sums';
// import { WASM } from './sums.wasm';
import { Core } from 'syndroo/wasm';

const core = new Core(WASM, plain, (f) => f.add(0));   // the third is called once, before the first use, to fill in tables

const { f } = core;
f.add(3);
console.log(f.most(), core.fast ? 'WebAssembly' : 'JavaScript');
```

- `core.plainly = true` makes it use JavaScript, to compare the two in a test. Each has a memory of its own.
- Yes and no are 1 and 0 in WebAssembly, so pass 1 and 0, and only ask for the answer with `if`.
- A browser in lockdown mode and a page that forbids compiling get JavaScript by themselves. A page with a content security policy of its own needs `'wasm-unsafe-eval'` in `script-src` to get WebAssembly.

## Keep the two alike

- No objects, arrays, strings, closures or `for … of`. What there is: functions, `let`, `const`, `if`, `for` and `while`.
- Do not call a function or a variable `of`. TypeScript allows it, but AssemblyScript keeps the word for itself and says “Identifier expected”.
- Give every variable its type. `let i = 0` will do and is a whole number; only `let x: f64 = 0` has a fraction.
- Divide whole numbers as `(a / b) | 0`, or JavaScript keeps the fraction.
- Do not write `<i32>x`, which does nothing in JavaScript. Use `whole(x)`.
- Add `| 0` where a sum of whole numbers may go beyond 32 bits, and multiply with `mul`.
- `Math.sin`, `Math.log` and the like may differ in the last digit. Work out a table outside and fill it in with `begin`.
- Import only `syndroo/wasm` and files of the same kind from the same folder.
- Limit the work by counting, not by the clock. Every device then gives the same answer, only sooner or later, and playing together stays in step.

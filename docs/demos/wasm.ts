// All ways to put 11 queens on a board, counted by the same file twice: as WebAssembly and as JavaScript.
import { fillWindow } from 'syndroo';
import { Core } from 'syndroo/wasm';
import * as plain from './files/queens';
import { WASM } from './files/queens.wasm';   // made by: npx syndroo wasm files/queens.ts

const SIZE = 11, core = new Core(WASM, plain), zh = document.documentElement.lang.startsWith('zh');
const said = document.querySelector<HTMLElement>('#said')!, canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!;

function draw(row: (x: number) => number): void {
  const k = fillWindow(canvas), w = canvas.width / k, h = canvas.height / k, top = 130, u = Math.max(8, Math.min(w - 24, h - top - 12) / SIZE), left = (w - u * SIZE) / 2;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#1d2433'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) { g.fillStyle = (x + y) % 2 ? '#39435a' : '#55617d'; g.fillRect(left + x * u, top + y * u, u, u); }
  g.fillStyle = '#ffd166';
  for (let x = 0; x < SIZE; x++) { g.beginPath(); g.arc(left + (x + 0.5) * u, top + (row(x) + 0.5) * u, u * 0.32, 0, 7); g.fill(); }
}
function count(plainly: boolean): { ways: number; ms: number; fast: boolean } {
  core.plainly = plainly;
  const { f, fast } = core, from = performance.now(), ways = f.queens(SIZE);
  return { ways, ms: performance.now() - from, fast };
}
function run(): void {
  const a = count(false), b = count(true);
  said.textContent = [a, b].map(({ ways, ms, fast }) => `${fast ? 'WebAssembly' : 'JavaScript'}: ${ways} ${zh ? '种' : 'ways'}, ${ms.toFixed(0)} ms`).join('\n');
  draw(core.f.row);
}
document.querySelector('#go')!.addEventListener('click', run);
addEventListener('resize', () => draw(core.f.row));
run();

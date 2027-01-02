// How many ways are there to put `n` queens on a board so that none can take another?
import { i32r, i32w, i8r, i8w, memory } from 'syndroo/wasm';

const ROW = memory.data(4 * 32, 4), COLUMN = memory.data(32), UP = memory.data(64), DOWN = memory.data(64);
let size: i32 = 8, found: i32 = 0, tried: i32 = 0, kept = false;

function put(x: i32): void {
  if (x == size) { found++; kept = true; return; }
  for (let y: i32 = 0; y < size; y++) {
    tried++;
    if (i8r(COLUMN, y) != 0 || i8r(UP, x + y) != 0 || i8r(DOWN, x - y + size) != 0) continue;
    i8w(COLUMN, y, 1); i8w(UP, x + y, 1); i8w(DOWN, x - y + size, 1);
    if (!kept) i32w(ROW, x, y);
    put(x + 1);
    i8w(COLUMN, y, 0); i8w(UP, x + y, 0); i8w(DOWN, x - y + size, 0);
  }
}
export function queens(n: i32): i32 { size = n; found = tried = 0; kept = false; put(0); return found; }
/** How many squares it has looked at. */
export function looked(): i32 { return tried; }
/** Where the queen of column `x` stands in the first way it found. */
export function row(x: i32): i32 { return i32r(ROW, x); }

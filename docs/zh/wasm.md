# 重的计算

棋类的电脑、求解器这类要算几百万次的代码，可以编译成 WebAssembly。语言还是 TypeScript，由 [AssemblyScript](https://www.assemblyscript.org) 编译；同一个文件也能直接当 JavaScript 跑，不支持 WebAssembly 的地方自动用它，答案完全一样。从 `syndroo/wasm` 单独引入。

::demo wasm 同一个文件用两种写法各数一遍，11 个皇后有多少种摆法

## 值不值得

先量再换。在 Chrome 里，一款国际象棋换了以后快约 1.8 倍，在 Safari 同类的内核里约 1.3 到 1.6 倍。平均一步只要几毫秒的计算，换了玩家感觉不到，代码却要改写。画面、输入和普通的规则也不用换。

长的计算先放进 Worker，页面才不会停住。两件事可以一起用：在 Worker 里用 `Core`。

## 写要算的文件

这个文件只用函数、整数和一块内存，列表都放在内存里：

```ts
// src/sums.ts
import { i32r, i32w, memory } from 'syndroo/wasm';

const BEST = memory.data(4 * 100, 4);          // 100 个 32 位的数，开头都是 0
let n: i32 = 0;

export function add(v: i32): void { i32w(BEST, n, v); n++; }
export function most(): i32 {
  let m = i32r(BEST, 0);
  for (let i: i32 = 1; i < n; i++) if (i32r(BEST, i) > m) m = i32r(BEST, i);
  return m;
}
```

| 名字 | 是什么 |
|---|---|
| `i32`、`f64`、`bool`、`usize` | 32 位整数、带小数的数、真假、内存里的位置。引入 `syndroo/wasm` 后就有 |
| `memory.data(字节数, 每个几字节)` | 留一块内存，返回它的位置。只能用在文件最外层的 `const` |
| `i8r`、`i16r`、`i32r`、`f64r` | 读第几个。`u8r` 把 8 位的数读成 0 到 255 |
| `i8w`、`i16w`、`i32w`、`f64w` | 写第几个 |
| `whole` | 去掉小数，变成整数 |
| `mul` | 两个整数相乘，超过 32 位时也和 WebAssembly 一样，写随机数时用 |

## 编译

```bash
npm install --save-dev assemblyscript
npx syndroo wasm src/sums.ts            # 写出 src/sums.wasm.ts
npx syndroo wasm src/sums.ts --check    # 放进测试：忘了重新编译就失败
```

`sums.wasm.ts` 是一段文本，和别的代码一起打包、一起提交，不用另外下载文件。

## 在游戏里用

<!-- given: declare const WASM: string; declare const plain: { add(v: number): void; most(): number }; -->
```ts
// import * as plain from './sums';
// import { WASM } from './sums.wasm';
import { Core } from 'syndroo/wasm';

const core = new Core(WASM, plain, (f) => f.add(0));   // 第三个参数只在第一次用时调用，用来填表

const { f } = core;
f.add(3);
console.log(f.most(), core.fast ? 'WebAssembly' : 'JavaScript');
```

- `core.plainly = true` 强制用 JavaScript，在测试里比较两种写法。两种各有自己的内存。
- 是非值在 WebAssembly 里是 1 和 0，所以传 1 和 0，结果只用 `if` 判断。
- 浏览器的锁定模式和不允许编译的网页会自动用 JavaScript。自己写了内容安全策略的网页，要在 `script-src` 里加 `'wasm-unsafe-eval'` 才能用上 WebAssembly。

## 两种写法要一样

- 不要用对象、数组、字符串、闭包和 `for … of`。能写的是函数、`let`、`const`、`if`、`for` 和 `while`。
- 函数和变量不要叫 `of`。TypeScript 里可以，AssemblyScript 里它是保留字，会报 “Identifier expected”。
- 每个变量写明类型。`let i = 0` 也可以，它是整数；`let x: f64 = 0` 才有小数。
- 整数相除要写 `(a / b) | 0`，不然 JavaScript 里会有小数。
- 不要写 `<i32>x`，在 JavaScript 里它什么也不做，用 `whole(x)`。
- 整数加减后可能超过 32 位的，加上 `| 0`；相乘用 `mul`。
- `Math.sin`、`Math.log` 这些在两边末位可能不同。在外面算好表，再用 `begin` 填进去。
- 只能引入 `syndroo/wasm` 和同一个文件夹里同样写法的文件。
- 限制工作量要数次数，不要看时钟。这样每台设备的答案都一样，只有快慢不同，联机才不会走散。

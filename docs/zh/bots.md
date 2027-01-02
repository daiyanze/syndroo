# 电脑玩家

引擎管电脑玩家的眼睛、耳朵、记性和手，也管怎么绕路和避让。看见你之后是冲上来还是躲起来，由你的游戏决定。

::demo bots 绿点是你，用 WASD、方向键或按住某处走。黄色是守卫看得见的地方，打叉处是他以为你在的地方。躲到墙后试试

电脑玩家最好和人走同一条路：它也只交出一份“按了什么”，规则不知道谁是电脑。这样它不会作弊，朋友离开时也能马上接手。

## 一个守卫

<!-- given: interface Body { id: number; x: number; y: number; r: number } declare const me: Body, foes: Body[], tick: number; declare function wall(a: Body, b: Body): boolean; declare function shoot(yaw: number): void; declare function walkTo(x: number, y: number): void; declare function patrol(): void; -->
```ts
import { Rng, fade, hunch, lookOut, newMind, notice, reacts, remember, steady, turnTo, wits } from 'syndroo';

const rng = new Rng(1), DT = 1 / 60;
const skill = { ...wits(0.5), far: 300 };    // 0 简单，0.5 普通，1 困难；看多远由你定
const mind = newMind();                      // 它记着的事，全是普通数据，能存档
const eyes = { clear: (a: Body, b: Body) => !wall(a, b) };

// 每步一次
fade(mind, DT);                              // 记忆慢慢变淡
if ((tick + me.id) % 6 === 0) {              // 看最费时间，一秒看十次就够
  const foe = lookOut(mind, skill, me, foes, eyes);
  notice(mind, skill, rng, foe ? foe.id : -1);
}
const foe = foes.find((f) => f.id === mind.foe);
if (foe) {
  steady(mind, skill, rng, DT);              // 看得越久，瞄得越准
  remember(mind, foe.x, foe.y, 3);           // 3 秒内还记得他在这里
  const to = Math.atan2(foe.y - me.y, foe.x - me.x) + mind.ex;
  mind.yaw = turnTo(mind.yaw, to, skill.turn * DT, 0.2);
  if (reacts(mind, skill)) shoot(mind.yaw);  // 反应过来了才开枪
} else {
  const guess = hunch(mind);                 // 以为他在哪，忘了就是 null
  if (guess) walkTo(...guess); else patrol();
}
```

难度只改 `skill` 里的几个数，不用另写一套打法：

| 数 | 意思 |
|---|---|
| `react` | 看见之后几秒才动手 |
| `err` | 刚看见时瞄偏多少，弧度 |
| `turn` | 每秒最多转多少，弧度 |
| `view` | 左右各能看多宽，弧度 |
| `far` | 能看多远，用你游戏里的单位 |

- `lookOut` 先看距离和朝向，最后才问 `clear`，因为找墙最费时间。眼前这个和另一个差不多近时，它不会来回换人。
- `notice` 的最后两个数：已经反应了多少（0 到 1，守在门口等着的可以给 0.5），以及第一下瞄得有多偏。
- `hear(mind, rng, x, y, 2, 2.5)` 是听见声音：只知道大概在哪，左右各差 2，记 2.5 秒。多远听得见由你先判断。
- `thinks(mind, 30, rng)` 大约每 30 步回答一次 `true`，适合“隔一会儿重新打算”。`newMind(0, 编号)` 让很多人不在同一步里想。
- 角度从哪个方向算起都行，只要一直用同一种。不是 `x`、`y` 的世界，在 `eyes` 里自己写 `far` 和 `toward`。
- 随机数都从你给的 `Rng` 来，所以同样的种子下，电脑每次做的都一样。

联机时只有房主替电脑想。把 `mind` 和 `rng.state` 放进 `save`，换房主后新房主就能接着想。

## 走路

怎么绕墙、绕开泥地、跳上箱子，见[格子地图](grid.md)的寻路。下面几样和地图无关。

<!-- given: interface Body { x: number; y: number; r: number } declare const me: Body, mates: Body[], foe: Body & { vx: number; vy: number }, want: { x: number; y: number }, tick: number; declare const mind: import('syndroo').Mind; declare function aim(x: number, y: number): void; declare function stepAside(): void; -->
```ts
import { among, intercept, stuck } from 'syndroo';

const go = among(me, want.x, want.y, mates, 10);   // 想往那边走，但别撞上队友，边上留 10
me.x += go.x * 2;
me.y += go.y * 2;

const hit = intercept(me.x, me.y, 400, foe, foe.vx, foe.vy);   // 子弹每秒飞 400，往哪打才打得中
if (hit) aim(hit.x, hit.y);

if (tick % 30 === 0 && stuck(mind, me.x, me.y, 4) > 1) stepAside();   // 一秒多没怎么动，让一步
```

- `among` 里想走的方向长度最多是 1，得到的也是。迎面走来的两个人会往同一侧让。它不管墙，走完再用 `moveRound` 或 `grid.push`。
- `intercept` 也能用来抄近路追人：给追的人的速度。追不上时是 `null`。

## 看它在想什么

电脑走得奇怪时，先把它看见的和想去的画出来。

<!-- given: import type { Mind, Way, Wits } from 'syndroo'; import { Grid } from 'syndroo'; declare const g: CanvasRenderingContext2D, mind: Mind, skill: Wits, me: { x: number; y: number }, grid: Grid, way: Way; -->
```ts
import { showMind, showWay } from 'syndroo';

showWay(g, grid, way);                                      // 每格离目标多远：近的黄，远的蓝
showMind(g, mind, me, { w: skill, walls: grid, text: '追' });   // 视野、瞄准、记得的位置
```

画布要先设成世界的单位，和画别的东西一样。3D 游戏可以画在角落的小画布上，把 `z` 当成 `y`；角度 0 朝上时加 `turn: -Math.PI / 2`。这是给做游戏的人看的，比较费时间，发布时别开着，玩家也会用它偷看。

## 下棋这样的长考

一步要想几秒时，放到另一个线程里想，画面就不会停。

<!-- given: interface Board { cells: number[]; turn: number } declare const board: Board; declare function play(move: number): void; declare function best(b: Board, work: number): number; declare const source: string; -->
```ts
import { Thinker } from 'syndroo';

const thinker = new Thinker<Board, number>(source, (b) => best(b, 0.1));   // 没有线程可用时，在网页上少想一点
thinker.ask(board, (move) => play(move));
thinker.busy;      // 还在想
thinker.stop();    // 不用想了，例如玩家悔棋
thinker.apart;     // 在另一个线程里想；false 是只能在网页上想
```

`source` 是线程里运行的整段脚本，用你的打包工具单独打成一个文件，再当作文字读进来。里面只要一行：

<!-- given: interface Board { cells: number[]; turn: number } declare function best(b: Board, work: number): number; -->
```ts
import { thinksFor } from 'syndroo';

thinksFor((b: Board) => best(b, 1));
```

- 按“看了多少步”来限制，不要看时钟，同样的局面才会有同样的答案。
- 再问一次，前一个问题就作废，不会有回答。
- 有的网页不许开线程，这时会自动改用第二个参数，在网页上算，算的时候画面会停一下。
- 怎么算出好棋要你自己写，引擎不带棋类的搜索。

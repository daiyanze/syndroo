# 格子地图

`Grid` 是一格一格的地面，每格有高度。它回答三类问题：能不能站、看不看得见、怎么走过去。

::demo grid 在画面上按下或拖动来造墙、拆墙，黄点会自己绕路

坐标里 x 向右，z 向镜头，y 向上，一格就是一个单位。俯视的 2D 游戏把 z 当成平时的 y 即可。

## 造地图

```ts
import { Grid } from 'syndroo';

const grid = new Grid(40, 24);
grid.fill(10, 5, 1, 8, 2);        // 从 (10, 5) 起，宽 1 深 8，高 2
grid.set(20, 12, 0.5);            // 一个矮箱子
grid.set(21, 12, Infinity);       // 谁都上不去
grid.over(20.7, 12.3);            // 这个位置有多高：0.5
```

格子随时能改，例如墙被炸开。边界以外算 `Infinity`。

## 站和撞

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); -->
```ts
const me = { x: 3.5, z: 4.2 }, feet = 0;
grid.push(me, 0.3, feet);                    // 把半径 0.3 的身体推出比脚高的格子
const ground = grid.floor(me.x, me.z, 0.3, feet);   // 脚下最高能站的地面
```

比脚高 0.05 以上就算墙。所以跳上箱子之后，`feet` 高了，箱子就不再挡路。

## 看和打

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); -->
```ts
const far = grid.cast(2, 1.5, 3, 1, 0, 0, 30);          // 从 (2, 1.5, 3) 向右，最多 30，撞上之前飞多远
const seen = grid.clear(2, 1.5, 3, 8, 1.5, 6);          // 两点之间有没有东西挡着
```

方向的长度必须是 1。高度也算在内，所以能越过矮墙看见人，也能打到地上。

## 寻路

一个目标算一次，之后多少人都能用同一份结果。这也是上面的例子里 26 个人几乎不花时间的原因。

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); declare const crowd: { x: number; z: number }[]; -->
```ts
const way = grid.way(7, 6);           // 去 (7, 6) 的路
grid.work(400);                       // 每步最多算 400 格
for (const p of crowd) {
  const to = grid.next(way, p.x, p.z);   // 先朝哪走，不知道或走不到时是 null
}
```

- `work` 才真的去算，每步算固定的格数，这样每台机器上的结果一样。`work()` 不写数字就一次算完，适合开局时。
- 墙变了以后路会自己重算。算完之前沿用旧的，所以没人会停在原地。
- `way.done` 说有没有算完过第一次。`way.far[z * grid.w + x]` 是离目标多远，单位是五分之一格，等于 `NO_WAY` 就是走不到。
- 走八个方向，不会从两个墙角之间挤过去。
- 高度大于 0 的格子一律不走，除非你说他们会跳，见下面。
- 默认记住 96 个目标，再多就忘掉最久没用的，构造函数的第三个参数能改。

## 难走的地、跳和梯子

```ts
import { Grid } from 'syndroo';

const grid = new Grid(40, 24, { jump: 1, effort: 2 });   // 跳得上高 1 的箱子，跳一次抵多走 2 格
grid.cost(8, 4, 3, 5, 2);                 // 从 (8, 4) 起宽 5 深 2 是泥地，走一格抵三格
const gone = grid.link(12, 9, 15, 9, 4);  // 从 (12, 9) 能到 (15, 9)，例如跳过水沟，抵走 4 格
gone();                                   // 桥断了
```

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); declare const me: { x: number; z: number }; declare function walk(x: number, z: number): void; declare function jump(x: number, z: number): void; -->
```ts
const way = grid.way(7, 6);
grid.work(400);
const leg = grid.leg(way, me.x, me.z);    // 像 next，还说怎么过去
if (leg?.how === 'walk') walk(leg.x, leg.z);
else if (leg) jump(leg.x, leg.z);         // 'jump' 是往上跳，'link' 是你连的那一段
```

- 寻路只管选路。泥地里走得慢、怎么跳、怎么爬梯子，都由你的游戏做。
- 走到起跳的那一格上，`leg` 才会说要跳，在那之前它说的是怎么走到那一格。从高处下来算 `'walk'`。
- `cost` 是 1 到 20 的整数，1 就是恢复平常。危险的地方也可以用它，例如对方守着的路口。
- `link` 只通一个方向，要来回就连两次。
- 有了难走的地，就不要先用 `straight` 判断能不能直走：它只看墙，会从泥地中间穿过去。
- `new Grid(w, h, { aslant: false })` 只走上下左右。
- `grid.flee(way, x, z)` 反过来用：`way` 是去追你的人那里的路，它说往哪跑，不会跑进看得见的死路。

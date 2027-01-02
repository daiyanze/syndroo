# 3D 世界

3D 部分单独引入，2D 游戏不会带上它：

```ts
import { Blocks, Shapes, Stage } from 'syndroo/solid';
```

::demo solid 点左下角的按钮，在高处斜看和第一人称之间切换

底下用的是 three.js 0.188，接口里不出现它的任何东西，所以你不用学它，它以后也能换掉。代价是你拿不到 three.js 的对象，着色器和模型文件也用不了。它适合方块、像素图和立牌组成的世界。

x 向右，z 向镜头，y 向上，和 [Grid](grid.md) 一样，所以格子地图能直接画成 3D。

## Stage

场景、光、雾和镜头。每个游戏一个。

```ts
import { Stage } from 'syndroo/solid';

const canvas = document.querySelector('canvas')!;
let stage: Stage;
try {
  stage = new Stage(canvas);
} catch (e) {
  document.body.textContent = '这个浏览器不支持 3D。';   // 没有 WebGL 时会到这里
  throw e;
}
stage.resize(innerWidth, innerHeight);
stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 20 });
stage.air('#8fa3d9', ['#8fa3d9', 20, 60]);   // 天空，还有从 20 到 60 的雾

// 每一帧，两种镜头选一种，雾只适合第二种
stage.lookDown({ x: 0, z: 0, tall: 10 });                          // 高处斜看，没有透视
stage.look({ x: 0, y: 1.6, z: 5, yaw: 0, pitch: 0, fov: 70 });     // 某个人的眼睛
stage.render();
```

- `yaw` 为 0 时看向 -z，也就是地图的上方，变大是向右转。`pitch` 变大是抬头。
- 高处的镜头离它看的地方有 60 个单位，雾会把一切遮住。用 `lookDown` 时不要传雾，或让雾从 60 以外开始。
- `under(px, py)` 从屏幕上的点找回地面上的点，只能配合 `lookDown`。`spot(x, y, z)` 反过来，给名字和血条定位。指向画面外目标的箭头用 `toward(x, y, z)`，见 [atEdge](hud.md#atedge)。
- 每帧调用 `ease(毫秒)`，画得慢时它会自动降低清晰度，顺畅了再升回来，不会超过你给 `sharp` 设的值。降了也没变快就恢复原样，规则见[画不动时降低清晰度](rules.md#画不动时降低清晰度)。
- `cost` 说上一帧画了几次、多少个三角形。
- 名字、准星、分数画在上面另一张 2D 画布上。

## 选 WebGL 还是 WebGPU

两种都能用，由你来选。`new Stage(canvas)` 用 WebGL，`await openWebGPU(canvas)` 用 WebGPU，拿到的都是 `Stage`，后面的写法完全一样：

```ts
import { Stage } from 'syndroo/solid';
import { openWebGPU } from 'syndroo/solid/webgpu';

const canvas = document.querySelector('canvas')!;
// 用 WebGPU，浏览器没有时改用 WebGL
const stage = await openWebGPU(canvas).catch(() => new Stage(canvas));
console.log(stage.api);   // 'webgpu' 或 'webgl'
```

::demo gpu 点左下角的按钮，用另一种重新画同一个画面

| | WebGL | WebGPU |
|---|---|---|
| 怎么建 | `new Stage(canvas)`，马上能用 | `await openWebGPU(canvas)`，要等一下 |
| 浏览器 | 几乎都有 | 较新的浏览器才有，网页还必须是 https 或 localhost |
| 游戏文件 | 较小 | 多一份 three.js 的 WebGPU 部分，压缩后约 180 KB |
| 没有时 | 抛出错误，只能告诉玩家 | 抛出错误，可以在同一张画布上改用 WebGL |

- 拿不准就用 WebGL。WebGPU 不一定更快：画面慢在阴影和像素太多时，换过去要画的东西还是那么多。先在你要支持的设备上比一比。
- 两种画出来的样子一样，只有物体边缘和阴影边缘的个别像素略有差别。
- 一张画布用过其中一种就不能换成另一种。要让玩家在设置里切换，就重新加载网页，或换一张新画布。
- WebGPU 的代码只在引入 `syndroo/solid/webgpu` 时才会打包进游戏。

## 低延迟

```ts
import { Stage } from 'syndroo/solid';

const canvas = document.querySelector('canvas')!;
const stage = new Stage(canvas, [30, 21], 4096, { lowDelay: true });   // 中间两个是默认的镜头方向和阴影精细度
```

画面不等网页拼好就上屏。哪些浏览器有、会有什么问题，和 [2D 的低延迟画布](draw.md#低延迟画布)一样。只有 WebGL 能用，`openWebGPU` 没有这一项，因为 WebGPU 没有对应的功能。

## 往里放东西

| 部分 | 放什么 | 怎么用 |
|---|---|---|
| `Shapes` | 不动的方块和面，例如整张地图；或一个整体会动的东西 | 加完后 `weld` 焊成一块 |
| `Blocks` | 一群会动的纯色方块或球：碎屑、弹道、烟；`frame` 之后放的方块属于同一件东西，能一起转向和倾斜，比如一辆车 | 每帧重放 |
| `Copies` | 一群样子相同的东西：树、轮子、船 | 加好方块和面，`weld` 一次，之后每帧重放 |
| `Balls` | 会滚的光滑球，每个包一张自己的图：号码、条纹、球皮 | 开头给图，每帧 `at` 放位置、`roll` 转动 |
| `Cards` | 一群平面图：站着的人、躺在地上的圈、永远朝镜头的标志 | 每帧重放 |
| `Reliefs` | 像素图加厚成立体，例如武器 | 每帧重放，`hold` 是第一人称手里的 |
| `Sheet` | 铺在地上的一张大图，`drape` 让它随山坡起伏 | 画完画布后 `changed` |
| `Sea` | 一直铺到天边的水，还有带云的天空。只能用 WebGL | 每帧调用 `flow` |
| `Atlas` | 把小图拼在一张大图上，给 `Shapes` 和 `Cards` 用 | 开头加好 |

“每帧重放”的意思是先 `begin`，每个东西 `put` 一次，最后 `end`：

<!-- given: import { Atlas, Cards } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, people: { x: number; z: number; hurt: boolean }[], picture: HTMLCanvasElement; -->
```ts
const atlas = new Atlas(1024, 1024, true, 8);        // true 是像素画，8 是图之间的空隙
const spot = atlas.add(picture);
const crowd = new Cards(stage, atlas, 64, 'stand');  // 最多 64 个站着的

// 每一帧
crowd.begin();
for (const p of people) crowd.put({ x: p.x, y: 0, z: p.z, w: 1, h: 1.6, spot, flash: p.hurt ? 1 : 0 });
crowd.end();
```

会滚的球这样用。图的宽是高的两倍，绕球一圈；`roll` 收三个轴上的转速，和 x、y、z 同一套方向：

<!-- given: import { Balls } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, skin: HTMLCanvasElement, dt: number; let x = 0; -->
```ts
const balls = new Balls(stage, 0.5, [skin]);   // 半径 0.5，一张图一个球

// 每一帧：以每秒 2 的速度向右滚
x += 2 * dt;
balls.at(0, x, 0.5, 0);
balls.roll(0, 0, 0, -2 / 0.5, dt);
```

一个整体会动的 `Shapes`，例如球杆、炮管，用 `at` 移动，用 `aim` 指方向：造的时候让它朝 -z。

## 拼一个模型

模型不用另外的文件，它就是一个函数：给它一个 `Shapes` 或 `Copies`，它往里加零件。树、路灯、箱子和小汽车的源码都在下面，可以照抄再改颜色和大小。

::demo models 用零件拼的一条街，点左下角的按钮换一条

| 零件 | 拼什么 | 怎么写 |
|---|---|---|
| `block` | 方块，按中心点摆 | `block(x, y, z, 宽, 高, 长, 颜色)` |
| `tube` | 圆柱、圆锥、圆盘，朝哪个方向都行 | `tube(起点, 终点, 半径, 颜色, { tip: 另一头的半径 })`，`tip: 0` 是圆锥 |
| `slope` | 斜面，三个或四个角 | `slope([角, 角, 角, 角], 颜色)`，朝向自己算 |
| `box` | 方块，按左下后方的角摆 | 六个面分开给，适合格子地图 |
| `group` | 把一组零件一起摆放、转向、放大缩小 | `group({ x, z, yaw, size }, () => { … })` |

一盏路灯只要三个零件。发光的部分要单独焊一块，所以用两个 `Shapes`：

<!-- given: import type { Stage } from 'syndroo/solid'; declare const stage: Stage; -->
```ts
import { type Faces, Shapes } from 'syndroo/solid';

function lamp(m: Faces, light: Faces) {
  m.tube([0, 0, 0], [0, 0.1, 0], 0.28, '#25305c');     // 圆盘底座
  m.tube([0, 0.1, 0], [0, 2.1, 0], 0.05, '#25305c');   // 细圆柱
  light.block(0, 2.25, 0, 0.34, 0.3, 0.34, '#ffe9a8'); // 发光的方块
}

const town = new Shapes(stage, null), glow = new Shapes(stage, null, false, { lit: false });
for (const x of [-4, 0, 4]) {
  const at = { x, z: 2, size: 1.2 };
  town.group(at, () => glow.group(at, () => lamp(town, glow)));
}
town.weld();
glow.weld();
```

- 约定模型站在原点上，正面朝 -z，这样 `yaw` 和别处的意思一样：0 朝地图上方，变大是向右转。
- `slope` 的角从左下角开始，从正面看逆时针排。分不清顺序时，在最后加一个大概的朝向，例如 `[0, 1, 0]` 是朝上，角的顺序正反都行。
- `group` 可以套在另一个 `group` 里：先拼好轮子，再拼车，再摆一排车。`size` 也可以分别给宽、高、长三个数，负数是镜像，适合左右对称的翅膀。
- `block` 和 `tube` 默认每一面都封好。看不见的面写成 `null` 就不画，例如 `block(…, { bottom: null })`、`tube(…, { start: null })`。
- 颜色的位置也能放图集里的图，`tube` 会把图绕一圈。
- 会一直动的东西不要每帧重焊：一样的东西有很多个用 `Copies`，只有一个就单独建一个 `Shapes`，用 `at` 和 `aim` 移动。

## 很大的世界

第一人称的镜头默认只能看到 200 个单位远。做海面或大片陆地时，要告诉它看多远，并让影子跟着走：

<!-- given: import { Copies, Sea } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, boat: { x: number; z: number; yaw: number }, trees: { x: number; y: number; z: number }[], dt: number; -->
```ts
stage.reach(1, 3000);                      // 从 1 到 3000 个单位
const sea = new Sea(stage, { deep: '#0a4a8c', shallow: '#2f9fd0', mirror: '#9cc8f0', high: '#2f7fe0', low: '#cfe8fb', sun: [-0.5, 0.6, 0.4], haze: [400, 2400] });

const tree = new Copies(stage, null, 500); // 最多 500 棵，不用图集就是纯色
const wood = '#7a5230', leaf = '#2f8f4e';
tree.box(-0.2, 0, -0.2, 0.4, 2, 0.4, wood, wood, wood, wood, null);
tree.box(-1, 2, -1, 2, 2.4, 2, leaf, leaf, leaf, leaf, leaf);
tree.weld();

// 每一帧
stage.look({ x: boat.x, y: 3, z: boat.z, yaw: boat.yaw, pitch: 0, fov: 60 });
stage.follow(boat.x, boat.z);              // 有影子的那一片跟着走
sea.flow(dt);                              // 要在摆好镜头之后
tree.begin();
for (const t of trees) tree.put(t.x, t.y, t.z);
tree.end();
stage.render();
```

镜头很高、移动又快时，水面的细波和反光会一闪一闪。这时调用 `sea.calm(1)`，只留下缓慢的大波纹；`sea.calm(0)` 恢复原样，也可以取中间的值。

水面的高度是 0，波浪只是画出来的，浮在上面的东西要自己摇。

## 画得快

- 同一种东西不管多少个都只画一次，所以给所有人建一个 `Cards`，别给每个人建一个。
- `Cards` 的 `put` 会把内容抄走，所以可以反复改同一个对象再放进去，不必每张都新建一个。几百张以上时这样能少一些浏览器清理内存造成的小停顿。
- 只有 `Shapes` 和 `Copies` 投影子。`Shapes` 的影子只在它变了以后重算；`Copies` 默认不投，打开后每帧都要重算。会动的东西单独建一个，写 `shade: false`，否则每帧都要重算影子。
- 样子完全相同的 `Shapes`（例如一堆箱子）有四个以上时，引擎会自动合起来一次画完。几百个都在动的东西，用 `Copies` 仍然更省。用过 `glow` 的那个从此单独画。
- 图尽量放进同一个 `Atlas`。
- 东西都放好以后、玩家还在等的时候，调用一次 `stage.warm()`。它把所有东西先画一遍，现在藏着的也画，免得它们在游戏中第一次出现时卡一下。
- 换关或退出时，对不用的部分调用 `dispose`。

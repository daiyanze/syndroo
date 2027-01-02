# 画面

2D 的画面用普通的 Canvas 2D 来画，引擎只给几样常用的东西：镜头、特效、像素角色和描边字。

::demo camera A D 走，空格跳；手机上点左边或右边往那边跳

## 铺满窗口

<!-- given: declare const canvas: HTMLCanvasElement; -->
```ts
import { fillWindow } from 'syndroo';

const k = fillWindow(canvas);   // 每个 CSS 像素对应几个画布像素，最多 2
canvas.getContext('2d')!.setTransform(k, 0, 0, k, 0, 0);
```

它会清空画布，所以在开头和 `resize` 时调用，不想清空时别调用。

## 低延迟画布

平时，画好的一帧要等浏览器把整张网页拼好才上屏。`lowDelay` 让画布不等网页，直接上屏，手指和画面之间的延迟可能短一点。适合画面紧跟着手的游戏，例如体感、手写和节奏游戏。

::demo delay 左右拖动，看上下两条黄色谁跟手更紧。很多设备上看不出差别

```ts
import { flat } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = flat(canvas, { lowDelay: true });   // 代替 canvas.getContext('2d')
```

3D 写在 `Stage` 的第四个参数里，见[这里](solid.md#低延迟)。

- 默认不开。引擎还没有在真设备上量过能快多少，先在你要支持的设备上比一比，看得出来再开。
- 有这个功能的是安卓、Windows 和 ChromeOS 上的 Chrome 和 Edge。Mac 上的 Chrome、Safari、iPhone 和 Firefox 照常显示，不会更快，也不会出错。
- 画面可能撕裂，也就是上半张新、下半张旧。
- 每一帧都要一口气铺满整张画布，不要先清空、过一会儿再画，不然会闪。
- 这样的画布默认不透明，没画到的地方是黑色（Safari 里可能仍然透明，所以别靠这个黑色当背景），菜单和按钮才能照常盖在上面。`seeThrough: true` 让它透明，但那时上面不能盖任何网页元素。
- 要在第一次画之前调用。画布建好以后改不了，要让玩家切换，就重新加载网页或换一张画布。

## Camera

<!-- given: import { Camera } from 'syndroo'; declare const me: { x: number; y: number }, dt: number; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
const cam = new Camera(1600, 900);        // 世界有多大
cam.scale = canvas.height / 450;          // 画面从上到下看到 450 个单位

// 每一帧
cam.glide(me.x, me.y, dt);                // 平滑地跟过去，帧率不同也一样快
cam.frame(canvas.width / cam.scale, 450); // 不越过世界的边
cam.settle(dt);                           // 震动慢慢停下
const [jx, jy] = cam.jitter();
g.setTransform(cam.scale, 0, 0, cam.scale, cam.ox + jx, cam.oy + jy);
```

- `cam.shake(8)` 震动 8 个单位。同时来几次只算最强的一次，不会越加越大。
- `jitter` 没有规律，`off(tick)` 有规律，都行。
- 玩家在系统里设了“减少动态效果”时，镜头不会震。
- 整个世界都放得下时，用 `whole(宽, 高)` 把它摆在正中，不用跟随。

## 明暗

在世界上盖一层黑，有光的地方挖亮。光可以是圆的，也可以被墙挡住。

::demo dark 按住或拖动来移动灯，也可以用 WASD

<!-- given: declare const cam: { ox: number; oy: number; scale: number }, me: { x: number; y: number }, fires: { x: number; y: number }[], walls: { x: number; y: number; w: number; h: number }[]; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
import { Dark, sight } from 'syndroo';

const dark = new Dark('#0b1030');          // 夜晚的颜色

// 每一帧，画完世界之后、画分数之前
const x = -cam.ox / cam.scale, y = -cam.oy / cam.scale;
dark.begin(x, y, canvas.width / cam.scale, canvas.height / cam.scale, 0.8);   // 多黑，0 到 1
for (const f of fires) dark.light(f.x, f.y, 160);                             // 圆形的光，照 160 远
dark.light(me.x, me.y, 260, 1, { shape: sight(me.x, me.y, 260, walls) });     // 被墙挡住的光
dark.draw(g);                              // 盖到世界上
```

- `light` 的第四个数是亮度，0 到 1。`core: 0.6` 让里面六成一直全亮。要让火堆闪动，每帧稍微改一点大小就行。
- `dark.show(shape)` 把一整块均匀照亮，适合表示“这个人看得见哪里”。
- `sight` 的墙可以是一组方块和圆，也可以是 [Grid](grid.md)。别的地形就传一个函数，说明往某个方向能看多远。再后面的数是光能照进墙里多深，这样看得见墙的边。
- `new Dark(color, 960)` 用更多像素，影子的边更清楚。柔和的光用默认的 480 就够。
- 它只管画面。敌人看不看得见你，要由规则来算，比如用 `grid.clear`。
- `dark.canvas` 就是那层黑，可以画进小地图，也可以用 `Sheet` 铺在 3D 世界的地上。

## Bits

尘土、火花、光圈、飘起来的数字，这些转眼就没、不影响规则的东西。

::demo bits 点一下画面

<!-- given: declare const x: number, y: number, dt: number; declare const g: CanvasRenderingContext2D; -->
```ts
import { Bits } from 'syndroo';

const bits = new Bits('#131a33');          // 描边的颜色
bits.puff(x, y, 10);                       // 一小团尘土
bits.add({ kind: 'word', x, y, vy: -60, t: 0.7, r: 24, word: '+10', color: '#ffd23d' });
bits.act(0.5, (c, k) => {                  // 自带画法，k 从 0 到 1
  c.globalAlpha = 1 - k;
  c.fillRect(x - k * 50, y - 2, k * 100, 4);
});
bits.draw(g, dt);                          // 每帧一次，暂停时 dt 传 0
```

现成的种类有 `dot`、`ring`、`star`、`line`、`word` 和 `act`。每个都能加上：

| 字段 | 做什么 |
|---|---|
| `t` | 活几秒 |
| `r` | 多大 |
| `vx`、`vy` | 每秒飞多远 |
| `fall` | 往下掉得越来越快 |
| `drag` | 越飞越慢 |
| `turn`、`spin` | 转到哪、转多快。现成的几种不看它，自己的画法里用 |

自己的种类写在第二个参数里，上面例子里的 `chip` 就是。同时最多 260 个，再多的不会加进去，第三个参数能改。要分前后几层，就各建一个 `Bits`。

## Figures

一张小像素图，画成描了边、能压扁拉长的角色。

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { Figures } from 'syndroo';

// 每张图宽 16 高 16，脚站在第 8 列、第 15 行
const art = new Figures<'cat' | 'dog'>(16, 16, 8, 15);
await art.load({ cat: ['cat-stand.png', 'cat-run.png'], dog: ['dog.png'] });

art.draw(g, 'cat', 1, '#131a33', { x: 100, y: 200, face: -1, size: 3, tall: 0.9, wide: 1.1 });
art.draw(g, 'dog', 0, '#131a33', { x: 160, y: 200, size: 3 }, '#ffffff');   // 整个变白，挨打时用
```

一个 `Figures` 里的图必须一样大。`wide`、`tall`、`lean`、`turn` 都从脚算起，所以压扁时脚不离地。描过边的图会留着，同一种颜色不会重做。

## Moves

走路、挥拳这类逐帧动画：几张图轮流显示，每张显示多久由你定。它只回答“现在该画第几张”，画还是交给 `Figures`，或者你自己的画法。

::demo moves A D 走，空格出拳打柱子；手机上点远处走过去，点近处出拳

<!-- given: import { Figures } from 'syndroo'; declare const g: CanvasRenderingContext2D, dt: number; declare const art: Figures<'cat'>, me: { x: number; y: number; vx: number }, pressed: boolean; -->
```ts
import { Moves } from 'syndroo';

const look = new Moves({
  stand: { show: [0] },
  walk: { show: [1, 0, 2, 0], secs: 0.1 },               // 四张轮流，每张 0.1 秒
  hit: { show: [3, 4, 5], secs: [0.12, 0.05, 0.15] },    // 每张各有各的时间
  down: { show: [6, 7], once: true },                    // 停在最后一张
}, 'stand');

// 每一帧
look.be(me.vx ? 'walk' : 'stand');     // 一直在做的事，每帧都说也不会从头开始
if (pressed) look.play('hit');         // 盖在上面做一次，做完自己回去走路或站着
look.step(dt);                         // 暂停时传 0
art.draw(g, 'cat', look.picture, '#131a33', { x: me.x, y: me.y });
```

- 每个角色一个 `Moves`，动作表可以共用。
- `look.busy` 说明 `play` 的动作还没做完，`look.stop()` 提前打断它，比如挨打的时候。
- 跑得快，脚也要快：`look.step(dt, 1.5)`。只有走路这类一直在做的动作会变快，出拳不会。
- `step` 在换图的那一帧返回 `true`，适合配脚步声和尘土。有没有打中由规则算，不要看画到了第几张。
- 规则自己在数时间，或者按走过的距离换脚时，用 `pictureAt(动作, 数到几)`，`secs` 就是每张图占多少步或多远。

## Tween

标题弹出来、面板滑进来、被打的东西晃几下：一个数用一点时间变到另一个数。

<!-- given: declare const g: CanvasRenderingContext2D, dt: number; -->
```ts
import { Tween, ease, mix, words } from 'syndroo';

const title = new Tween(0), panel = new Tween(0);
title.to(1, 0.3, ease.back).after(0, 0.2, ease.in, 1.5);   // 0.3 秒弹出来，停 1.5 秒，再收回去
panel.to(1, 0.4);                                          // 不写时用 ease.out

// 每一帧
words(g, '第一波', 320, 80, 40 * title.step(dt), '#ffffff', '#131a33');
g.fillRect(mix(-200, 20, panel.step(dt)), 60, 180, 90);    // 从画面外滑到 20
```

| 快慢 | 适合 |
|---|---|
| `ease.out` | 滑进来，越来越慢 |
| `ease.in` | 退出去，越来越快 |
| `ease.both` | 从一处挪到另一处 |
| `ease.back` | 弹出来，先过头一点再回来 |
| `ease.bounce` | 掉下来弹几下 |
| `ease.spring` | 来回晃几下再停 |
| `ease.line` | 一直一样快 |

- 半路上再 `to` 别处，会从现在的位置接着走，不会跳。
- 第四个参数是先等几秒，几个按钮各等一会儿，就会一个接一个进来。
- 不用 `Tween` 也能单用：`ease.out(t / 0.3)`，时间没到是 0，过了是 1。
- 玩家可能在系统里设了“减少动态效果”，大幅的移动可以把时间改成 0，它会立刻到位。

## words

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { words } from 'syndroo';

words(g, '第一波', 320, 80, 40, '#ffffff', '#131a33');   // 字号 40，白字深边
```

用的是系统自带的中文粗体字，不用下载字体。

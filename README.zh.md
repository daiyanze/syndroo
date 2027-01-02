<img src="docs/icon/icon.svg" width="96" height="96" alt="">

# Syndroo

用 TypeScript 写的网页小游戏引擎。点开链接就能玩：电脑、手机都行，一个人玩，或者和同一个 Wi-Fi 下的朋友一起玩。

[文档和能直接运行的例子](https://syndroo.com/zh/) · [接口一览](https://syndroo.com/zh/api) · [每一版改了什么](https://github.com/daiyanze/syndroo/releases) · [English](README.md)

| [![方块在石头之间收星星](docs/pictures/new.png)](https://syndroo.com/zh/start) | [![3D 的车、树和路灯](docs/pictures/models.png)](https://syndroo.com/zh/solid) | [![灯光被墙挡住](docs/pictures/dark.png)](https://syndroo.com/zh/draw) |
|---|---|---|
| 下面那条命令做出来的游戏 | 用几种零件拼出的 3D 模型 | 2D 的光照和视线 |

## 做一个游戏

需要 [Node.js](https://nodejs.org) 20 或更新的版本。

```bash
npx syndroo@latest new my-game
cd my-game
npm run dev
```

打开它显示的地址，里面已经是一个能玩的小游戏：有标题、暂停和结束画面，有声音，键盘、触屏和手柄都能玩。改一改 `src/rules.ts`，网页马上跟着变。`npm run build` 生成一个文件夹，放到任何静态网站上就行。

已经有项目，只想装引擎：`npm install syndroo`。

## 写起来什么样

一个会走的方块，在每种屏幕上都一样快：

```ts
import { Keys, Loop, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const keys = new Keys({ ArrowLeft: 'left', ArrowRight: 'right' }, () => true);
let scale = fillWindow(canvas), x = 100, old = 100;
addEventListener('resize', () => { scale = fillWindow(canvas); });

const loop = new Loop((dt) => {
  // 规则：每秒 60 步
  loop.steps(dt, () => {
    old = x;
    x += keys.axis('left', 'right') * 4;
    keys.flush();
  });
  // 画面：屏幕要多少帧就画多少帧，画在两步之间
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.fillRect(old + (x - old) * loop.between, 100, 40, 40);
});
loop.start();
```

## 它有什么

- **游戏的外框**：[标题、暂停和结束](https://syndroo.com/zh/shell)、[设置](https://syndroo.com/zh/settings)、[键盘、触屏和手柄合成一套动作](https://syndroo.com/zh/controls)、[玩家自己改键的一页](https://syndroo.com/zh/guide)
- **2D**：[镜头、特效、动画、光照](https://syndroo.com/zh/draw)，[墙、平台和子弹](https://syndroo.com/zh/collide)，[寻路](https://syndroo.com/zh/grid)，[电脑玩家](https://syndroo.com/zh/bots)
- **3D**：[用简单形状搭的世界](https://syndroo.com/zh/solid)，用 WebGL 或 WebGPU 画
- **声音**：[不用音频文件的音效，还有背景音乐](https://syndroo.com/zh/sound)
- **一起玩**：[同一个 Wi-Fi 下几个人联机](https://syndroo.com/zh/lan)，带语音和聊天；[分队](https://syndroo.com/zh/teams)；[手机当手柄](https://syndroo.com/zh/remote)。玩家靠一个小服务找到彼此，要[自己部署](services/meet)
- **还有**：[任意网页变成地图](https://syndroo.com/zh/page)、[Mod](https://syndroo.com/zh/mods)、[重计算编译成 WebAssembly](https://syndroo.com/zh/wasm)、[体感、麦克风和摄像头](https://syndroo.com/zh/sense)

每个部分都是能单独用的小类，没引入的不会进到你的游戏里。

没有编辑器、场景格式和物理引擎。跨网络的互联网联机也还没有。

## 让 AI 帮你写

文档就在 npm 包里，和你装的版本一致。在游戏目录里运行 `npx skills sync`，Claude Code、Cursor 等工具就能找到它。只能上网查的 AI，从 [llms.txt](https://syndroo.com/llms.txt) 开始读。

## 做到哪一步了

引擎还在 0.x，0.4 到 0.5 这样的版本之间接口还会变；你的游戏会一直用装好的那一版，直到你自己升级。在 Chrome、Safari、模拟的 iPhone 和安卓手机里做过检查，没有检查过 Firefox。

哪里不对，或者缺什么，请[开一个 issue](https://github.com/daiyanze/syndroo/issues)。想改引擎本身，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

[MIT](LICENSE)。3D 部分用到的 three.js 也是 MIT，发布时要保留它的声明。

# 用网页做游戏的小引擎

Syndroo 用 TypeScript 写，只在浏览器里跑。它管主循环、操作、声音、存档、镜头、特效、3D 画面，还能把任意网页变成游戏地图。规则、数值和画法由你来写。

<p class="try"><button id="play">在这一页上玩</button> <button id="eye" aria-pressed="false">看引擎眼里的这一页</button></p>

第一个按钮会在这张网页上开始一局跳平台：标题、按钮和图片变成平台，空中按 S 能砸碎脚下的东西，按 Esc 退出，网页会完全复原。第二个按钮给引擎认出来的每样东西画上框。它们用的都是这份文档里讲的接口。

## 从哪里开始

- 第一次用：看[快速开始](start.md)，一条命令建好一个能玩的小游戏。
- 想知道该怎么组织一个游戏：看[规则和画面](rules.md)。
- 想找某个名字：看[接口一览](api.md)，它由源码自动生成。

## 它有什么

| 要做的事 | 用什么 |
|---|---|
| 按固定步长跑规则，画面照样顺滑 | [Loop](rules.md) |
| 标题、暂停、结束画面，切走自动暂停，各种屏幕都放得下 | [Shell](shell.md) |
| 选角色、难度、地图的按钮，能上锁，自动记住 | [Choice](choice.md) |
| 菜单的快捷键和返回，分成几页，要按两次的按钮，自动检查 | [Shortcuts、Tabs](shortcuts.md) |
| 翻页跟着手指走，滑动不会误点，键盘、滚轮和手柄也能翻 | [Pager、Swipe](pager.md) |
| 点、双击、长按、双指缩放、拖放，每种都能用键鼠和手柄 | [Gestures、Zoom、Drag](touch.md) |
| 音量、静音、震动、语言、省电和改键，自动记住 | [Settings](settings.md) |
| 键盘、触屏和手柄合成一套动作，玩家能改键 | [Controls](controls.md) |
| 玩家随时能查按键，觉得不顺手当场就改 | [Guide](guide.md) |
| 倾斜手机、麦克风、摄像头 | [Motion、Mic、Webcam](sense.md) |
| 背景音乐循环，换曲时淡入淡出 | [Music](sound.md#music) |
| 不用音频文件的音效，也能分左右远近 | [Synth、Stereo](sound.md) |
| 图片和录音一起等，有进度，失败能重试 | [Assets](assets.md) |
| 存档和可以重来的随机数 | [kept、Rng](save.md) |
| 让玩家自己加内容，联机时也能一起用 | [ModKind、ModFrame、SharedMods](mods.md) |
| 显示几秒的提示、指向画面外目标的箭头 | [Notice、atEdge](hud.md) |
| 镜头、特效、像素角色、动画 | [Camera、Bits、Figures、Moves、Tween](draw.md) |
| 夜晚、灯光、被墙挡住的视线 | [Dark、sight](draw.md#明暗) |
| 撞墙、站上平台、子弹打中 | [moveRound、moveBody、firstHit](collide.md) |
| 斜看的场地和会弹会滚的球 | [GroundView、stepBall](ball.md) |
| 有墙的格子地面、寻路、视线 | [Grid](grid.md) |
| 电脑玩家：看、听、记、瞄准、避让 | [newMind、lookOut、among](bots.md) |
| 棋类的长考，不卡画面 | [Thinker](bots.md) |
| 棋类电脑这样的重计算，编译成 WebAssembly | [Core](wasm.md) |
| 3D 世界 | [Stage 和它的伙伴](solid.md) |
| 把网页变成地图 | [PageMap、PageFx](page.md) |
| 同一个 Wi-Fi 下几个人一起玩 | [Room、Match、Voice](lan.md) |
| 列出同一个 Wi-Fi 里开着的房间 | [Beacon、Nearby](nearby.md) |
| 分队：自己选、随机、平均 | [Teams](teams.md) |
| 一台机器只当服务器，不用玩 | [ServerRoom](server.md) |
| 手机当手柄，画面在电脑上 | [Remotes、Handset](remote.md) |

## 它没有什么

没有编辑器，没有场景文件，没有现成的物理世界、动画系统和界面组件。每个部分都是一个小类，互相不依赖，只用一个也可以。没用到的部分不会进你的成品。

引擎还在 0.x，接口还会变。你的游戏会[停在装好的版本](start.md#装上)，想换的时候再换。

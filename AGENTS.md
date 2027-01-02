# Syndroo

自研的网页游戏引擎，TypeScript，MIT，npm 包名 `syndroo`，文档在 https://syndroo.com 。首要目的是给自家的网页游戏（仓库 daiyanze/browsiege-game）用，同时公开给别人用。可以借鉴别的引擎的思路，代码、接口命名、文档和例子都要自己写。

这份文件写给改这个仓库的 AI 助手和人：怎么干活，以及踩过的坑。每个测试管什么、怎么发版、怎么部署写在 `CONTRIBUTING.md`，不在这里重复。`README.md`（英文）和 `README.zh.md` 是给外面的开发者看的首页，不写内部的事。给游戏作者看的写法在 `docs/skill.md`。`CLAUDE.md` 只指向这里，规则只改这一份。

## 目录

- `src/`：引擎。主入口是 2D 和通用部分，`src/solid/` 是 3D，`src/lan/` 是联机（`serve.ts` 是服务器那边的入口，`syndroo/server`），`src/mods/` 是 Mod，`src/wasm/` 是重的计算，各自单独引入。
- `docs/zh`、`docs/en`、`docs/demos`：文档和例子。`examples/`：小样例。
- `test/`：检查。`test/phone/` 是在 Safari 和手机里打开的自检网页。
- `services/meet/`：联机的配对服务，单独部署。`npm/`：生成 npm 包，`npm/new/` 是 `npx syndroo new` 和它生成的小游戏。`releases/`：每版的更新说明。

## 命令

用 bun，不用 npm、npx 或 yarn（写给游戏作者的安装命令除外）。

```bash
bun install
bun run check           # 只做类型检查，几秒
bun test/repo.mjs       # 只检查仓库自己的规矩，一秒
bun test/<名字>.mjs      # 只跑一项；先看文件开头要不要先生成文档或样例
bun run test            # 全部，提交前跑一次。不是 `bun test`
bun test/phone/run.mjs chrome   # 先 bun run docs，再在本机试自检网页
```

## 做一项改动

1. 从最新的 `develop` 开分支，PR 也进 `develop`。`main` 只在发版时动，合进去就会公开发布。
2. 一个功能要一起交齐：代码、`docs/zh` 和 `docs/en`、一个能运行的例子、`test/` 里的检查、`test/phone/page.ts` 里的一项。新的文档页写进 `docs/markdown.mjs` 的 `GROUPS`，新的测试接进 `package.json` 的 `test`。
3. 用法或常见错误变了，看 `docs/skill.md` 和 `npm/new/template/` 是否过时。
4. 推送前至少跑 `bun run check`、`bun test/repo.mjs` 和受影响的测试。只改测试或检查页也一样。
5. PR 里写清三件事：现有游戏升级要改什么，哪些环境没试过，还有什么已知限制。没试过就写没试过，模拟器里通过不等于真机通过。

代码注释和提交说明用平实的英文，文档先写中文。

## 踩过的坑

每条是规则，后面是当时出了什么事。括号里是会拦住它的检查，没写的就只能靠人记得。

### 兼容现有游戏

- **给 `Room` 加的新属性，`Match` 都要当作可能没有。** 有的游戏自己写房间交给 `Match`。断线重连加了 `linked`，没有它的房间被当成断线，整局停住。判断写成 `=== false`，不要写 `!room.linked`。（`test/match.mjs` 里的假房间故意只有最早的属性，不要往里补。）
- **联机消息的格式一变，就在更新说明里写“联机游戏请改自己的 `version`”**，样例 `examples/duo/main.ts` 和 `examples/duo/server.mjs` 的 `version` 一起加一，漏了后一个就进不了服务器的房间。（`test/lan.mjs` 的 `server`）不改的话，新旧版本会连在一起再出错。
- **少发消息要房主和玩家一起少。** 只有一边少发，省下的条数会被给另一边的回执补满，Wi-Fi 照样挤。平时也不要少发，每秒 30 次会让画面晚到约 30 毫秒。（`test/match.mjs`）
- **规则里不用 `Math.random` 和时钟，也尽量不用正弦等函数。** 不同浏览器算出的末位可能不同，联机会走散。用 `Rng` 和步数。
- **编译成 WebAssembly 的文件，在 JavaScript 里也要算得一样。** `<i32>x` 在 JavaScript 里什么也不做，国际象棋因此两边走出不同的棋，要写 `whole(x)`；整数相除写 `(a / b) | 0`。（`test/wasm.mjs`）
- **服务器发的局面是一环接一环的差别，还原用的那一份不能交给游戏。** 游戏改了它，后面每一条都会还原错。交出去的是另一份。没有把握时就要一份完整的，不要猜。（`test/server.mjs`、`test/pack.mjs`）
- **服务器上没有网页，也没有房主。** `src/lan/server.ts` 和它引用到的文件，加载时不能碰 `document` 或 `window`。给 `Room` 加功能时想一想 `room.served` 的情况：谁都不是房主，`lead` 是 -1。（`test/server.mjs`）
- **列表里的位置有含义时不要删元素。** 平台碎了标 `gone`，因为人靠列表位置记住脚下是谁。

### 声音

- **手指按下时 iPhone 不让出声，抬起才行。** 从摇杆开始的游戏曾一直没有声音。新的声音类要经过 `src/wake.ts` 或 `src/quiet.ts`，不要只自己调 `resume()`。（`test/repo.mjs`）
- **安静时要让声卡休息。** 开着的声卡没声音也费电。短音效用 `Quiet`，它会自己休息和醒来。
- **不要因为声卡的 `state` 是 `running` 就不叫醒它。** Safari 里刚被叫停的声卡还会说自己在响，那一刻放的声音会丢，直到再点一下。（`test/heard.mjs`）
- **别人的语音要用 `<audio>` 元素放，不要经过 `AudioContext`。** 浏览器只保证从话筒里去掉连接收到、原样播放的声音。第一版经过网页的声卡放，安卓手机外放有回声，也更晚。同一个房间的两台手机会互相串音，回声消除管不了，靠 `src/lan/beside.ts` 认出来后不放。
- **认出同一个房间的手机，不能只靠比较说话的声音。** 用录音模拟时都认得出，两台真安卓离近了还是有回声。所以开麦克风时放一声提示音让对方听，再留一个让玩家自己点的按钮。（`test/lan.mjs` 的 `tunes`）
- 几处声音代码会被几个 PR 同时改：`src/synth.ts`、`src/clips.ts`、`src/stereo.ts`。冲突时两边的意思都要留，再跑 `test/heard.mjs`。

### 画面

- **WebGL 清空画布之后，不要再上传图或换画布。** 否则显卡要把整张画布存出再读回，4K 下每帧多约 3 ms。顺序是上传、阴影、最后清空。（`test/solid.mjs`）
- **着色器两种画法各写一份**，都在 `src/solid/painter.ts` 和 `src/solid/gpu.ts` 里。`ShaderMaterial` 和 `onBeforeCompile` 在 WebGPU 上用不了；`src/solid/sea.ts` 是已知的例外，只能用 WebGL。（`test/solid.mjs`、`test/repo.mjs`）
- **画布的像素倍数用 `picture.scale()`**，不要自己读 `devicePixelRatio`，否则玩家设的清晰度不起作用。（`test/repo.mjs`）
- **每步每帧都跑的代码里，不留用完就扔的东西。** 浏览器清理它们时会停一下，就是偶发的小卡顿。求距离用 `src/math.ts` 的 `hyp`、`hyp3`，不用 `Math.hypot`；不为了循环写小数组（`for (const s of [-r, 0, r])`）、不拆数组、不在循环里建函数；排序的比较函数返回 1、-1、0，不返回小数。改完要用一样的输入和旧代码逐位对比。（`Math.hypot` 由 `test/repo.mjs` 拦）
- **静止时不重画**，用 `loop.due(moves)`。联机时不能限帧，别人会看得更晚。
- **没人碰时降帧，要顾到没有事件的输入。** 手柄和当手柄的手机按下时网页收不到事件，每秒 12 帧又会漏掉短短一按。所以有手柄时 `Loop` 仍每帧看一眼，新的输入方式要调用 `src/picture.ts` 的 `stir`。（`test/shell.mjs`）
- 改画布大小会清空它，改完要马上重画，不然闪一下空白。
- **浏览器说 `desynchronized` 是 `true`，不等于真的更快。** Chrome 只看网页有没有要求：Mac 上没有这个功能，它也照样说 `true`。所以引擎不提供“有没有生效”的判断，只能在真屏幕上比。
- **不透明又要低延迟的 WebGL 画布，在安卓模拟器的 Chrome 里什么都画不出来，也不报错。** 所以 `src/solid/painter.ts` 先在另一张小画布上试画一点，不行就改用透明的。试画用的那张要留着：马上用 `loseContext` 还回去，下一个 `Stage` 会让整张网页停住。（`test/delay.mjs`、`test/phone/page.ts`）

### Safari 和手机

- 点按钮不会让它得到焦点，不要靠 `document.activeElement` 判断点了什么。
- **不要在 `touchend` 里自己补一次点击，滑动用 `Swipe` 或 `Pager`。** 游戏大厅曾在滑过一次后，把下一次抬手当成点击补发。第二次滑动要是起止都在同一张封面上，就会打开那款游戏。测试用的 Chrome 里这时的 `touchend` 拦不住，补发不会发生，所以一直没测出来；换成能拦住的触摸就能重现。（`test/pager.mjs`）
- **自己网站的图片用能中断的 `fetch` 取，不要只靠 `Image`。** Safari 里放弃了的 `Image` 还占着连接，每个服务器只有六条；八张图没回应之后，整页的请求都卡住了。见 `src/assets.ts`。（`test/phone/page.ts` 里的八张图，要在真 Safari 上跑）
- 没有地址的脚本出错时只给 “Script error.”，看不到原因，所以 Mod 用 `data:` 地址。
- Mod 里的死循环会让整张网页停住，引擎发现不了，文档里要写明。
- **切到后台要关的东西用 `src/away.ts`，不要关 `Voice`。** 麦克风重新打开后 `stream` 是新的，录音的游戏要写 `stays`。体感不用管，浏览器在后台自己就停。（`test/senses.mjs`、`test/lan.mjs voice`）
- iPhone 的加速度正负号和安卓相反。传感器的门槛要按真机数据定，不要猜：第一版挥拍在真机上，往上挥 3 下漏了 2 下。

### 菜单

- **网页上的新标记先到游戏仓库里搜一遍再定名字。** `data-key` 早就被游戏用来写键名，所以快捷键叫 `data-hot`。
- **标记名和游戏约好以后，发版前再搜一遍游戏仓库。** 0.8.0 前约好了 `data-hot` 等名字，三款游戏就先用这些名字自己写了一套，`Shell` 又自动带上 `Shortcuts`，按一下算两次。单款测试大多没发现，要另跑游戏仓库里的菜单测试（test 目录的 menus.mjs）。
- **升级不能改变现有游戏的样子和 Esc 的意思。** 键名只写进 `data-hint`，写了 `data-hints` 才有样式；游戏给了 `back` 时，盖在前面的面板还是由它关。
- **鼠标或手指按着时不要改按键提示。** 换设备的那一下会让提示变宽变窄，按钮从指针下面挪开，这一下点击就丢了。`Shortcuts` 等松开后再写。（`test/shortcuts.mjs`）
- 面板里哪些能停焦点、一行停在哪，只在 `src/steps.ts` 的 `able` 里判断，`Menu`、快捷键和 `check` 都用它，不要另写一份。（`test/rows.mjs`）

### 测试

- **先分清是引擎错了还是测试错了，再改。** 看日志里那一步有没有真的发生。iPhone 检查多次没过，都是模拟器忙，点击晚到了近一分钟、消息丢了，或者还没开始画就量帧率。
- **等条件，不要等固定时间**，而且上限要比慢的模拟器宽。
- **假传感器的动作要看机器中途有没有停住。** 挥拍检查里网页停了一下，传感器少了一段，引擎本来就不该算成一次挥动，检查却报没收到。停住过就重做这个动作，不要放宽判断。（`test/remote.mjs`）
- **不要为了变绿去掉检查或放宽判断。** 要放宽等待时间，先从日志里找到依据。模拟器自己坏了时脚本退出码是 2，流程会自动重来一次。
- **批量替换后看一遍差异，再跑类型检查。** 曾把 `60000` 换成常量，`600000` 变成了 `HAND0`，编译不过还推了上去。
- **数据搬了位置，要搜一遍谁还在读旧位置**，包括测试和游戏仓库。测试读到 `undefined` 时看上去像功能坏了。
- 测声音要听那一个声音自己的输出，不要听整张网页的，不然会听成别的音效。
- `bun run docs` 会先删掉 `docs/out`，`test/docs.mjs`、`test/pad.mjs` 和 `test/phone/run.mjs` 都在用它，不要同时跑。
- 新的浏览器测试也要加进 `.github/workflows/browsers.yml` 的 WebKit 那一行；WebKit 跑不了的，在 `test/repo.mjs` 里写明原因。（`test/repo.mjs`）
- 自带浏览器窗格不在前台时会降到 30 帧甚至 1 帧，那种帧率不能用来谈性能。

### 几个分支同时改

- 最常冲突的是 `CONTRIBUTING.md`（测试清单，以前在 `README.md`）、`package.json` 的 `test`、`docs/markdown.mjs` 的 `GROUPS` 和 `src/index.ts`。只改自己那一行，不顺手重排；合并时两边都留。
- **解完冲突要看结果，不能只看没有冲突标记。** 曾把“画面”那一页放错了组。合并后重跑文档和受影响的测试。
- 合并前看一眼有没有别的 PR 在做同一件事。读文件的代码曾经有过两份。
- 别人的分支不要替他推，先问清哪一个提交可以合。

### 发版

步骤见 `CONTRIBUTING.md` 的“发版”。另外：

- **要有仓库主人的明确同意才能合进 `main`。** npm 的版本不能覆盖。
- **从选定的提交开发版分支，再进 `main`**，不要直接拿 `develop`。0.4.0 准备期间有别的 PR 合进了 `develop`，差点一起发出去。合之前核对差异里只有说好的内容。
- 发完把 `main` 合回 `develop`，之后再合别的。
- 发版前用新引擎替换游戏仓库的 `node_modules/syndroo`，编译并跑单机和双人测试。没过的项先换回旧引擎对照，再下结论。
- npm 发出后一两分钟才装得到，马上查会以为失败了。
- 不能改名的：`.github/workflows/publish.yml`（npm 按文件名认它）、三个 Worker `syndroo`、`syndroo-staging`、`browsiegine-meet`（改了就变成新服务）。`package.json` 里的 `private: true` 要留着，它挡住在根目录误发源码。脚本不要叫 `npm`。（`test/repo.mjs`）
- 不要新建名为 `browsiegine` 的仓库。旧地址靠跳转才能用，游戏还从那里安装。

### 部署

- 网站只由 `.github/workflows/deploy.yml` 部署，不要在 Cloudflare 后台再连一次 Git。
- **在有 `wrangler.jsonc` 的目录里运行 `wrangler pages project create` 会误建一个 Worker。** 到仓库外面的空目录里运行，做完看一眼 Worker 列表。
- 部署到已有的 Pages 项目会替换全部文件，几个样例共用一个项目时要一起放进去。

### 公开仓库

这个仓库和它的 PR 谁都能看。不写密钥、个人信息、聊天原话和账号细节，也不写内部页面怎么登录。

## 还没试过的

这些做好了，但没有依据说它们能用，写文档时不要说成试过：真的安卓手机（整个自检网页在一台真 iPhone 上通过了，2027-01-01），真手柄，两台真手机同一个 Wi-Fi 联机，改掉回声和延迟之后的语音，真 Wi-Fi 或互联网上的服务器（`ServerRoom`），真 Wi-Fi 上找附近的房间（`Nearby`，连同 Bonjour 和安卓的写法），Safari 里的断线重连和换房主，切走再回来时麦克风和摄像头重新打开（真手机），待机到底省多少电，Firefox。低延迟画布（`lowDelay`）在真手机和真电脑上到底快多少、会不会撕裂。挤的时候自动少发（`src/lan/match.ts` 的 `CROWD`）只在模拟的 Wi-Fi 上试过，数值等真机结果再调。`sea.ts` 还没有 WebGPU 写法。试过了就从这里划掉。

## 修好一个问题之后

1. 先写一个会因为它而失败的检查，确认它真的失败，再修。
2. 能用代码拦住的，加进 `test/` 里对应的文件；关于仓库本身的规矩加进 `test/repo.mjs`。
3. 别人还可能再踩的，在上面对应的一节加一条：规则、当时出了什么事、哪个检查会拦住。只跟这一次有关的不用写。
4. 过时的条目直接改掉或删掉，不要在后面补“更正”。

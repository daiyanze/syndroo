# 局域网联机

一台设备当房主，同一个 Wi-Fi 下的其他设备直接连到它，游戏数据不经过任何服务器。想让一台机器专门当服务器、自己不玩，见[服务器](server.md)。从 `syndroo/lan` 单独引入，单机游戏不会带上它。

::demo lan 左边是房主，右边是朋友，在任意一边点一下或拖动，那一边的玩家就会走过去

例子里的两个玩家在同一张网页上，但连接是真的。完整的双人游戏见 [examples/duo](https://github.com/daiyanze/syndroo/tree/main/examples/duo)，它有房间码、二维码、等人的界面、语音、文字聊天和手机操作。

## 开房间和加入

```ts
import { LanError, meet, Room } from 'syndroo/lan';

const about = {
  game: 'mygame', version: 1,           // 不一样的进不来
  seats: 4,                             // 最多几个人，算上房主
  meet: meet('https://meet.example.com'),
};

async function play(code: string) {
  try {
    const room = code ? await Room.join(code, about) : await Room.open(about);
    room.on('seats', (all) => console.log(room.code, all.length));
    room.on('ended', (how) => console.log(how));
  } catch (e) {
    if (e instanceof LanError) console.log(e.why);
  }
}
```

房主把 `room.code` 念给朋友，或者用 `qr(链接)` 画成二维码。`qr` 返回一格一格的真假值，四周要留四格白边。

| 房间的方法 | 做什么 |
|---|---|
| `seats`、`me` | 谁在、谁暂时离开、来回多少毫秒；自己的座位号，开房间的人是 0 |
| `host`、`lead` | 自己是不是房主；房主的座位号 |
| `say(data, { to, fast })` | 给所有人或某个座位发消息。`fast` 的可能丢，但不排队 |
| `on('said', (from, data) => …)` | 收到消息 |
| `lock`、`remove`、`leave` | 关门、请人离开、离开。前两个只有房主能用 |

只想传消息、自己决定怎么同步的游戏，用到这里就够了。

## 大家玩同一局

规则只在房主上跑。朋友每一步送出自己的操作，每一步都收到状态，马上照着画。网络本身没有延迟时，剩下的只有等下一帧的时间：60 帧平均约 8 毫秒，120 帧约一半。

<!-- given: import type { Room } from 'syndroo/lan'; import { Loop } from 'syndroo'; type Act = { x: number; jump: boolean }; type State = { players: { id: number; x: number; y: number; aim: number }[] }; declare const room: Room, sim: { s: State; step(i: Record<number, Act>): void }, loop: Loop, readKeys: () => Act, playSound: (e: string) => void, draw: (s: State | null) => void; -->
```ts
import { Match } from 'syndroo/lan';

const match = new Match<State, Act>(room, {
  read: () => readKeys(),                    // 每台设备：自己这一步的操作
  step: (inputs) => sim.step(inputs),        // 只在房主上：按座位号给出每个人的操作
  save: () => sim.s,                         // 只在房主上：画面要用的全部状态
  told: (e) => playSound(e),                 // 每台设备：发生了一件事
  check: (a) => (Math.abs(a?.x) <= 1 ? { x: a.x, jump: a.jump === true } : null),
  hold: (a) => ({ ...a, jump: false }),
  glide: ['x', 'y'],
  turn: ['aim'],
});

const frame = (dt: number) => {
  loop.steps(dt, () => match.step());
  draw(match.state(loop.between));
};
```

- **`check` 要写。** 朋友那边可以发来任何东西，只放行规则能接受的，其余返回 `null`。
- 操作迟到时先沿用上一个。`hold` 去掉其中只该算一次的动作，比如跳。
- `glide` 里的数在两次状态之间补间，`turn` 里的是角度，会走近的那一边。一次变化超过 `leap` 的直接跳过去。
- 下一个状态还没到时，`glide` 和 `turn` 里的数会照原来的速度再走一小会儿，最多 4 步，到了再平滑地校正。突然转向时，可能看到一点点回弹。
- 单位很多、流量吃紧时，写 `every: 2` 或 `3`，隔几步才发一次，画面会晚一些。Wi-Fi 一时太挤不用管，见[Wi-Fi 太挤时](#wi-fi-太挤时)。
- 状态是[纯数据](rules.md#一条约定)，不能有 `NaN` 和无穷大，数字保留三位小数。列表里的东西带上 `id`，补间才对得上。
- 声音和火花不在状态里，房主用 `match.tell(e)` 说出来，朋友的画面走到那一刻才触发 `told`。
- 一局开始就关门。想让人中途加入，写 `late: true`。
- 再来一局：先 `match.end()`，再在每台设备上新建一个 `Match`，最后一个参数传同一个新的局号。

### Wi-Fi 太挤时

人多的时候，先不够用的是 Wi-Fi 每秒能传的消息条数。挤满以后消息排起队来，画面会越来越晚。房主发现大家的回应都变慢了，就让所有人一起从每秒 60 次改成 30 次，不挤了再改回来。游戏什么都不用写，操作也不会漏。

- 平时和原来一样，每一步都发。4 个人以内从不少发。
- 少发时画面晚到约 30 毫秒，但不会越拖越晚。`match.slowed` 是 `true` 时就是在少发，可以在画面上提示玩家换 5 GHz 的 Wi-Fi，或者让房主接网线。
- 约 5 秒不挤就试着改回来。还是挤，就马上再少发，下一次等两倍的时间，最多一分钟。
- 人实在太多时，30 次也会挤，这时只能少几个人。
- 不想要就写 `crowd: false`。想改什么时候算挤，写要改的那几个数，例如 `crowd: { late: 6 }`，只看房主那台的。全部数值和含义在 `CROWD`。

这些数值是用模拟的 Wi-Fi 定的，还没有在一屋子真手机上试过。

### 自己的操作立刻显示

朋友那边默认要等房主答复才看到自己动。动作类游戏写上 `own`，自己的玩家就会马上动，房主的结果到了再平滑地校正。台球、棋牌这类不需要，不写就和原来一样。

<!-- given: import type { Rules } from 'syndroo/lan'; type Act = { x: number }; type Player = { id: number; x: number; vx: number }; type State = { players: Player[] }; declare const sim: { s: State }, readKeys: () => Act; -->
```ts
// 一个玩家走一步。房主的规则和朋友的预测用同一个函数。
function walk(p: Player, a: Act) {
  p.vx = (p.vx + a.x) * 0.9;
  p.x += p.vx;
}

const rules: Rules<State, Act> = {
  read: () => readKeys(),
  step: (inputs) => { for (const p of sim.s.players) walk(p, inputs[p.id] ?? { x: 0 }); },
  save: () => sim.s,
  glide: ['x'],
  own: {
    of: (s, me) => s.players.find((p) => p.id === me),   // 状态里哪个是自己
    move: walk,                                          // 第三个参数是最新状态，查墙用
  },
};
```

- `move` 只能改自己那个对象，而且同一个操作会算好几遍，所以不要在里面放声音或随机数。
- 算这一步要用的都得在状态里，比如速度、冷却时间。少了就会算错，画面会被轻轻拉回去。
- 只有自己的玩家提前。得分、碰撞、捡东西和 `told` 仍然等房主说了算。
- 房主约半秒没有答复，自己的玩家也会停下来等。

房主切走或锁屏时，浏览器会停掉游戏，朋友那边 `match.waiting` 变成真。房主离开，这一局就结束，除非写了下面的 `handover`。

### 房主走了，换人接着当

写上 `handover: true`，房主退出、掉线或者切走太久时，会有一位朋友接替，这一局接着玩。

<!-- given: import { Rng } from 'syndroo'; import type { Meet, Rules } from 'syndroo/lan'; import { Match, Room } from 'syndroo/lan'; type Act = { x: number }; type State = { players: { id: number; x: number }[]; chance: number }; declare const lobby: Meet, rules: Rules<State, Act>, newSim: () => { s: State; rng: Rng }, show: (text: string) => void; let sim: { s: State; rng: Rng }; -->
```ts
const room = await Room.open({ game: 'mygame', version: 1, meet: lobby, handover: true });

const match = new Match<State, Act>(room, {
  ...rules,
  save: () => ({ ...sim.s, chance: sim.rng.state }),   // 随机数走到哪里也要给
  load: (s) => {                                       // 只在新房主上：从这个状态接着算
    sim = newSim();
    if (s) { sim.s = s; sim.rng.state = s.chance; }    // null 是还没收到过状态，从头开始
  },
});
room.on('host', (id) => show(id === room.me ? '现在你是房主' : `玩家 ${id} 是房主`));
```

- **规则要用的都得在 `save` 里**，倒计时、随机数也算，否则换人后就丢了。没写 `load` 的一局，房主走了照旧结束。
- 座位号不变，但房主不一定是 0，也会中途变。判断房主用 `room.host` 和 `room.lead`。
- 房主退出或网页关掉，几乎马上换人。没有声音，或者切走、锁屏，满 5 秒才换。还没开局时，没有声音要等 15 秒，切走不算。
- 座位号最小、没有切走的人接替，他也接管开门和房间码。
- 原来的房主 15 秒内回来，座位还在，变成普通玩家接着玩。更久就进不来了，会收到 `ended`，除非写了下面的 `back`。
- 不会有两个房主管同一群人。三个人以上时，只有自己断网的那台会收到 `ended`，不会自己当房主。只有两个人时分不清是谁断了，两边可能各自玩下去，15 秒内重新连上才会合回一局。写了 `back` 就没有这个问题。
- 朋友之间会提前连好，所以换人不用配对服务。两位朋友要是互相连不上，换人后就有一位会离开。
- 换人前后那一刻的 `say` 和 `tell` 可能丢，最后几步也可能重算。
- 房间里的人都要信得过：改过的游戏可以抢着当房主。

### 掉线了，自己连回来

写上 `back: 60`，掉线的人座位保留 60 秒。他的设备会自己重连，刷新网页也能回到原来的座位，分数还在。

<!-- given: import type { Meet } from 'syndroo/lan'; import { Room } from 'syndroo/lan'; declare const lobby: Meet, enter: (room: Room) => void, begin: (round: number) => void, show: (text: string) => void; -->
```ts
const about = { game: 'mygame', version: 1, meet: lobby, handover: true, back: 60 };

function listen(room: Room) {
  room.on('seats', (all) => { for (const s of all) if (s.gone) show(`玩家 ${s.id} 正在重连`); });
  room.on('link', (up) => {                  // 自己这台掉线了，或者回来了
    show(up ? '重新连上了' : '正在重连');
    if (up && room.round !== null) begin(room.round);   // 局号没变就不用重建 Match
  });
}

// 网页刚打开：刚才在某个房间里，就回去
if (Room.before(about)) {
  const room = await Room.back(about);       // 回不去会抛出 LanError
  listen(room);
  enter(room);
  if (room.round !== null) begin(room.round);           // 那边正在玩这一局，用这个局号新建 Match
}
```

| 和重连有关的 | 做什么 |
|---|---|
| `seats` 里的 `gone` | 这个人掉线了，座位还给他留着 |
| `linked`、`on('link')` | 自己这台有没有连着；断开或连回来时触发 |
| `round` | 正在玩的局号，没在玩是 `null` |
| `Room.before(about)` | 这个网页刚才所在房间的房间码，没有就是 `''` |
| `Room.back(about)` | 回到那个房间，最多试 20 秒。`why` 是 `closed` 表示座位已经不留了 |

- 掉线的人没有操作，规则里他的玩家要留着。看 `seats` 决定删不删人的游戏，等座位真的没了再删。
- 主动离开（`leave`）的座位马上空出来。关掉网页分不清是不是刷新，所以也会保留。房主可以用 `remove(id)` 提前放掉一个座位。
- 时间到了还没连上，自己会收到 `ended`，值是 `lost`。
- 重连要靠配对服务找到房主，所以开局后房间码一直占着，但新来的人仍然进不来。只断了局域网、还能上外网时，会一直试到时间用完。
- **和 `handover` 一起用最好。** 房主掉线，别人接替，原房主回来当普通玩家。只有两个人时，剩下的那位先去问房主还在不在，确认不在才接替，房主崩溃约需 6 秒，断网约需 10 秒。万一两边都当了房主，连上后会合成一局，以后接替的那位为准。
- 不写 `handover`，房主刷新网页这一局就结束了，但房主的网络断一会儿没关系，朋友会等他。
- 所有人一起断网也能接着玩：网络恢复后，先连上的当房主，其他人回到他那里。
- 语音会自己接上，但刷新网页后要重新打开麦克风。聊天会补上最近 30 秒里错过的，刷新网页后之前的记录就没了。
- 能回到座位的凭证存在这台设备的浏览器里。开着 `handover` 时，同一房间的每台设备都知道所有人的凭证，因为谁都可能接着当房主。

## 语音

同一个房间里的人可以说话。每台设备各建一个 `Voice`，声音一般在设备之间直接传，不经过服务器。不建它的游戏不会带上这些代码。

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, button: HTMLButtonElement, show: (text: string) => void; -->
```ts
import { MicError, Voice } from 'syndroo/lan';

const voice = new Voice(room, 'all');        // 进频道 all，马上能听到别人

button.onclick = async () => {
  try { await voice.open(); }                // 浏览器会问玩家，要在点击里调用
  catch (e) { if (e instanceof MicError) show(e.why); }
};
voice.on('change', () => {                   // 有人说话、静音、换频道、进出
  show(voice.speakers.filter((s) => s.talking).map((s) => s.id).join());
});
```

| 语音的属性和方法 | 做什么 |
|---|---|
| `channel` | 自己在哪个频道，写一个新名字就换过去，`''` 是哪都不在。只和同一频道的人互相听见 |
| `muted`、`gain` | 麦克风静音；自己发出去的音量，0 到 2，1 是原样 |
| `deaf`、`volume` | 谁都不听；所有人的总音量，0 到 2 |
| `adjust(id, { volume, muted })` | 只调某一个人，只在自己这边生效，对方不会知道 |
| `adjust(id, { beside })` | 玩家自己说某人在不在旁边，`true` 或 `false`，两台设备都照办；`null` 是交回引擎判断 |
| `chime` | 写成 `false` 就不放下面说的提示音，默认会放 |
| `doubled` | 给戴耳机的玩家用：写成 `true`，同一个房间里的人也放出来，自己说话时别人的声音也不调小。默认不这样，原因见下面 |
| `speakers`、`talking` | 别人的频道、麦克风是否开着、是不是正在说话；自己是不是正在说话 |
| `mics()`、`open(id)` | 列出麦克风；换成其中一个 |
| `shut`、`close` | 关掉麦克风但继续听；退出语音。离开房间时会自动退出 |

- **按住说话**：先 `muted = true`，按下时改成 `false`，松开再改回来。
- **只给队友听**：让每队用自己的频道，见[分队](teams.md#语音只给队友听)。
- **频道是真的隔开的**：声音只发给同一频道的设备，连房主也收不到别的频道。但频道名是各人自己报的，改过的游戏可以报别队的名字。
- **回声**：回声消除、降噪和自动增益默认打开，用的是浏览器自带的。别人的声音由网页的音频元素直接播放，浏览器才能把它从话筒里去掉。总音量和单人音量乘起来超过 1 时，以及在 iPhone 上不是 0 或 1 时，要换一种播放方式，外放就可能有回声，也会晚一点。自己说话时，别人的声音会先小一半，因为手机的回声消除往往去不干净。
- **同一个房间的人**：两台手机离得近，一台的喇叭会被另一台的话筒收进去，说过的话会一遍遍重复，浏览器去不掉。所以引擎要认出旁边的人，不再放他的声音，`speakers` 里他的 `beside` 是 `true`。办法有三个：
  - 别人的麦克风已经开着时，自己再打开麦克风，会放一声约半秒的提示音。谁的话筒听到了，就知道对方在旁边。这时同频道的人会有一秒多互相听不见，免得提示音从网络传过去。
  - 没听到提示音时，比较话筒和网络里说话的声音，有人连着说一两秒话就可能认出来。真手机会改动话筒的声音，所以这个办法不一定认得出。
  - 前两个都没认出来时，让玩家自己点：`voice.adjust(id, { beside: true })`。请在语音面板里给每个人放这样一个按钮。
- **靠提示音认出来后又走开了**，引擎不会自己发现，要重新打开麦克风，或者写 `beside: false`。手机的音量关着时放不出提示音，这时只能靠说话或按钮。
- 三个人里两个在一起、一个在别处时，在别处的人仍可能听到自己的回声。这时请大家戴耳机。
- **很多人一起说话**：在[服务器](server.md)上，同一频道超过 8 人时，每个人只把声音发给服务器一次，由它转发给同频道的人，同时最多听见 6 个人。引擎自己会换，游戏不用改。声音会晚大约 0.2 秒，不再自动认出同一个房间里的人，也更容易有回声，请大家戴耳机。旧浏览器没有 `AudioEncoder` 或 `AudioDecoder` 时，这时候就说不了或听不见。网页的 CSP 要允许 `blob:` 脚本。
- 其他时候，每个人都直接连着同频道的其他人，人越多，手机越累。频道里不超过三个人时，语音包切得更小，能早到约 20 毫秒；再多就不切，免得挤占 Wi-Fi。
- 网页要用 https 打开才能用麦克风，`localhost` 例外。放在 `iframe` 里的游戏，外层要写 `allow="microphone"`。
- iPhone 打开麦克风后，系统可能会把游戏的其他声音调小。

`MicError` 的 `why` 说明麦克风为什么没打开。打不开的人照样能听、能玩。

| `why` | 意思 |
|---|---|
| `denied` | 玩家、浏览器或系统不允许 |
| `none` | 没有麦克风 |
| `busy` | 有，但现在用不了，可能被别的程序占着 |
| `unsupported` | 浏览器不支持，或者网页不是用 https 打开的 |

## 文字聊天

同一个房间里的人可以发文字，发给所有人，或者只发给自己的频道。每台设备各建一个 `Chat`，消息和游戏数据走同一条路，不经过服务器。引擎只管收发，样子由游戏决定。

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, list: HTMLElement, show: (text: string) => void; -->
```ts
import { Chat } from 'syndroo/lan';

const chat = new Chat(room, {                // 一进房间就建，之前的消息收不到
  channel: 'red',
  quick: { gather: '集合', wait: '等我' },     // 快捷短句，每个人看到的是自己语言里的那句
});

chat.on('line', (line) => {                  // 新消息，自己发的也在内
  const p = document.createElement('p');
  p.textContent = `${line.from}: ${line.text}`;   // 不要用 innerHTML
  list.append(p);
});
if (chat.say('大家好') === 'soon') show('发得太快了');
chat.say('走左边', { channel: true });        // 只给同一频道的人
chat.quick('gather');
```

| 聊天的属性和方法 | 做什么 |
|---|---|
| `say(text, { channel })`、`quick(name, { channel })` | 发文字；发一句快捷短句 |
| `lines` | 这个房间里到现在为止的消息，最多留最近 100 条 |
| `channel` | 自己在哪个频道，`''` 是哪都不在。和语音是分开的，要一致就两边都写 |
| `mute(id, on)`、`muted(id)` | 屏蔽某个人，已有的消息也会拿掉。只在自己这边生效，对方不会知道 |
| `on('line')`、`on('change')` | 来了新消息；消息、频道或屏蔽有变化 |
| `close` | 退出聊天。离开房间时会自动退出 |

`say` 和 `quick` 会告诉你结果：`ok` 发出去了，`empty` 没有内容，`soon` 发得太快，`nowhere` 自己不在任何频道，`over` 房间已经结束。

- **文字用 `textContent` 显示。** 别人可以发来任何东西，当成 HTML 放进网页就会被人利用。
- 一条最多 120 个字，换行会变成空格。一口气最多发 5 条，之后每 1.5 秒一条。改过的游戏刷屏，也会被收的那边截住。
- 开了 `handover` 时，房主走了消息也不会丢：换人那几秒里发的，等新房主接上后会补到，不会重复。
- 频道的消息只送给同一频道的人，但要经过房主的设备转发。改过的游戏当房主就能看到，这一点和语音不同。
- 聊天记录不保存，网页关掉就没了。引擎不过滤脏话。

打字用的输入框见 [`Typing`](controls.md#typing)，它会处理好回车、输入法和手机键盘。

## 怎么找到彼此

浏览器不能自己发现旁边的设备，所以开局前（以及掉线重连时）要靠一个小服务交换连接信息。它的源码在 [services/meet](https://github.com/daiyanze/syndroo/tree/main/services/meet)，能放在 Cloudflare 的免费档上，请部署自己的一份。它不经手游戏内容，也不存任何东西。

开发时用 `meetTabs()` 代替 `meet(…)`，不用服务，就能在同一个浏览器的几个标签页之间试。想用别的办法，自己写一个 `Meet` 即可。

游戏放在电脑版或手机 App 里时，还能直接列出同一个 Wi-Fi 里开着的房间，见[附近的房间](nearby.md)。

## 一起玩 Mod

房主选好 Mod，其他人同意后自动收到同一份，或者每个人自己先装好，见[和朋友一起玩 Mod](mods.md)。

## 只在局域网里

引擎不接任何中转或打洞服务器，公网地址一律丢掉，所以不在同一个网络就连不上。

有的一局不该联机，比如用了只属于这台设备的内容。把原因写进 `about.solo`，开房间和加入都会被拒绝。开局以后才变成这样的，先调用 `leave`。

## 连不上时

`LanError` 的 `why` 说明原因，怎么对玩家说由游戏决定。

| `why` | 意思 |
|---|---|
| `solo` | 游戏说了这一局不能联机，原因在 `message` 里 |
| `unknown`、`full`、`closed` | 没有这个房间、满了、已经开始了 |
| `game`、`version` | 房间里是别的游戏，或者版本不同 |
| `offline` | 配对服务没有回应 |
| `blocked`、`hostblocked` | 自己或房主的浏览器不允许访问本地网络 |
| `unreachable` | 连不到对方，最多等 20 秒左右 |
| `unsupported` | 浏览器不支持 |

最常见的是 `unreachable`：不在同一个 Wi-Fi，开了 VPN，或者用的是酒店、学校、商场那种不让设备互相连接的 Wi-Fi。

自动检查主要在 Chrome 里跑，Safari 和手机模拟器里只试过两个人连上一起玩。语音在两台真安卓手机上试过，发现了回声和延迟。改过一次之后，两台离得近时还是有回声，于是加了提示音和 `beside` 按钮，这两样还没有在真手机上试过。

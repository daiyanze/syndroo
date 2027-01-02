# 服务器

平时开房间的人就是房主，他的设备一边玩一边算规则。写一个 `ServerRoom`，就能让一个程序专门当服务器：它不占座位，也不需要网页，关掉谁的游戏都不影响别人。家里一台开着的电脑，或者网上的一台机器，用的是同一套接口。

服务器用 `syndroo/server`，玩家还是用 `syndroo/lan` 里的 `Room`、`Match`、`Chat` 和 `Voice`，几乎不用改。

完整的例子是 [examples/duo](https://github.com/daiyanze/syndroo/tree/main/examples/duo) 里的 `server.mjs`：在一台电脑上运行，同一个 Wi-Fi 下的手机打开它列出的网址就能一起玩。

## 服务器这边

引擎只管房间和规则，怎么收发由你决定。每来一台设备，就把它的线路交给 `enter`。下面用的是 npm 的 `ws`，Bun 自带的也行。

<!-- given: declare class WebSocketServer { constructor(o: { port: number }); on(e: 'connection', fn: (ws: { send(s: string | Uint8Array): void; close(): void; bufferedAmount: number; on(e: string, fn: (data: unknown) => void): void }) => void): void } type Act = { x: number }; type State = { players: { id: number; x: number }[] }; declare const newSim: (ids: number[]) => { s: State; step(i: Record<number, Act>): void }; -->
```ts
import { ServerRoom } from 'syndroo/server';

const room = new ServerRoom({ game: 'mygame', version: 1, seats: 4, code: 'STAR' });

new WebSocketServer({ port: 8080 }).on('connection', (ws) => {
  const guest = room.enter({
    send: (data) => ws.send(JSON.stringify(data)),
    text: (json) => ws.send(json),               // 已经写成 JSON 的，发给很多人时只写一次
    bytes: (data) => ws.send(data),              // 局面，直接发二进制
    close: () => ws.close(),
    behind: () => ws.bufferedAmount > 65536,     // 网络慢时，可以丢的就不发了
  });
  ws.on('message', (text) => { try { guest.heard(JSON.parse(String(text))); } catch { /* 不是游戏发来的 */ } });
  ws.on('close', () => guest.lost());
});

let round = 0;
room.on('said', (from, data) => {                // 有人按了开始
  if (data?.want !== 'begin' || room.round !== null) return;
  const sim = newSim(room.seats.map((s) => s.id));
  room.play<State, Act>({
    step: (inputs) => sim.step(inputs),
    save: () => sim.s,
    check: (a) => (Math.abs(a?.x) <= 1 ? { x: a.x } : null),
  }, { round: ++round, hz: 60 });
  room.say({ begin: round });
});
```

`play` 会自己按每秒 `hz` 步算规则，不用写循环。它返回一个 [`Match`](lan.md#大家玩同一局)，用 `tell` 说出声音和火花，用 `end` 结束这一局。

| 服务器的房间 | 做什么 |
|---|---|
| `enter(line)` | 来了一台设备。返回 `heard` 和 `lost`，收到消息和断开时调用 |
| `play(rules, { round, hz })` | 开始一局并一直算下去。规则和 `Match` 的一样，不用写 `read` |
| `seats`、`on('seats')` | 谁在。服务器自己不在里面 |
| `say(data, { to, fast })`、`on('said')` | 对玩家说话，`to` 可以是几个人的列表；听到玩家对所有人或对服务器说的话 |
| `code` | 告诉玩家的房间码，可以中途换 |
| `round` | 正在玩的局号，没在玩是 `null` |
| `lock`、`remove`、`close` | 关门、请人离开、整个结束 |

自己写循环时用 `steady(60, step)`，它不靠网页，按固定的速度调用 `step`，返回的函数用来停下。

## 玩家这边

<!-- given: declare const show: (text: string) => void, begin: (round: number) => void; -->
```ts
import { meetServer, Room } from 'syndroo/lan';

const room = await Room.join('STAR', { game: 'mygame', version: 1, meet: meetServer('ws://192.168.1.5:8080') });

if (room.served) show('谁都可以按开始');
room.say({ want: 'begin' }, { to: room.lead });      // 只说给服务器
room.on('said', (from, data) => { if (from === room.lead && data?.begin) begin(data.begin); });
```

- `room.served` 是真的时候，没有玩家是房主：`room.host` 一直是假，`room.lead` 是 -1。**“房主才能按开始”的游戏要改成谁都能按，再由服务器决定。**
- `begin` 里照常新建 `Match`，局号用服务器给的那个。`step` 和 `save` 只在房主上跑，所以这里不会被调用。
- 每秒的步数两边要一样。
- `meetServer` 会连到 `地址/房间码`，一台服务器可以开很多房间，由它看房间码决定交给哪一个。没有这个房间，就回答 `{ no: 'unknown' }`。
- 不用 WebSocket 也行：自己写一个 `Meet`，在 `join` 的结果里加上 `server: true`。
- 掉线重连和平时一样，两边都写 `back`。`handover` 在服务器上不起作用，因为没有房主可换。
- 语音平时在玩家之间直接传，不经过服务器，所以只有同一个网络里的人能互相听见。同一频道超过 8 人时改由服务器转发，见[语音](lan.md#语音)。`SharedMods` 要有一位玩家当房主，在服务器上还不能用。

## 很多人一局

服务器发局面的办法和玩家当房主时不一样，引擎自己会换，游戏不用改：

- 只发和预料的不同的地方。往前走的人继续走、倒计时继续减，都不占流量，站着不动的也不占。
- 大家收到的是同一份，只写一次。多一个人，只是多发一次。
- 玩家的操作不再重复发。超过 8 人时，几步合在一起发，和 `every` 一样多，操作会晚到几步。

你可以再做三件事：

- 在 `enter` 里写上 `text` 和 `bytes`，像上面那样。不写也能用，只是多占一些。
- 写 `every: 3`，每秒发 20 次局面。人越多越值得。
- 写 `grain`，说明每种数字多细就够了，例如 `grain: { x: 0.01, yaw: 0.01 }`。不写就保留三位小数。**服务器和玩家两边要写得一样。**

64 人的枪战（每秒 20 次局面，每人 45 项左右的数据）在一台云端机器上测：一局占一个核心的约两成，每个人每秒收约 25 KB。玩家是假的，和服务器在同一台机器上。

一个核心不够时，多开几个进程，每个房间固定在一个进程里。

## 要知道的

- **所有数据走一条不丢、不乱序的线路。** 丢了一个包，后面的要等它重发，网络不好时会顿一下。平时设备直连没有这个问题。
- 服务器关掉，这一局就没了，它不会存下来。
- 用 https 打开的网页不能连 `ws://` 的地址。局域网里的服务器自己把网页发出去最省事，例子就是这样做的，但 http 的网页用不了麦克风。
- 局域网里的人都能连上来。放到网上时，自己加上 `wss://`，并限制每个地址能连多少次。
- 接收和计算都在一个进程里。规则里出错会让整个程序停下，所有房间一起结束。

自动检查在同一台电脑上用真的 WebSocket 跑，样例在 Chrome 里玩过。真的 Wi-Fi、真手机和网上的服务器都还没有试过。

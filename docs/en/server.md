# A server

Usually whoever opens a room is the host, and that device plays and works out the rules at the same time. With a `ServerRoom` a program is only the server: it takes no seat, needs no page, and does not mind who closes the game. A computer at home and a machine on the internet use the same thing.

The server uses `syndroo/server`. The players keep `Room`, `Match`, `Chat` and `Voice` from `syndroo/lan`, with hardly a change.

For a whole example see `server.mjs` in [examples/duo](https://github.com/daiyanze/syndroo/tree/main/examples/duo): it runs on one computer, and phones on the same Wi-Fi open the address it prints and play together.

## On the server

The engine takes care of the room and the rules. How words get there and back is up to you: for each device that comes, hand its line to `enter`. This uses `ws` from npm; what comes with Bun works as well.

<!-- given: declare class WebSocketServer { constructor(o: { port: number }); on(e: 'connection', fn: (ws: { send(s: string | Uint8Array): void; close(): void; bufferedAmount: number; on(e: string, fn: (data: unknown) => void): void }) => void): void } type Act = { x: number }; type State = { players: { id: number; x: number }[] }; declare const newSim: (ids: number[]) => { s: State; step(i: Record<number, Act>): void }; -->
```ts
import { ServerRoom } from 'syndroo/server';

const room = new ServerRoom({ game: 'mygame', version: 1, seats: 4, code: 'STAR' });

new WebSocketServer({ port: 8080 }).on('connection', (ws) => {
  const guest = room.enter({
    send: (data) => ws.send(JSON.stringify(data)),
    text: (json) => ws.send(json),               // JSON already: written once, however many it is for
    bytes: (data) => ws.send(data),              // the state, as bytes
    close: () => ws.close(),
    behind: () => ws.bufferedAmount > 65536,     // on a slow network, what may get lost is not sent
  });
  ws.on('message', (text) => { try { guest.heard(JSON.parse(String(text))); } catch { /* not from the game */ } });
  ws.on('close', () => guest.lost());
});

let round = 0;
room.on('said', (from, data) => {                // somebody pressed begin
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

`play` runs the rules by itself, `hz` steps a second, so there is no loop to write. It returns a [`Match`](lan.md#playing-the-same-round): `tell` is for sounds and sparks, `end` ends the round.

| Of the room on a server | What it does |
|---|---|
| `enter(line)` | A device has come. Returns `heard` and `lost`, to be called when something comes in and when it is gone |
| `play(rules, { round, hz })` | Begins a round and keeps it going. The rules are those of a `Match`, without `read` |
| `seats`, `on('seats')` | Who is there. The server itself is not among them |
| `say(data, { to, fast })`, `on('said')` | Says something to the players, `to` may be a list of several; hears what they say to everybody or to the server |
| `code` | The code that players are told. It can change on the way |
| `round` | The number of the round that is on, or `null` |
| `lock`, `remove`, `close` | Shuts the door, asks somebody to leave, ends it all |

For a loop of your own there is `steady(60, step)`. It needs no page, calls `step` at an even speed, and returns what stops it.

## On the players' side

<!-- given: declare const show: (text: string) => void, begin: (round: number) => void; -->
```ts
import { meetServer, Room } from 'syndroo/lan';

const room = await Room.join('STAR', { game: 'mygame', version: 1, meet: meetServer('ws://192.168.1.5:8080') });

if (room.served) show('Anybody can begin');
room.say({ want: 'begin' }, { to: room.lead });      // only to the server
room.on('said', (from, data) => { if (from === room.lead && data?.begin) begin(data.begin); });
```

- While `room.served` is true, no player is the host: `room.host` stays false and `room.lead` is -1. **A game in which only the host can begin has to let anybody ask, and the server decides.**
- `begin` makes a `Match` as always, with the number that the server gave. `step` and `save` only run on a host, so they are not called here.
- Both sides need the same number of steps a second.
- `meetServer` connects to `address/code`. One server can have many rooms and picks one by the code. When there is none, it answers `{ no: 'unknown' }`.
- It need not be a WebSocket: write a `Meet` of your own and add `server: true` to what `join` gives back.
- Coming back after dropping out works as always, with `back` on both sides. `handover` does nothing on a server, as there is no host to follow.
- Voices go straight from player to player and not through the server, so only people on one network hear each other. With more than 8 in one channel the server passes them on, see [Talking](lan.md#talking). `SharedMods` needs a player who is the host and does not work on a server yet.

## Many in one round

A server sends the state in another way than a player who is the host. The engine changes over by itself, and the game stays as it is:

- Only what is not as expected is sent. Whoever walks on and a clock that runs down cost nothing, nor does what stands still.
- Everybody gets the same bytes, which are written once. One more player is only one more to send them to.
- Players no longer repeat what they did. With more than 8 of them several steps go together, as many as `every` says, so what they do arrives a few steps later.

There are three things you can do besides:

- Give `enter` a `text` and a `bytes`, as above. It works without them, and takes a little more.
- Write `every: 3` for 20 states a second. The more players, the more it helps.
- Write `grain` to say how fine each kind of number has to be, as in `grain: { x: 0.01, yaw: 0.01 }`. Without it three digits are kept. **The server and the players need the same.**

A shooter with 64 players (20 states a second, about 45 values for each of them) was measured on a machine in the cloud: a round takes about a fifth of one core, and each player gets about 25 KB a second. The players were made up and on the same machine as the server.

When one core is not enough, run several processes and keep each room in one of them.

## Good to know

- **Everything goes over one line that loses nothing and keeps its order.** When a packet is lost, the rest waits until it was sent again, so a bad network stutters. Devices that connect directly do not have this.
- When the server stops, the round is gone. It is not kept anywhere.
- A page opened over https cannot connect to a `ws://` address. In a local network it is easiest when the server also serves the page, as the example does, but a page over http cannot use the microphone.
- Everybody in the network can connect. On the internet, add `wss://` and limit how often one address may connect.
- It all happens in one process. An error in the rules stops the whole program, and with it every room.

The automatic tests use real WebSockets on one computer, and the example was played in Chrome. Real Wi-Fi, real phones and a server on the internet have not been tried yet.

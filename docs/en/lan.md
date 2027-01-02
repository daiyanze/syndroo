# Playing on one network

One device is the host, and the others on the same Wi-Fi connect straight to it. Nothing of the game goes through a server. Import it from `syndroo/lan`, so that games for one player stay as small as they are. For a computer that is only the server and does not play, see [A server](server.md).

::demo lan The host is on the left, a guest on the right. Click or drag on either side, and the player of that side goes there

The two players of this example share one page, but their connection is real. For a whole game see [examples/duo](https://github.com/daiyanze/syndroo/tree/main/examples/duo), with a room code, a QR code, a lobby, voice, chat and touch.

## Opening and joining a room

```ts
import { LanError, meet, Room } from 'syndroo/lan';

const about = {
  game: 'mygame', version: 1,           // others cannot come in
  seats: 4,                             // how many can play, with the host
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

The host reads out `room.code`, or shows a link as a QR code with `qr(link)`. That gives rows of true and false, and needs a light edge of four cells around it.

| Of a room | What it does |
|---|---|
| `seats`, `me` | Who is there, who is away and how many milliseconds there and back; the own seat, 0 for whoever opened the room |
| `host`, `lead` | Whether this device is the host; the seat of the host |
| `say(data, { to, fast })` | A message to everybody or to one seat. With `fast` it may get lost but never waits |
| `on('said', (from, data) => …)` | A message has come |
| `lock`, `remove`, `leave` | Close the door, send somebody away, leave. The first two are for the host |

A game that only wants to pass messages and keeps itself in step needs no more than this.

## Playing the same round

The rules run on the host alone. Guests send what they do in every step, get the state after every step and draw it at once. When the network itself takes no time, only the wait for the next frame is left: about 8 milliseconds on average at 60 frames, and half of that at 120.

<!-- given: import type { Room } from 'syndroo/lan'; import { Loop } from 'syndroo'; type Act = { x: number; jump: boolean }; type State = { players: { id: number; x: number; y: number; aim: number }[] }; declare const room: Room, sim: { s: State; step(i: Record<number, Act>): void }, loop: Loop, readKeys: () => Act, playSound: (e: string) => void, draw: (s: State | null) => void; -->
```ts
import { Match } from 'syndroo/lan';

const match = new Match<State, Act>(room, {
  read: () => readKeys(),                    // every device: what its player does in this step
  step: (inputs) => sim.step(inputs),        // the host only: what everybody does, by seat
  save: () => sim.s,                         // the host only: all that is needed to draw
  told: (e) => playSound(e),                 // every device: something happened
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

- **Do write `check`.** Guests can send anything. Let through what the rules can take and return `null` for the rest.
- When an input is late, the last one goes on. `hold` takes out what must count only once, such as a jump.
- Numbers in `glide` move smoothly from one state to the next, and those in `turn` are angles that go the short way round. A change of more than `leap` is a jump.
- Until the next state is there, numbers in `glide` and `turn` go on as fast as before, for 4 steps at most, and then glide to where they should be. After a sudden turn that may show as a slight bounce.
- With very many things and a busy network, `every: 2` or `3` sends the state less often and shows it later. A Wi-Fi that is crowded for a while needs nothing from you, see [When the Wi-Fi is crowded](#when-the-wi-fi-is-crowded).
- The state is [plain data](rules.md#one-convention) without `NaN` or infinity, and numbers keep three decimals. Give things in lists an `id`, so that they are matched.
- Sounds and sparks are not in the state. The host says `match.tell(e)`, and `told` runs on a guest when its picture gets there.
- The door closes when a round begins. With `late: true` others may still come in.
- For another round call `match.end()`, then make a new `Match` on every device with the same new number as its last argument.

### When the Wi-Fi is crowded

With many players, what runs out first is how many messages a second the Wi-Fi can carry. Once it is full they wait in line, and the picture gets later and later. When the host finds that everybody's answers take longer, all go from 60 messages a second to 30 together, and back again when there is room. The game has to do nothing, and no input is lost.

- Otherwise all is as before, with a message in every step. Up to four players never send less.
- While less is sent the picture is about 30 milliseconds late, but it does not get later and later. `match.slowed` is `true` then, so a game can suggest a 5 GHz Wi-Fi, or a cable for the host.
- After about 5 seconds without a crowd it tries to go back. If that was too early it sends less again at once, and waits twice as long the next time, a minute at most.
- With far too many players even 30 is too much, and only fewer players help.
- `crowd: false` turns it off. To change what counts as crowded, give the numbers that differ, such as `crowd: { late: 6 }`. Only those of the host count. `CROWD` has all of them and says what they mean.

The numbers come from a made-up Wi-Fi. Nobody has tried them with a room full of real phones yet.

### The own player moves at once

By default guests see themselves move only when the host has answered. With `own`, for games of action, the own player moves at once and glides to where the host has it when the answer is there. Billiards or cards do not need it, and without it all stays as it was.

<!-- given: import type { Rules } from 'syndroo/lan'; type Act = { x: number }; type Player = { id: number; x: number; vx: number }; type State = { players: Player[] }; declare const sim: { s: State }, readKeys: () => Act; -->
```ts
// One step of one player. The rules of the host and the guess of a guest are the same function.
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
    of: (s, me) => s.players.find((p) => p.id === me),   // which one in the state is me
    move: walk,                                          // gets the newest state as well, for walls
  },
};
```

- `move` may only change that one object, and it runs several times for the same input. Keep sounds and chance out of it.
- All that it needs has to be in the state, such as speed or the time until the next dash. Otherwise it goes wrong, and the player is gently pulled back.
- Only the own player goes ahead. Points, hits, things picked up and `told` still wait for the host.
- After about half a second without an answer from the host, the own player waits, too.

When the host looks at another tab or locks the phone, the browser stops the game, and `match.waiting` becomes true for the guests. When the host leaves, the round is over, unless there is `handover`, see below.

### Another host when the first is gone

With `handover: true` one of the guests takes over when the host leaves, drops out or looks at something else for too long, and the round goes on.

<!-- given: import { Rng } from 'syndroo'; import type { Meet, Rules } from 'syndroo/lan'; import { Match, Room } from 'syndroo/lan'; type Act = { x: number }; type State = { players: { id: number; x: number }[]; chance: number }; declare const lobby: Meet, rules: Rules<State, Act>, newSim: () => { s: State; rng: Rng }, show: (text: string) => void; let sim: { s: State; rng: Rng }; -->
```ts
const room = await Room.open({ game: 'mygame', version: 1, meet: lobby, handover: true });

const match = new Match<State, Act>(room, {
  ...rules,
  save: () => ({ ...sim.s, chance: sim.rng.state }),   // where chance stands is needed, too
  load: (s) => {                                       // the new host only: go on from this state
    sim = newSim();
    if (s) { sim.s = s; sim.rng.state = s.chance; }    // null: nothing had come yet, so begin anew
  },
});
room.on('host', (id) => show(id === room.me ? 'You are the host now' : `Player ${id} is the host`));
```

- **All that the rules need has to be in `save`**, timers and chance as well, or it is lost with the host. A match without `load` ends with its host, as before.
- Seats stay the same, but the host need not be 0 and may change. Ask `room.host` and `room.lead`.
- When the host leaves or closes the page, somebody follows almost at once. After silence, or when the host looks at something else or locks the phone, it takes 5 seconds. Before a round, silence has to last 15 seconds, and looking away does not count.
- The lowest seat follows whose player is not looking at something else. It takes over the door and the code as well.
- A host who is back within 15 seconds still has the seat and plays on as a guest. After that there is no way in, and `ended` says so, unless there is `back`, see below.
- No two hosts ever lead the same people. With three or more, a device that alone lost the network gets `ended` and does not become a host. With two, nobody can tell whose line broke, so both may play on alone, and become one round again only if they connect within 15 seconds. With `back` that does not happen.
- Guests are connected to each other beforehand, so none of this needs the meeting service. If two of them cannot reach each other, one has to leave when the host changes.
- What is said with `say` or `tell` just then may get lost, and the last few steps may be played again.
- Everybody in the room has to be trusted: a game that was tampered with can make itself the host.

### Coming back after dropping out

With `back: 60` the seat of somebody who dropped out is kept for 60 seconds. The device comes back by itself, and so does a page that was loaded anew, into the same seat with the same score.

<!-- given: import type { Meet } from 'syndroo/lan'; import { Room } from 'syndroo/lan'; declare const lobby: Meet, enter: (room: Room) => void, begin: (round: number) => void, show: (text: string) => void; -->
```ts
const about = { game: 'mygame', version: 1, meet: lobby, handover: true, back: 60 };

function listen(room: Room) {
  room.on('seats', (all) => { for (const s of all) if (s.gone) show(`Player ${s.id} is reconnecting`); });
  room.on('link', (up) => {                  // this device dropped out, or is back
    show(up ? 'Connected again' : 'Trying to come back');
    if (up && room.round !== null) begin(room.round);   // the same number as before needs no new Match
  });
}

// The page was just opened: back to the room it was in, if there was one.
if (Room.before(about)) {
  const room = await Room.back(about);       // throws a LanError if there is no way back
  listen(room);
  enter(room);
  if (room.round !== null) begin(room.round);           // they are playing: make a Match with this number
}
```

| For coming back | What it does |
|---|---|
| `gone` in `seats` | This player dropped out, and the seat is kept |
| `linked`, `on('link')` | Whether this device is connected; it dropped out or is back |
| `round` | The number of the match that is on, or `null` |
| `Room.before(about)` | The code of the room this page was just in, or `''` |
| `Room.back(about)` | Goes back to it, trying for 20 seconds at most. A `why` of `closed` means that the seat is not kept any more |

- Whoever dropped out has no input, but the rules should leave that player in. A game that takes players out by `seats` should wait until the seat is really gone.
- A seat is free at once when its player leaves with `leave`. A page that is closed looks just like one that is loaded anew, so that seat is kept. The host can give a seat free earlier with `remove(id)`.
- When the time is up, the device that dropped out gets `ended` with `lost`.
- The way back goes by the meeting service, so the code stays taken during a round. Nobody new comes in by it. A device that lost the local network but still has the internet tries until the time is up.
- **It is best together with `handover`.** When the host drops out, somebody else takes over, and the old host comes back as a guest. With only two, the other one first asks whether the host is still there and takes over only if not: about 6 seconds after a crash, about 10 when the host is offline. Should there be two hosts after all, they become one round again once they are connected, and the one who took over last counts.
- Without `handover` the round is over when the host loads the page anew. A host whose network is gone for a while does no harm, because the guests wait.
- When everybody is offline at once, the round goes on too: whoever is back first is the host, and the others come back to it.
- The voice connects again by itself, but after loading the page anew the microphone has to be opened again. The chat brings what was missed in the last 30 seconds; a page that was loaded anew has lost the lines from before.
- What proves whose seat it is stays in the browser of that device. With `handover` every device in the room knows it for all seats, because any of them may become the host.

## Talking

People in one room can talk. Every device makes a `Voice`, and the sound goes straight from one to the other, mostly without a server. Games that make none do not carry the code.

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, button: HTMLButtonElement, show: (text: string) => void; -->
```ts
import { MicError, Voice } from 'syndroo/lan';

const voice = new Voice(room, 'all');        // in the channel all, hearing the others at once

button.onclick = async () => {
  try { await voice.open(); }                // the browser asks the player, so call it from a press
  catch (e) { if (e instanceof MicError) show(e.why); }
};
voice.on('change', () => {                   // somebody talks, mutes, changes channel, comes or goes
  show(voice.speakers.filter((s) => s.talking).map((s) => s.id).join());
});
```

| Of a voice | What it does |
|---|---|
| `channel` | Where this player is. Set another name to go there, or `''` for nowhere. Only those in the same channel hear each other |
| `muted`, `gain` | Mutes the microphone; how loud the own voice is sent, from 0 to 2, where 1 is as it is |
| `deaf`, `volume` | Hears nobody; how loud all the others are together, from 0 to 2 |
| `adjust(id, { volume, muted })` | One player alone, only on this device. That player does not learn of it |
| `adjust(id, { beside })` | The player says whether somebody is in the same room, `true` or `false`, and both devices go by it. `null` leaves it to the engine again |
| `chime` | Set to `false`, the tune described below is not played. It is by itself |
| `doubled` | For players with headphones. Set to `true`, those in the same room are played as well, and nobody gets softer while this player talks. See below for why that is not so by itself |
| `speakers`, `talking` | The channel of each of the others, whether the microphone is on and whether they are talking; whether this player is |
| `mics()`, `open(id)` | Lists the microphones; changes to one of them |
| `shut`, `close` | Closes the microphone but goes on listening; leaves the talk. Leaving the room does that by itself |

- **Push to talk**: begin with `muted = true`, set it to `false` when the key goes down and back when it comes up.
- **Only the own team**: give each team a channel of its own, see [Teams](teams.md#only-the-own-team-hears-you).
- **Channels really are apart**: sound is only sent to devices in the same channel, and not even the host gets that of another. But everybody names their own channel, so a game that was tampered with can name that of the other team.
- **Echo**: echo cancellation, noise suppression and automatic gain are on. They are those of the browser. The others are played by an audio element, because only that is sure to be taken out of the microphone again. When the volume of all and that of one player together are more than 1, or on an iPhone anything but 0 and 1, they are played in another way, which may echo from a loudspeaker and is a little later. While a player talks, the others are half as loud, because the echo cancellation of phones often leaves something behind.
- **In the same room**: when two phones are close, the microphone of one hears the loudspeaker of the other, and everything said comes back again and again. No browser can take that away. So the engine has to find out who is right there. It plays them no more, and `beside` is `true` for them in `speakers`. There are three ways:
  - Opening the microphone while that of somebody else is open plays a tune of about half a second. Whoever hears it in the microphone knows that the two are in one room. Those in the channel do not hear each other for somewhat more than a second then, so that the tune cannot come over the network.
  - If it was not heard, the microphone is compared with what is said over the network, and a second or two of talking may show it. Real phones change what the microphone hears, so this is not sure.
  - If neither did, the player says so: `voice.adjust(id, { beside: true })`. Give everybody in your list such a button.
- **Somebody who was found by the tune and walks away** is not noticed. Open the microphone again, or set `beside: false`. A phone with its sound off cannot play the tune, so there the button has to do.
- With two in one room and a third elsewhere, the third may still hear an echo. Headphones help.
- **Many who talk together**: on a [server](server.md) with more than 8 in one channel, everybody sends their voice to the server once, and it passes it on to those in the channel. Up to 6 are heard at once. The engine changes over by itself, and the game stays as it is. Voices come about 0.2 seconds late, people in the same room are no longer found out, and an echo is more likely, so headphones help. In an older browser without `AudioEncoder` or `AudioDecoder` one is not heard then, or hears nobody. A page with a CSP has to allow scripts from `blob:`.
- Otherwise everybody is connected to everybody else in the channel, so the more there are, the more a phone has to do. With up to three in a channel, sound is sent in shorter bits and comes about 20 ms sooner. With more it is not, so as not to crowd the Wi-Fi.
- The microphone needs a page opened over https, or `localhost`. A game in an `iframe` needs `allow="microphone"` on it.
- While the microphone is open, an iPhone may turn down the other sounds of the game.

`why` of a `MicError` tells why the microphone stays closed. That player can still listen and play.

| `why` | Meaning |
|---|---|
| `denied` | The player, the browser or the system does not allow it |
| `none` | There is no microphone |
| `busy` | There is one, but it cannot be used now. Another program may have it |
| `unsupported` | The browser cannot do it, or the page was not opened over https |

## Writing

People in one room can write to each other, to everybody or only to their own channel. Every device makes a `Chat`, and the lines go the same way as the game does, over no server. The engine only sends and receives them; how they look is up to the game.

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, list: HTMLElement, show: (text: string) => void; -->
```ts
import { Chat } from 'syndroo/lan';

const chat = new Chat(room, {                // make it on entering; earlier lines do not come
  channel: 'red',
  quick: { gather: 'Gather here', wait: 'Wait for me' },   // everybody reads these in their own language
});

chat.on('line', (line) => {                  // a new one, the own ones too
  const p = document.createElement('p');
  p.textContent = `${line.from}: ${line.text}`;   // never innerHTML
  list.append(p);
});
if (chat.say('Hello') === 'soon') show('Too many at once');
chat.say('Go left', { channel: true });      // only to those in the same channel
chat.quick('gather');
```

| Of a chat | What it does |
|---|---|
| `say(text, { channel })`, `quick(name, { channel })` | Says a line; says one of the quick ones |
| `lines` | What was said in this room so far, the last 100 at most |
| `channel` | Where this player is, `''` for nowhere. It is apart from that of the voice; to keep them the same, set both |
| `mute(id, on)`, `muted(id)` | Blocks one player and takes away the lines that are there. Only on this device, and that player does not learn of it |
| `on('line')`, `on('change')` | A new line came; the lines, the channel or who is blocked changed |
| `close` | Leaves the chat. Leaving the room does that by itself |

`say` and `quick` tell what became of it: `ok` it was sent, `empty` there was nothing in it, `soon` too many in a short time, `nowhere` this player is in no channel, `over` the room has ended.

- **Show it with `textContent`.** Others can send anything, and as HTML it could take over the page.
- A line has 120 letters at most, and line breaks become spaces. Five can go at once, then one every 1.5 seconds. A game that was tampered with and floods the others is cut off by those who receive it.
- With `handover` nothing is lost when the host goes: what is said in those seconds arrives once the new host is there, and only once.
- A line for a channel only goes to those in it, but by way of the host's device. A host with a game that was tampered with could read it. That is different from the voice.
- Nothing is kept once the page is closed. The engine does not filter bad language.

For the line to type in there is [`Typing`](controls.md#typing), which takes care of the Enter key, input methods and the keyboard of a phone.

## Finding each other

A browser cannot look for devices nearby, so a small service, also used to come back after dropping out, passes on what they need to connect. Its source is in [services/meet](https://github.com/daiyanze/syndroo/tree/main/services/meet) and it runs on the free plan of Cloudflare. Please deploy your own. It never sees the game and keeps nothing.

While you work on a game, `meetTabs()` in place of `meet(…)` connects tabs of one browser without any service. For another way altogether, write a `Meet` of your own.

In a program for the computer or a phone app, the game can also list the rooms that are open on the same Wi-Fi. See [Rooms nearby](nearby.md).

## Mods

The host picks mods and the others get the same ones once they agree, or everybody brings their own. See [Mods with friends](mods.md).

## Only on one network

The engine uses no servers that relay or find a way between networks, and it throws public addresses away. Devices on different networks cannot connect.

Some rounds should not be shared, for instance because of content that belongs to one device. Put the reason into `about.solo`, and no room can be opened or joined. If that happens during a round, call `leave` first.

## When it does not connect

`why` of a `LanError` tells the reason. How to put it to the player is up to the game.

| `why` | Meaning |
|---|---|
| `solo` | The game said that this round cannot be shared; the reason is in `message` |
| `unknown`, `full`, `closed` | No such room, no seat left, or the round has begun |
| `game`, `version` | The room plays another game or another version |
| `offline` | The service does not answer |
| `blocked`, `hostblocked` | The own browser, or that of the host, may not reach the local network |
| `unreachable` | The other device cannot be reached, after about 20 seconds at most |
| `unsupported` | The browser cannot do it |

The most common one is `unreachable`: another Wi-Fi, a VPN, or the Wi-Fi of a hotel, school or mall that keeps devices apart.

Most of the automatic tests only run in Chrome. In Safari and in simulated phones, only two players who connect and play have been tried. Talking was tried on two real Android phones, which showed an echo and a delay. After a first change there was still an echo when they were close, so the tune and the button for `beside` were added. Those have not been tried on real phones yet.

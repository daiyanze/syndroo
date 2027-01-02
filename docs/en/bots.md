# Computer players

The engine gives computer players eyes, ears, a memory and hands, and helps them round walls and past each other. Whether they attack or hide once they see you is up to your game.

::demo bots You are the green dot: walk with WASD, the arrows or by pressing somewhere. Yellow is what the guards can see, a cross is where one believes you to be. Try hiding behind a wall

It is best to let them play as people do: they too only hand in what they press, and the rules do not know who is a computer. Then they cannot cheat, and can take over at once when a friend leaves.

## One guard

<!-- given: interface Body { id: number; x: number; y: number; r: number } declare const me: Body, foes: Body[], tick: number; declare function wall(a: Body, b: Body): boolean; declare function shoot(yaw: number): void; declare function walkTo(x: number, y: number): void; declare function patrol(): void; -->
```ts
import { Rng, fade, hunch, lookOut, newMind, notice, reacts, remember, steady, turnTo, wits } from 'syndroo';

const rng = new Rng(1), DT = 1 / 60;
const skill = { ...wits(0.5), far: 300 };    // 0 easy, 0.5 fair, 1 hard; how far they see is up to you
const mind = newMind();                      // what it keeps in mind, all plain data that can be saved
const eyes = { clear: (a: Body, b: Body) => !wall(a, b) };

// Once a step
fade(mind, DT);                              // memories fade
if ((tick + me.id) % 6 === 0) {              // looking costs most, and ten times a second will do
  const foe = lookOut(mind, skill, me, foes, eyes);
  notice(mind, skill, rng, foe ? foe.id : -1);
}
const foe = foes.find((f) => f.id === mind.foe);
if (foe) {
  steady(mind, skill, rng, DT);              // the longer it looks, the better it aims
  remember(mind, foe.x, foe.y, 3);           // for 3 seconds it knows that they were here
  const to = Math.atan2(foe.y - me.y, foe.x - me.x) + mind.ex;
  mind.yaw = turnTo(mind.yaw, to, skill.turn * DT, 0.2);
  if (reacts(mind, skill)) shoot(mind.yaw);  // only once it has reacted
} else {
  const guess = hunch(mind);                 // where it believes them to be, null once forgotten
  if (guess) walkTo(...guess); else patrol();
}
```

How hard it is only changes a few numbers in `skill`, so there is no second way of playing to write:

| Number | Meaning |
|---|---|
| `react` | Seconds from seeing somebody to acting |
| `err` | How far off the aim is at first, in radians |
| `turn` | How far it turns in a second at most, in radians |
| `view` | How wide it sees to each side, in radians |
| `far` | How far it sees, in the units of your game |

- `lookOut` checks distance and direction first and asks `clear` last, because looking for walls costs most. It does not switch to and fro between two who are about as near.
- The last two numbers of `notice` are how much of the reaction is done already (0 to 1; somebody who waits at a door may get 0.5) and how far off the first aim is.
- `hear(mind, rng, x, y, 2, 2.5)` is a sound: it only knows roughly where, up to 2 off each way, for 2.5 seconds. Whether it is near enough to hear it is for you to check first.
- `thinks(mind, 30, rng)` says `true` about every 30 steps, for making a new plan now and then. `newMind(0, number)` keeps many from thinking in the same step.
- Angles may start from any direction as long as it is always the same. In a world that is not `x` and `y`, write `far` and `toward` into `eyes`.
- All chance comes from the `Rng` you give, so with the same seed they always do the same.

When playing together only the host thinks for them. Put `mind` and `rng.state` into `save`, and a new host goes on thinking where the last one stopped.

## Walking

How to get round walls, past mud and onto crates is in [Grid](grid.md), under finding the way. What follows needs no map.

<!-- given: interface Body { x: number; y: number; r: number } declare const me: Body, mates: Body[], foe: Body & { vx: number; vy: number }, want: { x: number; y: number }, tick: number; declare const mind: import('syndroo').Mind; declare function aim(x: number, y: number): void; declare function stepAside(): void; -->
```ts
import { among, intercept, stuck } from 'syndroo';

const go = among(me, want.x, want.y, mates, 10);   // that way, but not into a friend, with 10 to spare
me.x += go.x * 2;
me.y += go.y * 2;

const hit = intercept(me.x, me.y, 400, foe, foe.vx, foe.vy);   // a shot flies 400 a second: where to aim
if (hit) aim(hit.x, hit.y);

if (tick % 30 === 0 && stuck(mind, me.x, me.y, 4) > 1) stepAside();   // hardly moved for over a second
```

- The direction for `among` has a length of at most 1, and so has the answer. Two who meet head on give way to the same side. It knows no walls, so use `moveRound` or `grid.push` afterwards.
- `intercept` is also for cutting somebody off: give it the speed of whoever gives chase. It is `null` where that is hopeless.

## Seeing what they think

When one walks oddly, first draw what it sees and where it wants to go.

<!-- given: import type { Mind, Way, Wits } from 'syndroo'; import { Grid } from 'syndroo'; declare const g: CanvasRenderingContext2D, mind: Mind, skill: Wits, me: { x: number; y: number }, grid: Grid, way: Way; -->
```ts
import { showMind, showWay } from 'syndroo';

showWay(g, grid, way);                                          // how far each cell is: near is yellow, far is blue
showMind(g, mind, me, { w: skill, walls: grid, text: 'hunts' });   // what it sees, aims at and remembers
```

Set the canvas to the units of the world first, as for everything else. A 3D game can use a small canvas in a corner, with `z` for `y`, and `turn: -Math.PI / 2` where angle 0 is up. This is for whoever makes the game. It takes time to draw, and players would use it to peek, so leave it off in what you release.

## Long thinking, as in chess

When a move takes seconds, think in a thread of its own, and the picture goes on.

<!-- given: interface Board { cells: number[]; turn: number } declare const board: Board; declare function play(move: number): void; declare function best(b: Board, work: number): number; declare const source: string; -->
```ts
import { Thinker } from 'syndroo';

const thinker = new Thinker<Board, number>(source, (b) => best(b, 0.1));   // where there are no threads, think less, on the page
thinker.ask(board, (move) => play(move));
thinker.busy;      // still thinking
thinker.stop();    // never mind, such as when a move is taken back
thinker.apart;     // it has a thread of its own; false where it has to think on the page
```

`source` is the whole script that runs in the thread. Build it into a file of its own with your bundler and read that in as text. It needs only one line:

<!-- given: interface Board { cells: number[]; turn: number } declare function best(b: Board, work: number): number; -->
```ts
import { thinksFor } from 'syndroo';

thinksFor((b: Board) => best(b, 1));
```

- Limit it by how much it has looked at, not by the clock, so that the same position always has the same answer.
- Asking again drops the question before, which is then never answered.
- Some pages allow no threads. Then it uses the second argument by itself, and the picture stands still meanwhile.
- How to find a good move is for you to write. The engine has no search for board games.

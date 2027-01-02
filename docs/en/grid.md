# Grid

A `Grid` is ground made of cells, each with a height. It answers three sorts of questions: where one can stand, what one can see, and which way to go.

::demo grid Press or drag on the picture to build and break walls. The yellow dots find their way round

x goes right, z towards the camera and y up, and one cell is one unit. In a flat game seen from above, take z for what is usually y.

## Making the map

```ts
import { Grid } from 'syndroo';

const grid = new Grid(40, 24);
grid.fill(10, 5, 1, 8, 2);        // from (10, 5), 1 wide and 8 deep, 2 high
grid.set(20, 12, 0.5);            // a low crate
grid.set(21, 12, Infinity);       // nobody ever gets up there
grid.over(20.7, 12.3);            // how high it is at that place: 0.5
```

Cells may change at any time, for instance when a wall is blown up. Beyond the edge everything is `Infinity`.

## Standing and bumping

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); -->
```ts
const me = { x: 3.5, z: 4.2 }, feet = 0;
grid.push(me, 0.3, feet);                    // pushes a body of radius 0.3 out of cells higher than its feet
const ground = grid.floor(me.x, me.z, 0.3, feet);   // the highest ground it can stand on there
```

A cell more than 0.05 above the feet is a wall. So once somebody has jumped onto a crate, their feet are higher and it is no longer in their way.

## Seeing and shooting

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); -->
```ts
const far = grid.cast(2, 1.5, 3, 1, 0, 0, 30);          // from (2, 1.5, 3) to the right, how far until it hits, 30 at most
const seen = grid.clear(2, 1.5, 3, 8, 1.5, 6);          // whether nothing stands between two places
```

The direction must have length 1. Height counts, so one can see over a low wall and shoot into the ground.

## Finding the way

The work is done once for a goal, and then everybody can use it. That is why the 26 in the example above cost next to nothing.

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); declare const crowd: { x: number; z: number }[]; -->
```ts
const way = grid.way(7, 6);           // the way to (7, 6)
grid.work(400);                       // at most 400 cells in each step
for (const p of crowd) {
  const to = grid.next(way, p.x, p.z);   // where to head for, null if unknown or if there is no way
}
```

- Only `work` does the work, and always the same share in every step, so every machine gets the same result. Without a number `work()` does all of it at once, which suits the start of a level.
- When a wall changes, the ways are worked out anew by themselves. Until that is done the old one is used, so nobody stops.
- `way.done` tells whether it has been worked out once. `way.far[z * grid.w + x]` is how far it is to the goal in fifths of a cell, and `NO_WAY` means one cannot get there.
- It goes in eight directions and never squeezes through between two corners.
- It keeps off every cell higher than 0, unless you say that they jump, see below.
- It remembers 96 goals and then forgets the one not used for longest. The third argument of the constructor changes that.

## Mud, jumps and ladders

```ts
import { Grid } from 'syndroo';

const grid = new Grid(40, 24, { jump: 1, effort: 2 });   // they get onto crates 1 high, and a jump is worth 2 cells of walking
grid.cost(8, 4, 3, 5, 2);                 // from (8, 4), 5 wide and 2 deep, is mud: a cell counts as three
const gone = grid.link(12, 9, 15, 9, 4);  // one gets from (12, 9) to (15, 9), such as over a ditch, worth 4 cells
gone();                                   // the bridge is down
```

<!-- given: import { Grid } from 'syndroo'; const grid = new Grid(9, 9); declare const me: { x: number; z: number }; declare function walk(x: number, z: number): void; declare function jump(x: number, z: number): void; -->
```ts
const way = grid.way(7, 6);
grid.work(400);
const leg = grid.leg(way, me.x, me.z);    // as next, and it says how to get there
if (leg?.how === 'walk') walk(leg.x, leg.z);
else if (leg) jump(leg.x, leg.z);         // 'jump' is a jump up, 'link' is what you linked
```

- It only chooses the way. Being slow in mud, jumping and climbing are up to your game.
- `leg` only tells of a jump once somebody stands on the cell where it begins. Until then it is the way to that cell. Down from somewhere high is `'walk'`.
- `cost` takes whole numbers from 1 to 20, and 1 is as usual again. It also suits dangerous places, such as a corner that the others watch.
- A `link` leads one way only. Link twice for both.
- With mud about, do not ask `straight` first whether one can walk straight there. It only knows walls and would lead through the middle of it.
- `new Grid(w, h, { aslant: false })` only goes up, down, left and right.
- `grid.flee(way, x, z)` is the other way round: `way` leads to whoever is after you, and it says where to run, never into a dead end in sight.

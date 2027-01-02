# 3D worlds

The 3D part is imported by itself, so a flat game does not carry it:

```ts
import { Blocks, Shapes, Stage } from 'syndroo/solid';
```

::demo solid The button at the lower left switches between a raised view and a pair of eyes

Underneath is three.js 0.188, and nothing of it shows in the API. So you need not learn it, and it can be replaced one day. The price is that you cannot reach its objects, and there are no shaders or model files. It suits worlds made of boxes, pixel pictures and standing cards.

x goes right, z towards the camera and y up, the same as in [Grid](grid.md), so a map of cells can be drawn in 3D as it is.

## Stage

The scene, its light, its haze and its camera. A game has one.

```ts
import { Stage } from 'syndroo/solid';

const canvas = document.querySelector('canvas')!;
let stage: Stage;
try {
  stage = new Stage(canvas);
} catch (e) {
  document.body.textContent = 'This browser cannot show 3D.';   // there is no WebGL
  throw e;
}
stage.resize(innerWidth, innerHeight);
stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 20 });
stage.air('#8fa3d9', ['#8fa3d9', 20, 60]);   // the sky, and haze from 20 to 60

// for each picture, one of the two cameras (haze is for the second)
stage.lookDown({ x: 0, z: 0, tall: 10 });                          // from above at a slant, without perspective
stage.look({ x: 0, y: 1.6, z: 5, yaw: 0, pitch: 0, fov: 70 });     // somebody's eyes
stage.render();
```

- A `yaw` of 0 looks along -z, up the map, and more turns right. More `pitch` looks up.
- The raised camera is 60 units away from what it looks at, so haze would cover everything. With `lookDown`, leave the haze out or let it begin beyond 60.
- `under(px, py)` finds the ground under a point of the screen, for `lookDown` only. `spot(x, y, z)` goes the other way, for names and health bars. For an arrow to what is out of sight there is `toward(x, y, z)`, see [atEdge](hud.md#atedge).
- Call `ease(milliseconds)` for every picture, and it is drawn less sharp when it gets slow, and sharp again when it can be, never above the `sharp` you have set. Where that does not help, all is as it was; the rules are under [Less sharp rather than slow](rules.md#less-sharp-rather-than-slow).
- `cost` tells how many calls and triangles the last picture took.
- Names, crosshairs and scores go on a 2D canvas on top.

## WebGL or WebGPU

There are both, and you choose. `new Stage(canvas)` draws with WebGL and `await openWebGPU(canvas)` with WebGPU. Either gives you a `Stage`, and everything after that is written the same:

```ts
import { Stage } from 'syndroo/solid';
import { openWebGPU } from 'syndroo/solid/webgpu';

const canvas = document.querySelector('canvas')!;
// WebGPU, or WebGL where the browser has none
const stage = await openWebGPU(canvas).catch(() => new Stage(canvas));
console.log(stage.api);   // 'webgpu' or 'webgl'
```

::demo gpu The buttons at the lower left draw the same picture anew with the other one

| | WebGL | WebGPU |
|---|---|---|
| How to make it | `new Stage(canvas)`, ready at once | `await openWebGPU(canvas)`, takes a moment |
| Browsers | Nearly all | Newer ones only, and the page must be on https or localhost |
| Size of the game | Smaller | Carries the WebGPU part of three.js as well, about 180 kB compressed |
| Where it is missing | Throws, and all you can do is tell the player | Throws, and the same canvas still takes WebGL |

- When in doubt, take WebGL. WebGPU is not always faster: where shadows or too many pixels make a picture slow, there is just as much to draw with either. Compare them on the devices you care about.
- Both look the same, but for single pixels at the rims of things and of shadows.
- A canvas that was drawn on with one can not change to the other. To let players switch, load the page anew or take a new canvas.
- The code for WebGPU is only packed into your game when you import `syndroo/solid/webgpu`.

## Low delay

```ts
import { Stage } from 'syndroo/solid';

const canvas = document.querySelector('canvas')!;
const stage = new Stage(canvas, [30, 21], 4096, { lowDelay: true });   // the two in the middle are the usual slant and shadows
```

The picture goes to the screen without waiting for the page. Which browsers have it and what may go wrong is as with [a flat canvas with low delay](draw.md#a-canvas-with-low-delay). It is for WebGL only: `openWebGPU` does not take it, as WebGPU has nothing like it.

## Putting things in

| Part | What it is for | How |
|---|---|---|
| `Shapes` | Boxes and faces that stand still, such as the whole map, or one thing that moves as a whole | Add them, then `weld` them into one |
| `Blocks` | A crowd of plain boxes or balls that move: bits, tracers, smoke. After `frame` they belong to one thing that turns and tilts as a whole, such as a car | Put anew for every picture |
| `Copies` | A crowd of one built thing: trees, wheels, ships | Add boxes and faces and `weld` them once, then put anew for every picture |
| `Balls` | Smooth balls that roll, each wrapped in a picture: numbers, stripes, patches | Pictures at the start, then `at` and `roll` for every picture |
| `Cards` | A crowd of flat pictures: people who stand, rings on the ground, marks that face the camera | Put anew for every picture |
| `Reliefs` | Pixel pictures grown thick, such as weapons | Put anew, and `hold` shows one in the player's hands |
| `Sheet` | One large picture on the ground, which `drape` lays over hills | `changed` after you paint on its canvas |
| `Sea` | Water out to the horizon, and a sky with clouds. WebGL only | `flow` for every picture |
| `Atlas` | Many small pictures on a large one, for `Shapes` and `Cards` | Filled at the start |

To put things anew, call `begin`, then `put` for each, then `end`:

<!-- given: import { Atlas, Cards } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, people: { x: number; z: number; hurt: boolean }[], picture: HTMLCanvasElement; -->
```ts
const atlas = new Atlas(1024, 1024, true, 8);        // true for pixel art, 8 is the gap between pictures
const spot = atlas.add(picture);
const crowd = new Cards(stage, atlas, 64, 'stand');  // up to 64 that stand

// for each picture
crowd.begin();
for (const p of people) crowd.put({ x: p.x, y: 0, z: p.z, w: 1, h: 1.6, spot, flash: p.hurt ? 1 : 0 });
crowd.end();
```

Balls that roll go like this. The picture is twice as wide as it is high and wraps around once. `roll` takes the spin around the same three axes, x, y and z:

<!-- given: import { Balls } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, skin: HTMLCanvasElement, dt: number; let x = 0; -->
```ts
const balls = new Balls(stage, 0.5, [skin]);   // a radius of 0.5, one ball for each picture

// for each picture: rolling to the right at 2 units a second
x += 2 * dt;
balls.at(0, x, 0.5, 0);
balls.roll(0, 0, 0, -2 / 0.5, dt);
```

A `Shapes` that moves as a whole, such as a cue or a barrel, is moved with `at` and pointed with `aim`. Build it so that it lies towards -z.

## Building a model

A model needs no file. It is a function that is given a `Shapes` or a `Copies` and adds parts to it. The source of a tree, a street lamp, a crate and a car is below, to be copied and given other colours and sizes.

::demo models A street built from parts. The button at the lower left builds another one

| Part | What it is for | How |
|---|---|---|
| `block` | Boxes, by their middle | `block(x, y, z, width, height, length, colour)` |
| `tube` | Cylinders, cones and discs that point anywhere | `tube(from, to, radius, colour, { tip: radius at the other end })`, and `tip: 0` is a cone |
| `slope` | A slanted face of three or four corners | `slope([corner, corner, corner, corner], colour)` finds out which way it looks |
| `box` | Boxes, by their lower left corner at the back | Each side is given by itself, which suits maps of cells |
| `group` | Places, turns and sizes many parts as one | `group({ x, z, yaw, size }, () => { … })` |

A street lamp takes three parts. What shines is welded by itself, so there are two `Shapes`:

<!-- given: import type { Stage } from 'syndroo/solid'; declare const stage: Stage; -->
```ts
import { type Faces, Shapes } from 'syndroo/solid';

function lamp(m: Faces, light: Faces) {
  m.tube([0, 0, 0], [0, 0.1, 0], 0.28, '#25305c');     // a disc to stand on
  m.tube([0, 0.1, 0], [0, 2.1, 0], 0.05, '#25305c');   // a thin pole
  light.block(0, 2.25, 0, 0.34, 0.3, 0.34, '#ffe9a8'); // a box that shines
}

const town = new Shapes(stage, null), glow = new Shapes(stage, null, false, { lit: false });
for (const x of [-4, 0, 4]) {
  const at = { x, z: 2, size: 1.2 };
  town.group(at, () => glow.group(at, () => lamp(town, glow)));
}
town.weld();
glow.weld();
```

- Let a model stand on the origin with its front towards -z. Then `yaw` means the same as everywhere else: 0 looks up the map, and more turns right.
- The corners of a `slope` begin at the lower left and go against the clock as seen from the front. If you can not tell, add roughly which way it looks, such as `[0, 1, 0]` for up, and they may go either way around.
- A `group` may be inside another: build a wheel, then a car, then a row of cars. `size` also takes three numbers for width, height and length. A negative one makes a mirror picture, for a pair of wings.
- `block` and `tube` are closed on all sides. `null` leaves out what nobody sees, as in `block(…, { bottom: null })` or `tube(…, { start: null })`.
- Where a colour goes, a picture of the atlas may go too. A `tube` wraps it around once.
- Do not weld anew for every picture what keeps moving. Use `Copies` for many of a kind, or for a single one a `Shapes` of its own with `at` and `aim`.

## Wide worlds

The eyes see 200 units far unless told otherwise. For a sea or a wide land, say how far, and take the shadows along:

<!-- given: import { Copies, Sea } from 'syndroo/solid'; declare const stage: import('syndroo/solid').Stage, boat: { x: number; z: number; yaw: number }, trees: { x: number; y: number; z: number }[], dt: number; -->
```ts
stage.reach(1, 3000);                      // from 1 to 3000 units
const sea = new Sea(stage, { deep: '#0a4a8c', shallow: '#2f9fd0', mirror: '#9cc8f0', high: '#2f7fe0', low: '#cfe8fb', sun: [-0.5, 0.6, 0.4], haze: [400, 2400] });

const tree = new Copies(stage, null, 500); // up to 500, plain colours without an atlas
const wood = '#7a5230', leaf = '#2f8f4e';
tree.box(-0.2, 0, -0.2, 0.4, 2, 0.4, wood, wood, wood, wood, null);
tree.box(-1, 2, -1, 2, 2.4, 2, leaf, leaf, leaf, leaf, leaf);
tree.weld();

// for each picture
stage.look({ x: boat.x, y: 3, z: boat.z, yaw: boat.yaw, pitch: 0, fov: 60 });
stage.follow(boat.x, boat.z);              // the area with shadows goes along
sea.flow(dt);                              // after the camera has been placed
tree.begin();
for (const t of trees) tree.put(t.x, t.y, t.z);
tree.end();
stage.render();
```

From a high camera that moves fast, small waves and glints seem to flicker. `sea.calm(1)` leaves only the large, slow waves; `sea.calm(0)` brings the rest back, and values in between work too.

The water is at a height of 0 and only a picture of waves, so what floats has to rock by itself.

## Keeping it fast

- All of one kind are drawn at once, however many there are. So make one `Cards` for everybody and not one for each.
- `Cards` copies what you `put`, so you can change one object and put it again instead of making a new one for each. With hundreds of them, that spares the browser some of the short stops in which it cleans up memory.
- Only `Shapes` and `Copies` throw shadows. Those of `Shapes` are worked out only when they change. With `Copies` it is off unless you ask for it, and then it happens for every picture. Make a separate one with `shade` off for what moves, or the shadows are worked out for every picture.
- Several `Shapes` that look exactly the same, such as crates, are drawn at once from four on, by themselves. For hundreds that move, `Copies` is still less work. One that you give a `glow` is drawn by itself from then on.
- Put your pictures on the same `Atlas` where you can.
- Call `stage.warm()` once when everything is on the stage and the player still waits. It draws all of it once, hidden things too, so that nothing stutters when it first shows in the middle of the game.
- When a level ends, call `dispose` on what you no longer need.

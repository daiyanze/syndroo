# Drawing

Flat games are drawn with an ordinary Canvas 2D. The engine only adds what most games need: a camera, effects, pixel figures and words with an edge.

::demo camera A and D walk, space jumps. On a phone, tap to the left or right to jump that way

## Filling the window

<!-- given: declare const canvas: HTMLCanvasElement; -->
```ts
import { fillWindow } from 'syndroo';

const k = fillWindow(canvas);   // canvas pixels for each CSS pixel, 2 at most
canvas.getContext('2d')!.setTransform(k, 0, 0, k, 0, 0);
```

It clears the canvas, so call it at the start and on `resize`, and not when you want to keep what is there.

## A canvas with low delay

A finished picture usually waits until the browser has put the whole page together. With `lowDelay` the canvas goes to the screen without waiting for the page, so there may be a little less time between the finger and the picture. It is for games where the picture follows the hand closely, such as motion games, handwriting and rhythm.

::demo delay Drag to the left and right, and see which of the two yellow bars follows more closely. On many devices there is no difference to see

```ts
import { flat } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = flat(canvas, { lowDelay: true });   // instead of canvas.getContext('2d')
```

For 3D it is the fourth argument of `Stage`, see [there](solid.md#low-delay).

- It is off by default. How much it saves has not been measured on real devices yet, so compare on those you care about, and turn it on if you can tell.
- Chrome and Edge have it on Android, Windows and ChromeOS. Chrome on a Mac, Safari, iPhones and Firefox show the picture as ever, no sooner and without an error.
- The picture may tear: the upper part is new and the lower part still old.
- Cover the whole canvas in one go for every picture. Clear it first and draw a while later, and it flickers.
- Such a canvas is solid, and black where nothing is drawn (Safari may still let the page show there, so do not count on it for a background), so that menus and buttons may lie over it as usual. `seeThrough: true` lets the page show through, but then nothing of the page may lie over it.
- Call it before anything is drawn. A canvas can not be changed later: to let players switch, load the page anew or take a new canvas.

## Camera

<!-- given: import { Camera } from 'syndroo'; declare const me: { x: number; y: number }, dt: number; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
const cam = new Camera(1600, 900);        // how big the world is
cam.scale = canvas.height / 450;          // show 450 units from top to bottom

// for each picture
cam.glide(me.x, me.y, dt);                // follows smoothly, alike at every frame rate
cam.frame(canvas.width / cam.scale, 450); // never past the edge of the world
cam.settle(dt);                           // lets a shake die down
const [jx, jy] = cam.jitter();
g.setTransform(cam.scale, 0, 0, cam.scale, cam.ox + jx, cam.oy + jy);
```

- `cam.shake(8)` shakes by 8 units. Of several at once only the strongest counts, so they never add up.
- `jitter` has no pattern and `off(tick)` has one. Use either.
- The camera does not shake for players who asked their system for reduced motion.
- When all of the world fits, `whole(width, height)` puts it in the middle and nothing has to follow.

## Light and dark

A dark sheet over the world, with holes where there is light. A light is round, or it stops at the walls.

::demo dark Press or drag to move the lamp, or use WASD

<!-- given: declare const cam: { ox: number; oy: number; scale: number }, me: { x: number; y: number }, fires: { x: number; y: number }[], walls: { x: number; y: number; w: number; h: number }[]; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
import { Dark, sight } from 'syndroo';

const dark = new Dark('#0b1030');          // the colour of the night

// for each picture, after the world and before the score
const x = -cam.ox / cam.scale, y = -cam.oy / cam.scale;
dark.begin(x, y, canvas.width / cam.scale, canvas.height / cam.scale, 0.8);   // how dark, from 0 to 1
for (const f of fires) dark.light(f.x, f.y, 160);                             // a round light, 160 far
dark.light(me.x, me.y, 260, 1, { shape: sight(me.x, me.y, 260, walls) });     // one that walls stop
dark.draw(g);                              // lies over the world
```

- The fourth number of `light` is how bright it is, from 0 to 1. `core: 0.6` keeps the inner 60 percent fully bright. For a fire that flickers, change the size a little for each picture.
- `dark.show(shape)` lights a whole shape evenly: what somebody sees, rather than what a lamp lights.
- For `sight` the walls are a list of boxes and circles, or a [Grid](grid.md). For any other ground pass a function that says how far one sees in a direction. The number after it is how deep light gets into a wall, so that its edge can be seen.
- `new Dark(color, 960)` takes more pixels, for sharp shadows. The usual 480 are enough for soft light.
- It is only a picture. Whether an enemy sees you is for the rules to say, for example with `grid.clear`.
- `dark.canvas` is the sheet itself. Use it for a small map, or put it on the ground of a 3D world with `Sheet`.

## Bits

Dust, sparks, rings and numbers that float up: all that is gone in a moment and means nothing to the rules.

::demo bits Click the picture

<!-- given: declare const x: number, y: number, dt: number; declare const g: CanvasRenderingContext2D; -->
```ts
import { Bits } from 'syndroo';

const bits = new Bits('#131a33');          // the colour of edges
bits.puff(x, y, 10);                       // a little dust
bits.add({ kind: 'word', x, y, vy: -60, t: 0.7, r: 24, word: '+10', color: '#ffd23d' });
bits.act(0.5, (c, k) => {                  // a drawing of its own, k goes from 0 to 1
  c.globalAlpha = 1 - k;
  c.fillRect(x - k * 50, y - 2, k * 100, 4);
});
bits.draw(g, dt);                          // once a frame, with 0 while paused
```

There are `dot`, `ring`, `star`, `line`, `word` and `act`. Each of them takes:

| Field | What it does |
|---|---|
| `t` | How many seconds it lasts |
| `r` | How big it is |
| `vx`, `vy` | How far it flies in a second |
| `fall` | Makes it fall faster and faster |
| `drag` | Makes it slower and slower |
| `turn`, `spin` | How far it is turned and how fast it turns. The built-in kinds ignore them, your own may use them |

Kinds of your own go into the second argument, like `chip` in the example above. There are 260 at once at most, and any more are left out; the third argument changes that. For things in front of and behind the figures, make one `Bits` for each.

## Figures

A small pixel picture, drawn with an edge, that can be squashed and stretched.

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { Figures } from 'syndroo';

// each picture is 16 by 16 and stands on column 8, row 15
const art = new Figures<'cat' | 'dog'>(16, 16, 8, 15);
await art.load({ cat: ['cat-stand.png', 'cat-run.png'], dog: ['dog.png'] });

art.draw(g, 'cat', 1, '#131a33', { x: 100, y: 200, face: -1, size: 3, tall: 0.9, wide: 1.1 });
art.draw(g, 'dog', 0, '#131a33', { x: 160, y: 200, size: 3 }, '#ffffff');   // all white, for a hit
```

All pictures of one `Figures` have to be the same size. `wide`, `tall`, `lean` and `turn` are measured from the feet, so a squashed figure stays on the ground. A picture with its edge is made once for each colour and kept.

## Moves

A walk, a blow and the like: a few pictures shown in turn, each for as long as you say. It only tells which picture is due. `Figures`, or a drawing of your own, still draws it.

::demo moves A and D walk, space strikes the post. On a phone, tap far away to walk there and nearby to strike

<!-- given: import { Figures } from 'syndroo'; declare const g: CanvasRenderingContext2D, dt: number; declare const art: Figures<'cat'>, me: { x: number; y: number; vx: number }, pressed: boolean; -->
```ts
import { Moves } from 'syndroo';

const look = new Moves({
  stand: { show: [0] },
  walk: { show: [1, 0, 2, 0], secs: 0.1 },               // four in turn, 0.1 seconds each
  hit: { show: [3, 4, 5], secs: [0.12, 0.05, 0.15] },    // each with a time of its own
  down: { show: [6, 7], once: true },                    // stays on the last one
}, 'stand');

// for each picture
look.be(me.vx ? 'walk' : 'stand');     // what it does all along; saying so every frame does not start it anew
if (pressed) look.play('hit');         // once, on top of that, and then back to walking or standing
look.step(dt);                         // 0 while paused
art.draw(g, 'cat', look.picture, '#131a33', { x: me.x, y: me.y });
```

- Make one `Moves` for each figure. They can share the same list of moves.
- `look.busy` tells that what `play` began is not over yet, and `look.stop()` breaks it off, for example when the figure is hit.
- Who runs faster needs faster feet: `look.step(dt, 1.5)`. That speeds up only what goes on all along, such as a walk, and never a blow.
- `step` gives `true` in the frame in which the picture changes, which suits the sound of steps and dust. Whether a blow lands is for the rules to say, not for the picture.
- When your rules count the time themselves, or feet should move with the distance, use `pictureAt(move, count)`. Then `secs` is how many steps, or how far, each picture lasts.

## Tween

A title pops up, a panel slides in, something that was hit sways: one number takes a little time to become another.

<!-- given: declare const g: CanvasRenderingContext2D, dt: number; -->
```ts
import { Tween, ease, mix, words } from 'syndroo';

const title = new Tween(0), panel = new Tween(0);
title.to(1, 0.3, ease.back).after(0, 0.2, ease.in, 1.5);   // pops up in 0.3 seconds, stays for 1.5, and shrinks away
panel.to(1, 0.4);                                          // ease.out unless you say otherwise

// for each picture
words(g, 'Wave one', 320, 80, 40 * title.step(dt), '#ffffff', '#131a33');
g.fillRect(mix(-200, 20, panel.step(dt)), 60, 180, 90);    // slides from outside to 20
```

| Ease | Good for |
|---|---|
| `ease.out` | Sliding in, slower and slower |
| `ease.in` | Leaving, faster and faster |
| `ease.both` | Going from one place to another |
| `ease.back` | Popping up, a little too far and back |
| `ease.bounce` | Falling and bouncing |
| `ease.spring` | Swaying to and fro before it rests |
| `ease.line` | Always the same speed |

- Send it elsewhere with `to` while it is on its way, and it goes on from where it is, without a leap.
- The fourth argument is how many seconds to wait first. Give each button a little more and they come in one after another.
- An ease also works without a `Tween`: `ease.out(t / 0.3)` is 0 before its time and 1 after it.
- Some players asked their system for reduced motion. Make the time of large movements 0 for them, and they are there at once.

## words

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { words } from 'syndroo';

words(g, 'Wave one', 320, 80, 40, '#ffffff', '#131a33');   // size 40, white with a dark edge
```

It uses the bold fonts of the system, Chinese included, so there is no font to download.

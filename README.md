<img src="docs/icon/icon.svg" width="96" height="96" alt="">

# Syndroo

A small engine for web games, written in TypeScript. Open a link and play: on a computer or a phone, alone or with friends on the same Wi-Fi.

[Docs with examples that run](https://syndroo.com/en/) · [API](https://syndroo.com/en/api) · [What changed](https://github.com/daiyanze/syndroo/releases) · [中文](README.zh.md)

| [![A square collects stars between rocks](docs/pictures/new.png)](https://syndroo.com/en/start) | [![Cars, trees and street lamps in 3D](docs/pictures/models.png)](https://syndroo.com/en/solid) | [![Lamps whose light ends at walls](docs/pictures/dark.png)](https://syndroo.com/en/draw#light-and-dark) |
|---|---|---|
| The game that the command below makes | 3D models made of a few parts | Light and sight in 2D |

## Make a game

You need [Node.js](https://nodejs.org) 20 or later.

```bash
npx syndroo@latest new my-game
cd my-game
npm run dev
```

Open the address it prints. There is a small game in it already, with a title, a pause and an end, sound, and controls for keyboard, touch and gamepad. Change `src/rules.ts`, and the page is up to date at once. `npm run build` makes a folder that you can put on any static host.

To add the engine to a project you have: `npm install syndroo`.

## What it looks like

A square that walks, just as fast on every screen:

```ts
import { Keys, Loop, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const keys = new Keys({ ArrowLeft: 'left', ArrowRight: 'right' }, () => true);
let scale = fillWindow(canvas), x = 100, old = 100;
addEventListener('resize', () => { scale = fillWindow(canvas); });

const loop = new Loop((dt) => {
  // Rules: 60 steps a second
  loop.steps(dt, () => {
    old = x;
    x += keys.axis('left', 'right') * 4;
    keys.flush();
  });
  // Picture: as often as the screen likes, between two steps
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.fillRect(old + (x - old) * loop.between, 100, 40, 40);
});
loop.start();
```

## What is in it

- **The frame of a game**: [title, pause and end](https://syndroo.com/en/shell), [settings](https://syndroo.com/en/settings), [one set of actions for keyboard, touch and gamepad](https://syndroo.com/en/controls), and [a page where players change their keys](https://syndroo.com/en/guide)
- **2D**: [camera, effects, animation, light](https://syndroo.com/en/draw), [walls, platforms and shots](https://syndroo.com/en/collide), [finding the way](https://syndroo.com/en/grid), [computer players](https://syndroo.com/en/bots)
- **3D**: [worlds made of simple shapes](https://syndroo.com/en/solid), drawn with WebGL or WebGPU
- **Sound**: [effects without audio files, and music](https://syndroo.com/en/sound)
- **Together**: [several players on one Wi-Fi](https://syndroo.com/en/lan) with voice and chat, [teams](https://syndroo.com/en/teams), and [a phone as the controller](https://syndroo.com/en/remote). Players find each other through a small service that you [run yourself](services/meet)
- **More**: [any web page as the map](https://syndroo.com/en/page), [mods](https://syndroo.com/en/mods), [heavy sums as WebAssembly](https://syndroo.com/en/wasm), [motion, microphone and camera](https://syndroo.com/en/sense)

Each part is a small class that works without the others, and what you do not import does not end up in your game.

There is no editor, no scene format and no physics engine. Play over the internet, beyond one network, is not there yet either.

## Writing with an AI assistant

The docs come inside the package, for exactly the version you have. Run `npx skills sync` in your game, and Claude Code, Cursor and others find them. An assistant that only sees the web can begin at [llms.txt](https://syndroo.com/llms.txt).

## How far it is

The engine is at 0.x: its API still changes between versions such as 0.4 and 0.5, and your game keeps the version it has until you move on. It is tested in Chrome, in Safari, and in simulated iPhones and Android phones. Firefox is not tested.

Something wrong, or missing? [Open an issue](https://github.com/daiyanze/syndroo/issues). To change the engine itself, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). The 3D part uses three.js, which is MIT as well, so keep its notice when you ship it.

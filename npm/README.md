# Syndroo

A small web game engine in TypeScript. It runs the loop, input, sound, saving, camera, particles, 3D pictures, web pages as maps, and play on a local network. Rules, numbers and looks stay in your game.

Docs with examples that run: https://syndroo.com/en/ · 中文文档：https://syndroo.com/zh/

Make a game that runs at once:

```bash
npx syndroo@latest new my-game
```

Or add the engine to a project you have:

```bash
npm install syndroo
```

```ts
import { Loop, Keys } from 'syndroo';              // 2D and everything general
import { Stage, Shapes } from 'syndroo/solid';     // 3D, drawn with WebGL
import { openWebGPU } from 'syndroo/solid/webgpu'; // 3D drawn with WebGPU instead
import { Core } from 'syndroo/wasm';               // heavy sums as WebAssembly
import { Room, Match, Voice, Chat } from 'syndroo/lan'; // LAN play, voice and text chat
```

Each part comes along only when you import it. The package holds ES modules and their types, for a bundler such as esbuild or Vite.

Working with an AI assistant? Run `npx skills sync` in your game, or have it read `node_modules/syndroo/skills/syndroo/SKILL.md`: the docs of this very version, with every signature and whole examples.

What changed in each version: https://github.com/daiyanze/syndroo/releases

MIT. The 3D part uses three.js, which is MIT as well, so keep its notice when you ship it.

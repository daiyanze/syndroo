---
name: syndroo
description: Write and fix browser games with the Syndroo engine (npm package syndroo, before 0.3 @syndroo/engine). Use when a project depends on syndroo, imports from syndroo, syndroo/solid, syndroo/lan, syndroo/server, syndroo/mods or syndroo/wasm, or when asked to make a web game with Syndroo, in 2D, in 3D, on a web page or for several players on one Wi-Fi.
license: MIT
metadata:
  version: "{{version}}"
---

# Writing games with Syndroo

The engine is young and its API changes between versions, so do not write it from memory and do not carry over names from Phaser, PlayCanvas, Godot or three.js. Look each part up here before you use it.

## How to go about it

1. For a new game run `npx syndroo@latest new my-game` in the folder above it, and read what it made: `src/rules.ts` and `src/main.ts` are a whole small game to change. `start.md` has the same by hand, and `rules.md` says how a game is put together.
2. Read the page of each part you need. Its examples are whole programs that run, so start from the nearest one.
3. Look up signatures in the API file of the entrance you import from. A name that is not in there does not exist.
4. Run the type check (`npx tsc`, with the `tsconfig.json` from `start.md`), then play it in a browser.

::files

## What goes wrong most often

- **Rules tied to the frame rate.** Rules go into `loop.steps`, and the picture is drawn once a frame with `loop.between`.
- **Taps that get lost or count twice.** With `Keys`, call `flush` at the end of every step, inside `loop.steps`.
- **No sound.** Browsers allow it only after a press, so call `wake` where the game handles a click, a touch or a key.
- **Marking the chosen button by hand.** For one of several, such as the hero, the level or the map, use a `Choice`. It marks, locks and remembers, and a value from an old save that is gone does no harm.
- **Keys for menu buttons with a listener of your own.** Write `data-hot="KeyR" data-hot-pad="west"` on the button and `data-back` on the one that leads back, and call `shell.check()` in a test. Do not use Enter, Space, Escape, the arrows or WASD.
- **Swipes that press what is under the finger, and pages that jump.** Put pages in a `Pager`. It follows the finger, slides, and turns with wheel, keys and gamepad as well. For a swipe as an action of the game, give it `swipe: 'left'` in `Controls`, and for a tap or a held finger `touch`. A map that one pinches is a `Zoom`, things that one drags a `Drag`, a long list a `Pager` with `list`; do not write these by hand, or keys and gamepads are left out.
- **Keys that are only told once, or written out by hand.** Players choose their own and change devices. Give every game a `Guide`, with a button that has `data-guide-open` on the title and the pause page.
- **A blurred or wrongly scaled picture.** Size the canvas with `fillWindow` and scale by what it returns.
- **Stuttering on weak phones.** Call `autoSharp()` once in a 2D game, or call `stage.ease(ms)` for every picture in 3D. The canvas is then sized again on `resize`, so never keep its size or the result of `fillWindow` from before.
- **`Math.random` or the clock in the rules.** Use `Rng` with a seed and count steps. Playing together and replays depend on it.
- **Computer players that know everything.** Give each a `Mind` with `lookOut`, `notice` and `reacts`, and set how hard it is with `wits`, so that it has to see somebody, takes time to react and misses at times. Ways come from `Grid`, giving way from `among`. Let it hand in the same input as a person.
- **A leap after a pause.** Do not call `loop.steps` while paused, and call `loop.rest()` when the game goes on.
- **Playing alone but shipping everything.** Import 3D only from `syndroo/solid`, LAN play only from `syndroo/lan`, the room of a server only from `syndroo/server` and mods only from `syndroo/mods`; the main entrance has none of them.
- **WebAssembly by hand for a slow computer player.** Write the sums as one flat file, compile it with `npx syndroo wasm` and use a `Core`. Without WebAssembly it runs the same file as JavaScript. Measure first.
- **Mods in a room without `SharedMods`.** Everybody needs the same ones, so begin only when `ready` is true, and only with its `files`.

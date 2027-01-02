# A small engine for games on the web

Syndroo is written in TypeScript and runs in the browser only. It takes care of the main loop, input, sound, saves, the camera, effects and 3D, and it can turn any web page into a map to play on. The rules, the numbers and the drawing are yours.

<p class="try"><button id="play">Play on this page</button> <button id="eye" aria-pressed="false">See this page as the engine does</button></p>

The first button starts a platformer on this very page: headings, buttons and pictures become ledges, S in the air smashes what is below you, and Esc puts everything back as it was. The second one frames each thing the engine has recognised. Both use nothing but what these docs describe.

## Where to begin

- New here: [Getting started](start.md) makes a small game you can play, with one command.
- Wondering how to put a game together: read [Rules and pictures](rules.md).
- Looking for a name: the [API](api.md) page is made from the source.

## What is in it

| What you want | What to use |
|---|---|
| Rules in fixed steps under a smooth picture | [Loop](rules.md) |
| Title, pause and end, with a pause when the player looks away, on screens of any size | [Shell](shell.md) |
| Buttons to choose the hero, the level and the map, some of them locked, remembered | [Choice](choice.md) |
| Shortcuts and a way back in every menu, tabs, buttons that ask twice, and a check for all of it | [Shortcuts, Tabs](shortcuts.md) |
| Pages that follow the finger, never pressed by a swipe, and turn with keys, wheel and gamepad too | [Pager, Swipe](pager.md) |
| Taps, holding, pinching and dragging, each with keys, mouse and gamepad too | [Gestures, Zoom, Drag](touch.md) |
| Volume, mute, rumble, language, power and other keys, remembered | [Settings](settings.md) |
| Keyboard, touch and gamepad as one set of actions, with keys of the player's own | [Controls](controls.md) |
| A page where players look up the keys, and change them right there | [Guide](guide.md) |
| Tilting a phone, microphone, camera | [Motion, Mic, Webcam](sense.md) |
| Music that goes round, and fades from one track to the next | [Music](sound.md#music) |
| Sounds without audio files, from left, right, near and far | [Synth, Stereo](sound.md) |
| Pictures and recordings loaded together, with progress and another try | [Assets](assets.md) |
| Saves, and random numbers you can repeat | [kept, Rng](save.md) |
| Content that players bring themselves, also when playing together | [ModKind, ModFrame, SharedMods](mods.md) |
| Notices that go away, arrows to what is out of sight | [Notice, atEdge](hud.md) |
| Camera, effects, pixel figures, animation | [Camera, Bits, Figures, Moves, Tween](draw.md) |
| Night, lamps, and sight that ends at walls | [Dark, sight](draw.md#light-and-dark) |
| Walls, platforms and shots that hit | [moveRound, moveBody, firstHit](collide.md) |
| A field seen at a slant and a ball that bounces and rolls | [GroundView, stepBall](ball.md) |
| Ground with walls, finding the way, line of sight | [Grid](grid.md) |
| Computer players: seeing, hearing, remembering, aiming, giving way | [newMind, lookOut, among](bots.md) |
| Long thinking, as in chess, without holding up the picture | [Thinker](bots.md) |
| Heavy sums, such as a chess computer, as WebAssembly | [Core](wasm.md) |
| A 3D world | [Stage and its companions](solid.md) |
| A web page as the map | [PageMap, PageFx](page.md) |
| Several players on one Wi-Fi | [Room, Match, Voice](lan.md) |
| A list of the rooms that are open on the same Wi-Fi | [Beacon, Nearby](nearby.md) |
| Teams that players pick, shuffled or even | [Teams](teams.md) |
| A computer that is only the server and need not play | [ServerRoom](server.md) |
| A phone as the controller of a game on a computer | [Remotes, Handset](remote.md) |

## What is not in it

There is no editor, no scene format, no ready-made physics world, animation system or set of interface parts. Each part is a small class that does not need the others, so you may use just one. What you do not use does not end up in your game.

The engine is still at 0.x and its API will change. Your game [keeps the version it has](start.md#install) until you move on.

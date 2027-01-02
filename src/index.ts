// What all our games are built on. Nothing in this folder may import from outside of it. See CONTRIBUTING.md.

// The clock, what the player does, what is heard and what is kept.
export { Loop } from './loop';
export { picture } from './picture';
export { autoSharp } from './auto';
export { Keys, onPress } from './keys';
export { Thumbs } from './thumbs';
export type { Bound, Device, Side, Touching } from './controls';
export { Controls } from './controls';
export { Swipe } from './swipe';
export { Pager } from './pager';
export type { Grip } from './gestures';
export { Gestures } from './gestures';
export { Zoom } from './zoom';
export { Drag } from './drag';
export { Typing } from './typing';
export type { PadButton, PadCap, PadKind } from './pad';
export { Pad } from './pad';
export type { NoSense } from './sense';
export { SenseError } from './sense';
export type { Swing } from './motion';
export { Motion } from './motion';
export { Mic } from './mic';
export { Webcam } from './webcam';
export { Menu, ahead } from './menu';
export { Tabs } from './tabs';
export type { Also, Trouble } from './shortcuts';
export { Shortcuts } from './shortcuts';
export type { Screen } from './shell';
export { Shell } from './shell';
export { Fit, base } from './fit';
export { Choice } from './choice';
export { Notice } from './notice';
export type { Host, Setting } from './settings';
export { Settings } from './settings';
export type { GuideRow, GuideWords } from './guide';
export { Guide } from './guide';
export { Nudges } from './nudges';
export { Assets, AssetsError } from './assets';
export type { Hiss, Note } from './synth';
export { Synth } from './synth';
export { Clips } from './clips';
export { Stereo } from './stereo';
export type { Heard } from './stereo';
export type { Live, Looped, Track, Tune } from './music';
export { Music } from './music';
export { keep, keepText, kept, keptText } from './kept';
export { Rng, hashStr } from './rng';
export { angDiff, clamp, dist, rectDist } from './math';

// Drawing a flat world.
export type { FlatOptions } from './flat';
export { flat } from './flat';
export { Camera, fillWindow } from './camera';
export type { Edge } from './edge';
export { atEdge } from './edge';
export type { Act, BasicBit, Bit, BitArt } from './bits';
export { Bits, star } from './bits';
export type { Pose } from './figures';
export { Figures } from './figures';
export type { Move } from './moves';
export { Moves, pictureAt } from './moves';
export type { Ease } from './tween';
export { Tween, ease, mix } from './tween';
export { FONT, words } from './words';
export type { Blind, Shape } from './dark';
export { Dark, sight } from './dark';

// Flat ground seen from a raised camera, and a ball that flies over it.
export type { Lens, Spot } from './ground';
export { GroundView } from './ground';
export type { Ball, BallRules, Knock, Solid } from './ball';
export { foresee, newBall, rollFor, rollTime, speedOf, stepBall, toss } from './ball';

// Flat things in each other's way: walls, shots, and ground seen from the side.
export type { Box, Disc, Hit } from './hits';
export { allHits, firstHit, moveRound, pushOut, touches } from './hits';
export type { Body, Bump, Falling, Platform } from './platforms';
export { letGo, moveBody, newBody, stepPlatforms, topAt } from './platforms';

// Ground made of cells: standing on it, seeing and shooting over it, finding the way.
export type { Leg, Walking, Way } from './grid';
export { Grid, NO_WAY } from './grid';

// Computer players: what they see and remember, how they move among others, and long thinking beside the page.
export type { Eyes, Mind, Wits } from './mind';
export { fade, hear, hunch, lookOut, newMind, notice, reacts, remember, steady, stuck, thinks, turnTo, wits } from './mind';
export { among, intercept } from './steer';
export { Thinker, thinksFor } from './thinker';
export type { Revealed } from './reveal';
export { showMind, showWay } from './reveal';

// Turning any web page into a map that can be walked on, broken and put back.
export type { PageBlock, PageRules, Role } from './block';
export { footDist } from './block';
export { PageMap } from './map';
export type { WordHit } from './fx';
export { PageFx } from './fx';
export type { Rgb, WallArt, WallStyle } from './walls';
export { Walls } from './walls';
export type { Stick } from './input';
export { Input, STICK_R } from './input';

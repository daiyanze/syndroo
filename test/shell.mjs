// The screens around a game: with real keys, a real mouse and touches in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Loop, Shell, Thumbs, picture } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
Object.assign(w, { Loop, picture, log: [], clicks: [], hints: 0, backs: 0, alone: true, front: false });
const shell = (w.shell = new Shell({ title: q('#title'), pick: q('#pick'), paused: q('#paused'), done: q('#done') }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  thumbs: new Thumbs(q('#pad'), q('#stick'), () => {}),
  during: ['pick'], front: () => (w.front ? q('#front') : null), back: () => { w.backs++; w.front = false; }, alone: () => w.alone,
  change: (now, was) => w.log.push(was + '>' + now), hints: () => { w.hints++; },
}));
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => { w.clicks.push(b.id); });
q('#start').onclick = q('#again').onclick = () => shell.show('play');
q('#on').onclick = () => shell.resume();
w.step = () => { shell.read(0.016); const { controls: c } = shell; const s = { now: shell.now, going: shell.going, playing: shell.playing, x: Math.round(c.move.x), jump: c.down('jump'), focus: document.activeElement?.id ?? '', open: [...document.querySelectorAll('section')].filter((e) => !e.hidden).map((e) => e.id).join(), clicks: w.clicks.splice(0).join(), log: w.log.splice(0).join(), backs: w.backs, screen: document.body.dataset.screen, device: document.body.dataset.device }; c.flush(); return s; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><style>body{margin:0}#pad{position:fixed;left:0;top:200px;width:600px;height:200px;touch-action:none}#stick{position:absolute;left:20px;bottom:20px;width:90px;height:90px}#pad button{position:absolute;right:20px;bottom:20px;width:70px;height:70px}</style>
<section id="title"><button id="other">Other</button><button id="start" data-first>Start</button></section>
<section id="pick" hidden><button id="one">1</button><button id="two">2</button><input id="name"><input id="much" type="range" min="0" max="9" value="5"></section>
<section id="paused" hidden><button id="on">On</button><button id="leave">Leave</button></section>
<section id="done" hidden><button id="again">Again</button></section>
<div id="front"><button id="close">Close</button></div><kbd data-act="jump"></kbd><div id="pad"><div id="stick"><i></i></div><button id="touch-pause" data-b="pause">P</button></div>`;

const browser = await chromium.launch();
const wrong = [];
const open = async (how) => {
  const page = await (await browser.newContext({ viewport: { width: 600, height: 400 }, ...how })).newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  return page;
};
const page = await open({});
const { keyboard } = page;
const step = (p = page) => p.evaluate(() => window.step());
const run = (f, a) => page.evaluate(f, a);
const go = (s) => run((s) => window.shell.show(s), s);
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));
/** The tab is out of sight, as far as the page can tell. */
const hide = (p, on) => p.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, value: on }); document.dispatchEvent(new Event('visibilitychange')); }, on);

// ---- keys ----
is('it begins with the title and leaves the focus alone', await step(), { now: 'title', open: 'title', going: false, focus: '', log: '', screen: 'title', device: 'keys' });
await keyboard.press('KeyP'); await keyboard.press('Escape'); is('there is nothing to pause', await step(), { now: 'title', log: '', backs: 1 });
await keyboard.press('ArrowRight'); is('an arrow key shows where one is', await step(), { focus: 'start' });
await keyboard.press('ArrowLeft'); is('and goes on from there', await step(), { focus: 'other' });
await keyboard.press('KeyD'); await keyboard.press('Enter'); is('Enter begins', await step(), { now: 'play', open: '', going: true, playing: true, focus: '', log: 'title>play', screen: 'play', jump: false });
await keyboard.down('KeyD'); is('keys play', await step(), { x: 1 });
await keyboard.press('Escape'); is('Escape pauses, with the focus on the first button', await step(), { now: 'paused', open: 'paused', going: false, playing: false, focus: 'on', x: 0, log: 'play>paused' });
await keyboard.up('KeyD'); await keyboard.press('Escape'); is('and goes on', await step(), { now: 'play', log: 'paused>play' });
await keyboard.press('KeyP'); await keyboard.press('KeyP'); is('so does P', await step(), { now: 'play', log: 'play>paused,paused>play' });
await keyboard.press('KeyP'); await keyboard.press('Enter'); is('and a button', await step(), { now: 'play', clicks: 'on' });
await go('pick'); is('a screen of its own in the middle of a round', await step(), { now: 'pick', going: true, playing: false, focus: 'one' });
await keyboard.press('KeyP'); await keyboard.press('KeyP'); is('is there again after the pause', await step(), { now: 'pick', focus: 'one', log: 'pick>paused,paused>pick' });
await page.focus('#name'); await keyboard.type('wasd p'); is('a field gets its letters', { ...(await step()), v: await page.inputValue('#name') }, { now: 'pick', focus: 'name', v: 'wasd p' });
await page.focus('#much'); await keyboard.press('ArrowRight'); is('and a slider its arrows', { ...(await step()), v: await page.inputValue('#much') }, { focus: 'much', v: '6' });

// ---- keys that are still down when a screen opens ----
await go('play'); await keyboard.down('Space'); is('the jump is held', await step(), { jump: true });
await go('done'); await keyboard.down('Space'); await keyboard.down('Space'); await keyboard.up('Space'); is('and does not press the button that is there now', await step(), { now: 'done', focus: 'again', clicks: '' });
await go('play'); await keyboard.down('Enter'); await go('done'); await keyboard.down('Enter'); await keyboard.up('Enter'); is('nor does Enter', await step(), { now: 'done', clicks: '' });
await keyboard.press('Escape'); is('Escape does not throw the result away', await step(), { now: 'done' });
await keyboard.press('Space'); is('a new press does', await step(), { now: 'play', clicks: 'again' });

// ---- looking away ----
await hide(page, true); await hide(page, false); is('another tab pauses, and coming back does not go on', await step(), { now: 'paused', log: 'play>paused' });
await run(() => window.shell.resume()); await run(() => dispatchEvent(new Event('blur'))); is('so does another window', await step(), { now: 'paused' });
await go('done'); await hide(page, true); await hide(page, false); is('where nothing goes on, nothing pauses', await step(), { now: 'done' });
await go('play'); await run(() => { window.alone = false; }); await hide(page, true); await hide(page, false); await run(() => dispatchEvent(new Event('blur'))); is('with friends it goes on', await step(), { now: 'play', going: true });
await keyboard.press('Escape'); is('also behind the pause page', await step(), { now: 'paused', going: true, playing: false }); await run(() => { window.alone = true; });

// ---- in front of everything ----
await go('play'); await step(); await run(() => { window.front = true; }); await keyboard.press('KeyP'); await keyboard.press('Space'); is('with a panel in front nobody plays or pauses', await step(), { now: 'play', playing: false, jump: false, log: '' });
await keyboard.press('ArrowDown'); is('the arrows are for it', await step(), { focus: 'close' });
await keyboard.press('Escape'); is('and Escape closes it', { ...(await step()), front: await run(() => window.front) }, { now: 'play', backs: 2, front: false });

// ---- gamepad ----
await run(() => { window.hints = 0; window.gamepad = { id: 'DualSense (Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
const press = async (i) => { await run((i) => { window.gamepad.buttons[i] = { pressed: true, value: 1 }; }, i); const s = await step(); await run((i) => { window.gamepad.buttons[i] = { pressed: false, value: 0 }; }, i); await step(); return s; };
await go('play'); await step(); is('the menu button pauses', await press(9), { now: 'paused', focus: 'on', device: 'pad' });
is('and the hints change', { h: await run(() => window.hints), t: await page.textContent('[data-act]') }, { h: 1, t: '✕' });
await press(15); is('the cross goes along the buttons', await step(), { focus: 'leave' });
is('the button that goes back goes on', await press(1), { now: 'play' });
await press(9); is('the one that agrees presses', await press(0), { now: 'play', clicks: 'on', jump: false });
await go('done'); await step(); is('from the end one goes back to the title', await press(1), { now: 'title' });
await go('play'); await step(); await run(() => { window.gamepad = null; }); is('one that is gone pauses', await step(), { now: 'paused', device: 'keys' });

// ---- touch ----
const phone = await open({ hasTouch: true, isMobile: true });
is('a phone is played by touch', await step(phone), { device: 'touch' });
await phone.tap('#start'); is('a tap begins', await step(phone), { now: 'play' });
await phone.evaluate(() => dispatchEvent(new Event('blur'))); is('a keyboard or message in front does not pause', await step(phone), { now: 'play' });
await phone.touchscreen.tap(545, 345); is('a button of the touch screen does', await step(phone), { now: 'paused', focus: '' });
await phone.tap('#on'); await hide(phone, true); await hide(phone, false); is('and so does another app', await step(phone), { now: 'paused' });

// ---- nobody is there ----
{
  // The loop of the game runs by itself here, and counts its pictures.
  const quiet = await open({});
  await quiet.evaluate(() => { const w = window; w.drawn = 0; w.long = 0; w.picture.doze = 0.4; w.loop = new w.Loop((dt) => { w.drawn++; w.long += dt; w.shell.read(dt); }); w.loop.start(); });
  /** Pictures in a second, and how many seconds the game was told. Over two of them: in a single one a picture or two more or less is as much as the limit leaves. */
  const pace = () => quiet.evaluate(async () => { const w = window, n = w.drawn, s = w.long, t = performance.now(); await new Promise((f) => setTimeout(f, 2000)); const took = (performance.now() - t) / 1000; return { fps: (w.drawn - n) / took, time: (w.long - s) / took }; });
  const few = (r) => r.fps > 6 && r.fps < 14, many = (r) => r.fps > 25, say = (r) => `${r.fps.toFixed(1)} ${r.time.toFixed(2)}`, show = (s) => quiet.evaluate((s) => window.shell.show(s), s), idle = () => quiet.waitForTimeout(600);
  await idle(); let r = await pace();
  check('a title that nobody touches shows few pictures, and time runs as fast', few(r) && r.time > 0.85, say(r));
  const dozed = await quiet.evaluate(() => window.picture.dozing);
  const soon = await quiet.evaluate(async () => { const w = window; dispatchEvent(new PointerEvent('pointermove')); const n = w.drawn; await new Promise((f) => setTimeout(f, 300)); return w.drawn - n; });
  check('a touch brings all of them back at once', dozed && soon > 8, `${dozed} ${soon}`);
  await idle(); await show('play'); await idle(); r = await pace();
  check('a round is never slowed down', many(r), say(r));
  await show('paused'); await idle(); r = await pace();
  check('a pause is', few(r), say(r));
  await quiet.evaluate(() => { window.gamepad = { id: 'DualSense (Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; }); await idle(); r = await pace();
  check('nor does a gamepad that lies there change that', few(r), say(r));
  // Shorter than the time between two of the few pictures.
  const tap = await quiet.evaluate(async () => { const w = window, b = w.gamepad.buttons, wait = (ms) => new Promise((f) => setTimeout(f, ms)), n = w.drawn; b[12] = { pressed: true, value: 1 }; await wait(40); b[12] = { pressed: false, value: 0 }; await wait(260); w.gamepad.axes = [0, 1, 0, 0]; return [w.shell.device, w.drawn - n]; });
  check('but one short press of it does, and is not missed', tap[0] === 'pad' && tap[1] > 8, tap.join());
  await idle(); r = await pace();
  check('and a stick that is held', many(r), say(r));
  await quiet.evaluate(() => { window.gamepad.axes = [0, 0, 0, 0]; window.alone = false; }); await idle(); r = await pace();
  check('with friends it is not slowed down', many(r), say(r));
  await quiet.evaluate(() => { window.alone = true; window.picture.doze = 0; }); await idle(); r = await pace();
  check('and not where the game does not want it', many(r), say(r));
  await quiet.evaluate(() => { window.picture.doze = 0.4; window.loop.stop(); window.shell.close(); });
  check('closed, nothing is left behind', await quiet.evaluate(async () => { const n = window.drawn; await new Promise((f) => setTimeout(f, 300)); return !window.picture.calm && window.drawn === n; }));
  // Stopped while it waits for the next of the few.
  check('stopped while it dozes, it stays stopped', await quiet.evaluate(async () => { const w = window, wait = (ms) => new Promise((f) => setTimeout(f, ms)); w.loop = new w.Loop(() => { w.drawn++; }); w.picture.calm = true; w.loop.start(); await wait(700); w.loop.stop(); const n = w.drawn; await wait(300); w.picture.calm = false; return w.drawn === n; }));
  await quiet.close();
}

await run(() => { window.shell.show('play'); window.shell.close(); }); await keyboard.press('KeyP'); await hide(page, true); is('closed, it hears nothing more', await run(() => ({ n: window.shell.now, d: 'screen' in document.body.dataset })), { n: 'play', d: false });
check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

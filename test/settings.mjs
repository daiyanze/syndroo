// What players set for themselves: real presses on a panel in Chrome, what reaches the loudspeaker, other keys, a page around the game that has a say, and the next visit.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Clips, Loop, Music, Settings, Shell, Stereo, Synth, fillWindow, picture } from './src';
import { Room } from './src/lan';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
// How strong every sound is that begins, and what the phone was told.
Object.assign(w, { began: [], buzzed: 0, log: [] });
const set = AudioParam.prototype.setValueAtTime;
AudioParam.prototype.setValueAtTime = function (v, t) { w.began.push(+v.toFixed(3)); return set.call(this, v, t); };
Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { w.buzzed++; return true; } });
const tone = ['sine', 440, 440, 0.05, 0.5] as any;
const sound = (w.sound = new Synth({ a: tone }, 0)), far = (w.far = new Stereo({ a: [tone] })), clips = (w.clips = new Clips({ a: [] })), music = (w.music = new Music({ hum: () => () => {} }, 0.5));
const settings = (w.settings = new Settings('game-set', { sounds: [sound, far, clips], music: [music], langs: ['en', 'zh', 'de'], change: (what) => w.log.push(what), say: (what, v) => (what === 'muted' ? (v ? 'off' : 'on') : undefined) }));
const shell = (w.shell = new Shell({ title: q('#title'), paused: q('#paused'), done: q('#done') }, { jump: { keys: ['Space'], pad: ['south'] }, fire: { keys: ['KeyJ', 'Mouse0'], pad: ['r2'] }, down: {} }, { save: 'game-keys', front: () => settings.front, back: () => settings.close() }));
settings.attach(q('#settings'), shell.controls);
q('#gear').onclick = () => settings.open();
addEventListener('click', () => { sound.wake(); far.wake(); clips.wake(); music.wake(); });
music.play('hum', 0);
w.step = () => shell.read(0.016);
Object.assign(w, { picture, drawn: 0, sized: 0, Room });
new Loop(() => { w.drawn++; }).start();
const c = document.createElement('canvas'); addEventListener('resize', () => { w.sized = fillWindow(c); });
w.look = () => { const t = (s: string) => q(s).textContent; const p = (s: string) => q(s).ariaPressed; return {
  sound: settings.sound, music: settings.music, muted: settings.muted, lang: settings.lang, front: settings.front?.id ?? null, focus: document.activeElement?.id ?? '', now: shell.now, log: w.log.splice(0).join(),
  said: [t('#v-sound'), t('#v-music'), t('#v-muted'), t('#v-lang')].join(), at: q('#v-sound').style.getPropertyValue('--at'), pressed: [p('#mute'), p('#zh')].join(), slide: (q('#slide') as HTMLInputElement).value, select: (q('#select') as HTMLSelectElement).value,
  keys: [t('#k-jump'), t('#k-fire'), t('#k-left'), t('#k-down')].join(' '), pads: t('#p-jump'), hidden: [...document.querySelectorAll<HTMLElement>('[data-if]')].filter((e) => e.hidden && e.dataset.if !== 'sharp').map((e) => e.dataset.if).join(),
  level: [sound.level, far.level, clips.level, music.level].map((v) => +v.toFixed(3)).join(), still: shell.controls.pad.still,
}; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><section id="title"><button id="gear">Settings</button></section><section id="paused" hidden><button>On</button></section><section id="done" hidden><button>Again</button></section>
<section id="settings" hidden>
<p data-if="sound"><button id="less" data-set="sound" data-by="-1">-</button><output id="v-sound" data-set="sound"></output><button id="more" data-set="sound" data-by="1">+</button></p>
<p data-if="music"><input id="slide" type="range" min="0" max="20" data-set="music"><output id="v-music" data-set="music"></output></p>
<p data-if="muted"><button id="mute" data-set="muted">Mute</button><i id="v-muted" data-set="muted"></i></p>
<p data-if="rumble"><input id="rumble" type="checkbox" data-set="rumble"></p>
<p><button id="fps" data-set="fps" data-by="-1">fewer</button><output id="v-fps" data-set="fps"></output><button id="f60" data-set="fps" data-to="60">60</button></p>
<p data-if="sharp"><select id="sharp" data-set="sharp"></select><output id="v-sharp" data-set="sharp"></output></p>
<p data-if="lang"><button id="next" data-set="lang" data-by="1">next</button><b id="v-lang" data-set="lang"></b><button id="zh" data-set="lang" data-to="zh">中</button><select id="select" data-set="lang"></select></p>
<div data-if="keys"><button id="k-jump" data-ask="jump"></button><button id="p-jump" data-ask="jump" data-on="pad" data-if="pad"></button><button id="k-fire" data-ask="fire"></button><button id="k-left" data-ask="left"></button><button id="k-down" data-ask="down"></button></div>
<button id="reset" data-do="reset">Reset</button><button id="close" data-do="close">Close</button></section>`;

const browser = await chromium.launch(), wrong = [];
/** Where the focus is after a click on the gear. In Safari a click gives none to a button. */
const gear = browser.browserType().name() === 'webkit' ? '' : 'gear';
const load = async (page) => { await page.goto('http://game.test/'); await page.addScriptTag({ content: code }); };
const open = async (how = {}) => {
  const page = await (await browser.newContext({ locale: 'de-AT', ...how })).newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  await load(page);
  return page;
};
const page = await open(), { keyboard } = page;
const look = (p = page) => p.evaluate(() => { window.step(); return window.look(); });
const run = (f, a) => page.evaluate(f, a);
/** How strong a sound begins, from each of the parts. */
const hear = () => run(() => { window.began.length = 0; window.sound.play('a'); return window.began.filter((v) => v < 1)[0] ?? 0; });

is('it begins with everything on and the language of the browser', await look(), { sound: 1, music: 1, muted: false, lang: 'de', front: null, level: '1,1,1,1', log: '' });
await page.click('#gear'); await page.waitForTimeout(100);
is('it opens in front of the title, with the focus in it', await look(), { front: 'settings', focus: 'less', now: 'title', said: '100%,100%,on,Deutsch', keys: 'Space J A –', pads: 'A', slide: '20', select: 'de', hidden: 'rumble,pad' });

// ---- how loud ----
check('a sound is as strong as the game made it', await hear() === 0.5);
for (let i = 0; i < 5; i++) await page.click('#less');
is('a button goes down in steps, for the sounds alone', await look(), { sound: 0.5, music: 1, said: '50%,100%,on,Deutsch', at: '0.5', level: '0.25,0.25,0.25,1', log: Array(5).fill('sound').join() });
check('and the sound is weaker', await hear() === 0.125);
check('so is one from the side', Math.abs(await run(() => window.far.out.gain.value) - 0.2) < 0.001);
await page.fill('#slide', '10');
// It takes a moment to get there, and longer where the machine is busy.
await page.waitForFunction(() => Math.abs(window.music.out.gain.value - 0.125) < 0.01, null, { timeout: 15000 }).catch(() => {});
is('a slider sets the music', await look(), { music: 0.5, said: '50%,50%,on,Deutsch', log: 'music' });
check('which glides to it, on top of its own volume', Math.abs(await run(() => window.music.out.gain.value) - 0.125) < 0.01, String(await run(() => window.music.out.gain.value)));
await run(() => { window.music.volume = 1; }); await page.waitForTimeout(400);
check('and the game may still change that', Math.abs(await run(() => window.music.out.gain.value) - 0.25) < 0.01);
await page.click('#mute'); is('muted, all are silent and keep their place', await look(), { muted: true, sound: 0.5, pressed: 'true,false', level: '0,0,0,0', said: '50%,50%,off,Deutsch' });
check('nothing begins', await hear() === 0);
await page.click('#less'); is('further down it stays silent', await look(), { muted: true, sound: 0.4 });
await page.click('#more'); is('turned up, it is heard again', await look(), { muted: false, sound: 0.5 });

// ---- the language ----
await page.click('#zh'); is('a language of its own button', await look(), { lang: 'zh', pressed: 'false,true', select: 'zh', said: '50%,50%,on,中文', log: 'lang' });
await page.click('#next'); await page.click('#next'); is('one after the other, round', await look(), { lang: 'en', log: 'lang,lang' });
await page.selectOption('#select', 'zh'); is('or from a list', await look(), { lang: 'zh', log: 'lang' });

// ---- other keys ----
await page.focus('#k-jump'); await keyboard.press('Enter'); is('it asks for a key', await look(), { keys: '… J A –' });
await keyboard.press('KeyJ'); is('one that was taken changes places', await look(), { keys: 'J Space A –', log: 'keys', front: 'settings', focus: 'k-jump' });
is('and tells which keys are left', await page.evaluate(() => [shell.controls.keys('left'), shell.controls.keys('jump')].join(' ')), 'KeyA,ArrowLeft KeyJ');
await page.click('#k-left'); await keyboard.press('Escape'); is('Escape leaves it and closes nothing', await look(), { keys: 'J Space A –', front: 'settings', log: '' });
await page.click('#k-left'); await page.click('#k-fire'); is('another button asks instead', await look(), { keys: 'J … A –' });
await page.mouse.click(700, 500); is('a press beside it calls it off', await look(), { keys: 'J Space A –' });
await run(() => { window.gamepad = { id: 'DualSense (Vendor: 054c)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; dispatchEvent(new Event('gamepadconnected')); });
const press = async (i) => { await run((i) => { window.gamepad.buttons[i] = { pressed: true, value: 1 }; }, i); const s = await look(); await run((i) => { window.gamepad.buttons[i] = { pressed: false, value: 0 }; }, i); await look(); return s; };
await page.click('#p-jump'); await keyboard.press('KeyX'); is('a button of the gamepad is not a key', await look(), { keys: 'J Space A –', pads: '…' });
await press(3); is('but one of these', await look(), { pads: '△', keys: 'J Space A –', front: 'settings', hidden: '' });
await page.focus('#mute'); await press(0); is('the gamepad presses the buttons', await look(), { muted: true });
await press(0); await page.focus('#k-jump'); await press(0); await press(1); is('its button to go back calls a question off', await look(), { keys: 'J Space A –', front: 'settings' });
await press(1); is('and then closes the page', await look(), { front: null, focus: 'gear' });

// ---- shaking ----
await run(() => { window.shook = 0; window.gamepad.vibrationActuator = { playEffect: async () => { window.shook++; } }; window.shell.controls.rumble(1, 0.1); });
await page.click('#gear'); await page.uncheck('#rumble');
check('nothing shakes any more', await run(() => { window.shell.controls.pad.rumble(1, 0.1); return window.shook; }) === 1);

// ---- the next visit ----
await load(page); is('the next visit finds it all', await look(), { sound: 0.5, music: 0.5, lang: 'zh', still: true, keys: 'J Space A –', pads: 'Y', level: '0.25,0.25,0.25,0.25', log: '' });
await page.click('#gear'); await page.click('#reset'); is('and back to the beginning, but for the language', await look(), { sound: 1, music: 1, lang: 'zh', still: false, keys: 'Space J A –', pads: 'A', log: 'sound,music,rumble,keys' });
await page.click('#close'); is('its button closes it', await look(), { front: null, focus: gear });
await run(() => localStorage.setItem('game-set', '{"sound":7,"music":"x","muted":1,"rumble":null,"lang":"xx"}')); await load(page); is('what is broken does no harm', await look(), { sound: 1, music: 1, muted: false, lang: 'de', still: false });

// ---- a page around the game ----
await page.click('#gear'); for (let i = 0; i < 5; i++) await page.click('#less'); await look();
await run(() => window.settings.host({ volume: 0.5, rumble: false, lang: 'en-GB', keys: { left: 'KeyJ', down: 'KeyK', nothing: 'KeyL' } }));
is('it makes all softer, and chooses the language and the keys', await look(), { sound: 0.5, lang: 'en', still: true, level: '0.063,0.063,0.063,0.25', keys: 'Space A J –', log: 'keys,lang,sound,music,rumble', hidden: 'rumble,lang,pad' });
await page.click('#k-jump'); await keyboard.press('KeyJ'); is('the player may still have others here', await look(), { keys: 'J A Space –' });
await run(() => window.settings.host({ keys: { left: 'KeyQ' } })); is('which go before what the page says later', await look(), { keys: 'J Q Space –', lang: 'de', sound: 0.5, level: '0.25,0.25,0.25,1' });
await page.click('#reset'); is('and back it goes to those of the page', await look(), { keys: 'Space J Q –' });
await run(() => window.settings.host({})); is('without the page it is as before', await look(), { keys: 'Space J A –' });
await run(() => window.settings.host({ muted: true })); is('it can silence the game, and then the rows are gone', await look(), { level: '0,0,0,0', hidden: 'sound,music,muted,rumble,pad' });
check('none of this is kept', !/en|0\.5/.test(await run(() => localStorage.getItem('game-set'))), await run(() => localStorage.getItem('game-set')));

// ---- how much the picture may cost ----
{
  const p = await open({ deviceScaleFactor: 2 }), q = (f, a) => p.evaluate(f, a);
  const cost = () => q(() => ({ fps: picture.fps, sharp: picture.sharp, limit: picture.limit, sized: window.sized, said: [document.querySelector('#v-fps').textContent, document.querySelector('#v-sharp').textContent].join(), on: document.querySelector('#f60').ariaPressed, log: window.log.splice(0).join() }));
  const rate = () => q(() => new Promise((done) => { let n = 0, all = 0; const from = window.drawn, until = performance.now() + 1000, go = () => { all++; performance.now() < until ? requestAnimationFrame(go) : done(Math.round(100 * (window.drawn - from) / all)); }; go(); }));
  await p.click('#gear');
  is('nothing is held back in the beginning', await cost(), { fps: 0, sharp: 2, limit: 0, said: '∞,2×', on: 'false' });
  const all = await rate(); check('and every picture of the screen is drawn', all > 95, `${all}%`);
  await p.click('#f60'); is('at most 60 in a second', await cost(), { fps: 60, said: '60,2×', on: 'true', log: 'fps' });
  await p.click('#fps'); is('or fewer', await cost(), { fps: 30, said: '30,2×', on: 'false', log: 'fps' });
  const half = await rate(); check('and then half of them are drawn', half > 40 && half < 60, `${half}%`);
  await p.selectOption('#sharp', '1.5'); is('less sharp, and the canvas is made anew', await cost(), { sharp: 1.5, sized: 1.5, said: '30,1.5×', log: 'sharp' });
  // A room that waits for others is one already.
  await q(async () => { window.room = await Room.open({ game: 'g', version: 1, name: 'A', meet: { open: async () => ({ code: 'ABCDE', tell() {}, close() {} }), join: async () => { throw 0; } } }); });
  is('with friends there is no limit', await cost(), { fps: 30, limit: 0 });
  const friends = await rate(); check('so that every picture is drawn', friends > 95, `${friends}%`);
  await q(() => { window.room.leave(); window.room.leave(); }); is('and afterwards there is', await cost(), { limit: 30 });
  await q(() => { picture.together = true; }); is('nor with friends in another way', await cost(), { limit: 0 });
  await load(p); is('the next visit has the same', await cost(), { fps: 30, sharp: 1.5 });
  await q(() => window.settings.host({ fps: 60, sharp: 1 })); is('the page around it can only take away', await cost(), { fps: 30, sharp: 1, log: 'sharp' });
  await q(() => window.settings.host({})); is('and gives it back', await cost(), { fps: 30, sharp: 1.5, log: 'sharp' });
  await p.click('#gear'); await p.click('#reset'); is('and back to the beginning', await cost(), { fps: 0, sharp: 2 });
  await p.context().close();
  check('a screen without more pixels has nothing to choose there', await run(() => document.querySelector('[data-if=sharp]').hidden));
}

// ---- a phone ----
const phone = await open({ hasTouch: true, isMobile: true, locale: 'fr' });
await phone.tap('#gear'); is('a phone has no keys to set, but may shake', await look(phone), { lang: 'en', front: 'settings', focus: gear, hidden: 'keys,pad' });
await phone.evaluate(() => { window.shell.controls.rumble(1, 0.1); }); await phone.tap('#rumble');
check('or not', await phone.evaluate(() => { window.shell.controls.rumble(1, 0.1); return window.buzzed; }) === 1);

await run(() => { window.settings.detach(); window.log.length = 0; }); await run(() => document.querySelector('#less').click());
check('let go, the panel does nothing', await run(() => window.log.length) === 0);
check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

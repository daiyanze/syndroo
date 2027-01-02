// Pages behind names, rows with one place for the focus, and buttons that ask twice: a panel without a `Shell`, as card games have it.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Choice, Controls, Menu, Pager, Shortcuts, Tabs } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
let open = true, vol = 5;
w.did = [];
const panel = () => (open ? q('#panel') : null), controls = new Controls({}, { on: () => !open });
const menu = new Menu(controls.pad, panel, () => keys.back()), keys = new Shortcuts(controls, { open: panel, back: () => { open = false; q('#panel').hidden = true; }, menu });
const level = new Choice(q('#level'), { of: ['easy', 'normal', 'hard'], usual: 'normal', row: true }), map = new Choice(q('#map'), { of: ['a', 'b', 'c', 'd'], usual: 'd', row: true }), hero = new Choice(q('#hero'), { of: [1, 2, 3] });
const tabs = new Tabs(q('#tabs'), { save: 'test-tab', change: (p) => w.did.push(p) });
const pager = new Pager(q('#grid'), { controls, keys: ['KeyZ', 'KeyX'], pad: ['l2', 'r2'] });
for (const id of ['start', 'quit', 'deep']) q('#' + id).onclick = () => w.did.push(id);
for (const b of document.querySelectorAll<HTMLElement>('[data-by]')) b.onclick = () => { vol += Number(b.dataset.by); };
Object.assign(w, { tabs, keys, pager, step: () => { controls.read(); menu.read(0.016); const a = document.activeElement as HTMLElement; return { tab: tabs.now, level: level.value, map: map.value, hero: hero.value, vol, focus: a.id || a.dataset.value || a.dataset.tab || '', did: w.did.splice(0).join(), open, quit: q('#quit').textContent }; }, reopen: () => { open = true; q('#panel').hidden = false; } });
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><style>body{margin:0}[hidden]{display:none!important}button{min-width:60px;height:30px}#panel>*{display:block}#grid{width:200px;height:40px;display:flex;overflow:hidden}#grid>*{flex:0 0 200px}#map{padding-left:200px}</style>
<section id="panel"><div id="tabs" data-hot="KeyE" data-hot-less="KeyQ" data-hot-pad="r1" data-hot-pad-less="l1"><button data-tab="game">Game</button><button data-tab="heroes">Heroes</button><button data-tab="more">More</button></div>
<div id="game"><button id="start" data-first>Start</button><div id="map" data-hot="Digit2" data-hot-pad="west"></div><div id="level" data-hot="Digit1"></div><div id="vol" data-row tabindex="0" data-hot="Digit3"><button data-by="-1">-</button><button data-by="1">+</button></div><button id="quit" data-sure="Again" data-hot="KeyR">Quit</button></div>
<div id="heroes"><div id="hero"></div><div id="grid"><div><button id="p1">p1</button></div><div><button id="p2">p2</button></div></div></div>
<div id="more"><button id="deep" data-hot="KeyR">deep</button><button id="clash1" data-hot="KeyU">1</button><button id="clash2" data-hot="KeyU">2</button></div><button id="back" data-back>Back</button></section>`;

const browser = await chromium.launch();
const wrong = [];
const page = await (await browser.newContext({ viewport: { width: 600, height: 500 }, hasTouch: true })).newPage();
page.on('pageerror', (e) => wrong.push(String(e)));
await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
const load = async () => { await page.goto('http://game.test/'); await page.addScriptTag({ content: code }); await page.evaluate(() => window.step()); };
await load();
const { keyboard } = page, run = (f, a) => page.evaluate(f, a), step = () => run(() => window.step());
const key = async (k) => { await keyboard.press(k); return step(); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

// ---- the keyboard without a Shell ----
is('Enter presses the first one while nothing has the focus', await key('Enter'), { did: 'start' });
is('an arrow shows where one is', await key('ArrowDown'), { focus: 'start' });
is('down leads to the row, on what is chosen', await key('ArrowDown'), { focus: 'd', map: 'd' });
is('at the end it stays', await key('ArrowRight'), { focus: 'd', map: 'd' });
is('to the side it chooses at once', await key('ArrowLeft'), { focus: 'c', map: 'c' });
is('the next row is never left out', await key('ArrowDown'), { focus: 'normal', level: 'normal' });
is('D is an arrow too', await key('KeyD'), { focus: 'hard', level: 'hard' });
is('a row of two buttons is one place as well', await key('ArrowDown'), { focus: 'vol' });
is('and goes up', await key('ArrowRight'), { vol: 6, focus: 'vol' }); is('and down', await key('ArrowLeft'), { vol: 5 });
is('a key goes round', await key('Digit1'), { level: 'easy', focus: 'vol' }); is('and is heard for the two buttons', await key('Digit3'), { vol: 6 });
check('Tab stops once in a row', JSON.stringify(await run(() => [...document.querySelectorAll('#level button')].map((b) => b.tabIndex))) === '[0,-1,-1]');

// ---- pages ----
is('a key turns the page', await key('KeyE'), { tab: 'heroes', did: 'heroes', focus: '1', level: 'easy' });
await key('ArrowRight'); is('a grid has a place for each', await key('Enter'), { hero: 2, focus: '2' });
is('the other way back, to where one was', await key('KeyQ'), { tab: 'game', focus: 'vol' });
is('and again', await key('KeyE'), { focus: '2', hero: 2 });
await key('KeyX'); check('a Pager in there has its own keys', await page.waitForFunction(() => window.pager.page === 1, null, { timeout: 3000 }).then(() => true, () => false)); is('and does not change the page', await step(), { tab: 'heroes' });
await page.tap('[data-tab=more]'); await page.waitForFunction(() => window.tabs.now === 'more', null, { timeout: 5000 }).catch(() => {}); is('a finger presses the name', await step(), { tab: 'more' });
await load(); is('the page is kept', await step(), { tab: 'more' });
await run(() => document.querySelector('[data-tab=more]').focus()); is('on the names the arrows turn', await key('ArrowLeft'), { tab: 'heroes', focus: 'heroes' }); await key('ArrowLeft');

// ---- asking twice ----
// Both from within the page, as a busy machine may need half a second for each from outside, and then the second is not at once.
const [once, twice] = await run(() => [0, 1].map(() => { for (const type of ['keydown', 'keyup']) document.activeElement.dispatchEvent(new KeyboardEvent(type, { key: 'r', code: 'KeyR', bubbles: true, cancelable: true })); return window.step(); }));
is('the first press asks', once, { did: '', quit: 'Again', tab: 'game' }); is('one that comes at once is the same', twice, { did: '', quit: 'Again' });
await page.waitForTimeout(300); is('the second one does it', await key('KeyR'), { did: 'quit', quit: 'Quit' });
await page.click('#quit'); is('so it is with a click', await step(), { did: '', quit: 'Again' });
await page.waitForFunction(() => document.getElementById('quit').textContent === 'Quit', null, { timeout: 6000 }); check('after a while it is as before', !(await page.getAttribute('#quit', 'data-asking')));
await page.focus('#quit'); await keyboard.down('Enter'); await page.waitForTimeout(300); await keyboard.down('Enter'); await keyboard.down('Enter'); await keyboard.up('Enter'); is('holding Enter is not pressing twice', await step(), { did: '', quit: 'Again' });
is('Escape goes back', await key('Escape'), { open: false }); await run(() => window.reopen()); is('and nobody is asked any more', await step(), { quit: 'Quit' });

// ---- gamepad ----
await run(() => { window.gamepad = { id: 'Xbox', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; document.getElementById('start').focus(); });
const press = async (i) => { await run((i) => { window.gamepad.buttons[i] = { pressed: true, value: 1 }; }, i); const s = await step(); await run((i) => { window.gamepad.buttons[i] = { pressed: false, value: 0 }; }, i); await step(); return s; };
is('the cross goes down', await press(13), { focus: 'd' }); is('and chooses', await press(14), { map: 'c', focus: 'c' }); is('the shoulder turns the page', await press(5), { tab: 'heroes' }); is('and back', await press(4), { tab: 'game', focus: 'c' });

// ---- the check ----
const found = await run(() => window.keys.check({ far: 3, rows: 5 }).map((t) => t.text));
check('it finds two of one key on a page that is not open', found.some((t) => /^KeyU is on #clash1 and #clash2, on page more$/.test(t)), JSON.stringify(found));
check('one key on two pages is fine', !found.some((t) => t.startsWith('KeyR')), JSON.stringify(found));
check('it counts the rows', found.some((t) => t === '#panel has 7 rows of buttons'), JSON.stringify(found));
is('and leaves all as it was', await step(), { tab: 'game', did: '' });
const far = await run(() => { document.getElementById('quit').removeAttribute('data-hot'); return window.keys.check({ far: 3 }).filter((t) => t.what === 'far').map((t) => `${t.on} ${t.text}`); });
check('it says what is far away', far.includes('keys #quit is 4 presses away with the arrow keys') && far.includes('pad #quit is 4 presses away with a gamepad'), JSON.stringify(far));

check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

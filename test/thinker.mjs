// Long thinking in a thread of its own, and the pictures of what computer players see, in a real browser.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const text = async (contents, format) => (await build({ stdin: { contents, resolveDir: '.', loader: 'ts' }, bundle: true, format, globalName: 'syn', write: false })).outputFiles[0].text;
const page1 = await text("export { Thinker } from './src/thinker'; export { showMind, showWay } from './src/reveal'; export { Grid } from './src/grid'; export { newMind, wits } from './src/mind';", 'iife');
// It takes a while over what it is asked, and then tells it backwards.
const worker = await text("import { thinksFor } from './src/thinker'; thinksFor((q: { word: string; ms: number }) => { const end = Date.now() + q.ms; while (Date.now() < end); return [...q.word].reverse().join(''); });", 'iife');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 300, height: 200 } });
  await page.setContent('<canvas width="300" height="200"></canvas>');
  await page.addScriptTag({ content: page1 });
  const out = await page.evaluate(async (source) => {
    const { Thinker } = window.syn, said = [], wait = (ms) => new Promise((f) => setTimeout(f, ms)), until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await wait(20); };
    const t = new Thinker(source, () => 'here'), r = {};
    let frames = 0, on = true; const count = () => { frames++; if (on) requestAnimationFrame(count); }; requestAnimationFrame(count);
    t.ask({ word: 'abc', ms: 500 }, (a) => said.push(a)); r.busy = t.busy;
    await until(() => said.length); on = false; r.first = [...said]; r.frames = frames; r.idle = !t.busy;
    // The second question takes the place of the first.
    t.ask({ word: 'old', ms: 400 }, (a) => said.push(a)); t.ask({ word: 'new', ms: 10 }, (a) => said.push(a));
    await until(() => said.length > 1); await wait(600); r.second = said.slice(1);
    t.ask({ word: 'gone', ms: 50 }, (a) => said.push(a)); t.stop(); await wait(300); r.stopped = said.length === 2 && !t.busy;
    t.ask({ word: 'again', ms: 0 }, (a) => said.push(a)); await until(() => said.length > 2); r.third = said[2]; t.end();
    const none = new Thinker('', (q) => `${q} here`), got = []; none.ask('x', (a) => got.push(a)); none.ask('y', (a) => got.push(a)); r.sync = got.length; await until(() => got.length); await wait(150); r.none = got;
    const Real = window.Worker, bad = []; window.Worker = class { constructor() { throw new Error('not allowed'); } };
    const shut = new Thinker(source, () => 'here'); shut.ask({}, (a) => bad.push(a)); await until(() => bad.length); window.Worker = Real;
    const broken = new Thinker('throw new Error("no")', () => 'here too'); broken.ask({}, (a) => bad.push(a)); await until(() => bad.length > 1); r.bad = bad; r.apart = [t.apart, none.apart, shut.apart, broken.apart];
    return r;
  }, worker);
  check('it thinks while the page goes on', out.busy && out.idle && out.first.join() === 'cba' && out.frames > 8, JSON.stringify(out));
  check('a new question takes the place of the old one', out.second.join() === 'wen', out.second.join());
  check('it can be stopped, and asked again', out.stopped && out.third === 'niaga');
  check('without a worker it thinks on the page, but not at once', out.sync === 0 && out.none.join() === 'y here', JSON.stringify(out));
  check('so it does where workers are not allowed or do not run', out.bad.join() === 'here,here too' && out.apart.join() === 'true,false,false,false', JSON.stringify(out));

  // A page whose rules forbid workers only says so after one was made.
  const strict = await browser.newPage();
  await strict.route('http://strict.test/', (r) => r.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "worker-src 'none'" }, body: `<script>${page1}</script>` }));
  await strict.goto('http://strict.test/');
  check('also where the page forbids them', await strict.evaluate((source) => new Promise((f) => { new window.syn.Thinker(source, () => 'here').ask({ word: 'a', ms: 0 }, f); setTimeout(() => f('nothing'), 5000); }), worker) === 'here');

  const seen = await page.evaluate(() => {
    const { Grid, newMind, wits, showMind, showWay } = window.syn, g = document.querySelector('canvas').getContext('2d'), grid = new Grid(30, 20), at = (x, y) => [...g.getImageData(x * 10 + 5, y * 10 + 5, 1, 1).data];
    grid.fill(15, 5, 1, 10, 1);
    const w = { ...wits(0.5), far: 12, view: 0.6 }, m = newMind(0), me = { x: 10.5, y: 10.2 };
    const clean = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 300, 200); g.setTransform(10, 0, 0, 10, 0, 0); };
    clean(); showMind(g, m, me, { w, walls: grid });
    const r = { front: at(13, 9)[3], behind: at(7, 9)[3], wall: at(18, 9)[3], side: at(11, 14)[3] };
    clean(); m.yaw = 0; showMind(g, m, me, { w, walls: grid, turn: -Math.PI / 2 }); r.up = [at(11, 5)[3], at(13, 9)[3]];
    clean(); m.yaw = 0; m.hint = [25.5, 2.5]; m.hintT = 2; showMind(g, m, me, { w, walls: grid, path: [[3.5, 18.5]], text: 'X' }); r.hint = at(25, 2)[3];
    r.same = g.globalAlpha === 1 && g.getLineDash().length === 0;
    clean(); const way = grid.way(2, 2); grid.work(); showWay(g, grid, way); r.way = [at(2, 2), at(28, 18), at(15, 8)];
    return r;
  });
  check('one sees what it sees, and not behind walls', seen.front > 20 && !seen.behind && !seen.wall && !seen.side && seen.up[0] > 20 && !seen.up[1], JSON.stringify(seen));
  check('and where it believes somebody to be', seen.hint > 50 && seen.same, JSON.stringify(seen));
  check('a way is yellow near its goal, blue far off and nowhere in a wall', seen.way[0][0] > seen.way[0][2] && seen.way[1][2] > seen.way[1][0] && seen.way[2][3] === 0, JSON.stringify(seen.way));
} finally { await browser.close(); }
if (failures) { console.log(`${failures} failed`); process.exit(1); }

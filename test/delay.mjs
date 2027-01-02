// Canvases with low delay: they are made the way they have to be, and look no different. Whether they are any sooner only a real screen can tell.
import { build } from 'esbuild';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const script = (await build({ stdin: { contents: "export { flat } from './src'; export { Blocks, Stage } from './src/solid';", resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', globalName: 'S', write: false })).outputFiles[0].text;
const server = createServer((q, a) => { a.writeHead(200, { 'content-type': q.url === '/s.js' ? 'text/javascript' : 'text/html' }); a.end(q.url === '/s.js' ? script : '<!doctype html><body style="background:#0f0"><script src="s.js"></script>'); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage(), wrong = [], chrome = browser.browserType().name() === 'chromium';
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/GPU stall|software WebGL|readback operations/i.test(m.text())) wrong.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}`);

  // What each canvas was asked for, whatever the browser makes of it.
  await page.evaluate(() => {
    window.asked = new WeakMap();
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, how) { if (!asked.has(this)) asked.set(this, { kind, ...how }); return real.call(this, kind, how); };
  });
  const flat = await page.evaluate(() => [undefined, {}, { lowDelay: true }, { lowDelay: true, seeThrough: true }, { seeThrough: false }].map((how) => {
    const c = Object.assign(document.createElement('canvas'), { width: 20, height: 20 }), g = S.flat(c, how);
    g.fillStyle = '#e33'; g.fillRect(0, 0, 10, 20);
    const { alpha, desynchronized } = asked.get(c);
    return { alpha, low: desynchronized, got: g.getContextAttributes?.().desynchronized, left: [...g.getImageData(5, 5, 1, 1).data].join(), right: g.getImageData(15, 5, 1, 1).data[3] };
  }));
  // WebKit takes `alpha: false`, but what was not drawn still reads as see-through. There only what it was asked for can be told.
  const how = (i, alpha, low) => flat[i].alpha === alpha && flat[i].low === low && flat[i].left === '238,51,51,255' && (flat[i].right === (alpha ? 0 : 255) || !chrome);
  check('a flat canvas is as ever unless it is asked for', how(0, true, false) && how(1, true, false), JSON.stringify(flat));
  check('one with low delay is solid, so that menus may lie over it', how(2, false, true), JSON.stringify(flat[2]));
  check('both can be chosen apart', how(3, true, true) && how(4, false, false), JSON.stringify(flat));
  if (chrome) check('the browser takes it', flat[2].got === true && flat[0].got === false, JSON.stringify(flat));
  check('a canvas that is used in another way is told', await page.evaluate(() => { const c = document.createElement('canvas'); c.getContext('webgl2'); try { S.flat(c); return false; } catch (e) { return /2D/.test(String(e)); } }));

  const solid = await page.evaluate(async () => {
    const out = [];
    for (const how of [undefined, {}, { lowDelay: true }]) {
      const c = document.body.appendChild(document.createElement('canvas')), stage = new S.Stage(c, [30, 21], 512, how);
      stage.resize(240, 160);
      stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 12 });
      stage.air('#8fa3d9');
      const bits = new S.Blocks(stage, 20);
      const draw = (x) => { bits.begin(); for (let i = 0; i < 8; i++) bits.put(x + i - 4, 0, i % 3, 0.8, 0.4 + i * 0.3, 0.8, '#ff7aa8'); bits.end(); stage.lookDown({ x: 0, z: 0, tall: 5 }); stage.render(); };
      draw(3); draw(0);
      const first = c.toDataURL();
      // Long after, when a canvas that does not keep its picture has lost it.
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      const { alpha, desynchronized: low, preserveDrawingBuffer: keeps, antialias } = asked.get(c), gl = c.getContext('webgl2').getContextAttributes();
      const m = new Image(); m.src = first; await m.decode(); const t = document.createElement('canvas').getContext('2d'); t.drawImage(m, 0, 0);
      const colors = new Set(new Uint32Array(t.getImageData(0, 0, 240, 150).data.buffer)).size;
      out.push({ first, colors, kept: c.toDataURL() === first, alpha, low, keeps, antialias, got: gl.desynchronized, gotAlpha: gl.alpha, smooth: gl.antialias });
      c.remove();
    }
    return out;
  });
  const told = JSON.stringify(solid.map(({ first, ...s }) => ({ ...s, first: first.length })));
  const [plain, empty, low] = solid;
  check('a stage is as ever unless it is asked for', [plain, empty].every((s) => !s.low && !s.keeps && (!chrome || !s.kept)) && plain.first === empty.first, told);
  check('one with low delay is solid, smooth and keeps its picture', low.low && low.alpha === false && low.gotAlpha === false && low.smooth === plain.smooth && low.keeps && low.kept, told);
  if (chrome) check('the browser takes that too', low.got === true && plain.got === false, told);
  check('and it looks the same to the pixel', low.first === plain.first && low.colors > 5, told);
  // As Chrome in the Android emulator: a solid WebGL canvas with low delay stays empty, without an error.
  await page.reload();
  const broken = await page.evaluate(() => {
    const asked = new WeakMap();
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, how) { if (!asked.has(this)) asked.set(this, { ...how }); const g = real.call(this, kind, how); if (kind === 'webgl2' && how?.desynchronized && !how.alpha) g.clear = () => {}; return g; };
    const c = document.createElement('canvas'), stage = new S.Stage(c, [30, 21], 0, { lowDelay: true }), gl = c.getContext('webgl2'), p = new Uint8Array(4);
    HTMLCanvasElement.prototype.getContext = real;
    stage.resize(64, 64); stage.air('#f00'); stage.lookDown({ x: 0, z: 0, tall: 5 }); stage.render();
    gl.readPixels(5, 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
    return { p: [...p], alpha: asked.get(c).alpha, low: asked.get(c).desynchronized };
  });
  check('where a solid one stays empty, a stage takes one that is not', broken.alpha && broken.low && broken.p[0] > 200 && broken.p[3] === 255, JSON.stringify(broken));
  check('nothing is complained about', !wrong.length, wrong.slice(0, 5).join(' | '));
} finally { await browser.close(); server.close(); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

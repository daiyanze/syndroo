// The docs tell the truth: their code passes the type check, their links lead somewhere, both
// languages have the same parts, and every example runs.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };

{
  // Inside the package, so that 'syndroo' means this very engine.
  const dir = 'test/out/snippets';
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let n = 0;
  /** The front pages on GitHub are checked along. */
  const text = (lang, f) => readFileSync(f === 'README.md' ? (lang === 'en' ? f : 'README.zh.md') : `docs/${lang}/${f}`, 'utf8');
  for (const lang of ['zh', 'en']) for (const f of [...readdirSync(`docs/${lang}`), 'README.md']) {
    let i = 0;
    for (const [, given, code] of text(lang, f).matchAll(/(?:<!-- given: (.*?) -->\n)?```ts\n([\s\S]*?)```/g)) { n++; writeFileSync(`${dir}/${lang}-${f.slice(0, -3)}-${++i}.ts`, `${given ?? ''}\n${code}\nexport {};\n`); }
  }
  writeFileSync(`${dir}/tsconfig.json`, JSON.stringify({ extends: '../../../tsconfig.json', include: ['*.ts'] }));
  let said = '';
  try { execFileSync('node_modules/.bin/tsc', ['-p', dir]); } catch (e) { said = String(e.stdout); }
  check(`the ${n} pieces of code in the docs pass the type check`, n > 30 && !said, said);
}
{
  const odd = [];
  for (const f of readdirSync('docs/zh')) {
    const [a, b] = ['zh', 'en'].map((l) => (existsSync(`docs/${l}/${f}`) ? readFileSync(`docs/${l}/${f}`, 'utf8') : ''));
    for (const part of [/^#+ /gm, /^```\w*/gm, /^::\w+ ?\w*/gm, /^\|/gm, /^- /gm]) { const [x, y] = [a, b].map((t) => (t.match(part) ?? []).join()); if (x !== y) odd.push(`${f} ${part}`); }
  }
  check('both languages have the same parts', !odd.length, odd.join(' | '));
}
const pages = ['zh', 'en'].flatMap((l) => readdirSync(`docs/out/${l}`).filter((f) => f.endsWith('.html')).map((f) => `${l}/${f}`));
{
  const html = new Map(pages.map((p) => [p, readFileSync(`docs/out/${p}`, 'utf8')])), odd = [];
  for (const [p, text] of html) for (const [, to] of text.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^https?:/.test(to)) continue;
    const [file, id] = decodeURI(to).split('#'), at = file ? posix.join(posix.dirname(p), file) : p;
    if (!existsSync(`docs/out/${at}`) || (id && !html.get(at)?.includes(`id="${id}"`))) odd.push(`${p}: ${to}`);
  }
  check('every link inside the docs leads somewhere', !odd.length, odd.join(' | '));
  check('a wrong address gets a page of its own', existsSync('docs/out/404.html') && !readFileSync('docs/out/404.html', 'utf8').includes('location'));
  const names = [...`${readFileSync('src/index.ts', 'utf8')}${readFileSync('src/solid/index.ts', 'utf8')}${readFileSync('src/solid/webgpu.ts', 'utf8')}${readFileSync('src/lan/index.ts', 'utf8')}${readFileSync('src/mods/index.ts', 'utf8')}${readFileSync('src/wasm/index.ts', 'utf8')}`.matchAll(/\{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
  check('everything the engine exports is on the API page', names.length > 50 && names.every((n) => html.get('en/api.html').includes(`id="${n}"`)));
}
{
  // What AI assistants read: the same pages as Markdown.
  const files = ['llms.txt', 'llms-full.txt', ...['zh', 'en'].flatMap((l) => readdirSync(`docs/out/${l}`).filter((f) => f.endsWith('.md')).map((f) => `${l}/${f}`))];
  const odd = [];
  for (const f of files) {
    const text = readFileSync(`docs/out/${f}`, 'utf8');
    if (/^::|<!-- given|\{\{/m.test(text)) odd.push(`${f} is not filled in`);
    if (f === 'llms-full.txt') continue;   // Its pages keep the links they have on their own.
    for (const [, to] of text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/\]\(([^)]+)\)/g)) {
      const at = to.startsWith('https://syndroo.com/') ? to.slice(20) : /^https?:/.test(to) ? '' : posix.join(posix.dirname(f), to.split('#')[0] || posix.basename(f));
      if (at && ![at, `${at}.html`].some((x) => existsSync(`docs/out/${x}`))) odd.push(`${f}: ${to}`);
    }
  }
  const list = readFileSync('docs/out/llms.txt', 'utf8');
  for (const f of readdirSync('docs/en')) if (!list.includes(`/en/${f})`)) odd.push(`${f} is not in llms.txt`);
  const all = readFileSync('docs/out/llms-full.txt', 'utf8');
  for (const f of readdirSync('docs/demos').filter((f) => f.includes('.'))) if (!all.includes(`\`${f}\`:`)) odd.push(`${f} is not shown`);
  check('the docs for AI assistants are whole and their links lead somewhere', files.length > 30 && !odd.length, odd.join(' | '));
}

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const server = createServer((q, a) => {
  const f = join('docs/out', new URL(q.url, 'http://x').pathname);
  if (!existsSync(f)) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'text/plain' }); a.end(readFileSync(f));
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const eye = await browser.newPage();
/** How many colours a picture has. One that stayed empty has only one. */
const colors = (png) => eye.evaluate(async (src) => { const m = new Image(); m.src = src; await m.decode(); const g = Object.assign(document.createElement('canvas'), { width: m.width, height: m.height }).getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0); return new Set(new Uint32Array(g.getImageData(0, 0, m.width, m.height).data.buffer)).size; }, `data:image/png;base64,${png.toString('base64')}`);
let wrong = [];
page.on('pageerror', (e) => wrong.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
for (const d of readdirSync('docs/demos').filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3))) {
  wrong = [];
  await page.goto(`${base}/demos/${d}.en.html`);
  let n = 0;
  // Some show nothing for a moment.
  for (let i = 0; i < 10 && n < 2; i++) { await page.waitForTimeout(250); n = await colors(await page.screenshot({ clip: { x: 90, y: 40, width: 500, height: 240 } })); }
  // The WebKit of Playwright connects nothing on a LAN, see test/repo.mjs, so there it can only say so.
  if (d === 'teams' && browser.browserType().name() === 'webkit') console.log('SKIP  the example teams connects all five: no connection comes about');
  else if (d === 'teams') check('the example teams connects all five', await page.waitForFunction(() => document.querySelectorAll('#guest .team > *').length === 5, null, { timeout: 30000 }).then(() => true, () => false), await page.locator('#note').textContent());
  if (d === 'nearby') {
    const line = (text) => page.waitForFunction((t) => document.querySelector('#list').textContent === t, text, { timeout: 10000 }).then(() => true, () => false), first = await line('Ann 1/3, come in');
    await page.click('#lock');
    check('the example nearby lists a room and what becomes of it', first && await line('Ann 1/3, has begun'), await page.locator('#list').textContent());
  }
  await page.mouse.click(380, 150);
  for (const k of ['KeyD', 'Space']) await page.keyboard.press(k, { delay: 60 });
  check(`the example ${d} runs`, !wrong.length && n > 1, `${wrong.join(' | ')} ${n} colours`);
}
await page.setViewportSize({ width: 390, height: 800 });
{
  const wide = [];
  wrong = [];
  for (const p of pages) {
    await page.goto(`${base}/${p}`);
    // The example of mods fetches its own script. Safari calls it an error when one leaves before that has come.
    for (const f of page.frames()) if (f.url().includes('/demos/mods.')) { await f.waitForSelector('#game iframe', { state: 'attached' }); }
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(p);
  }
  check('no page is wider than a phone', !wide.length && !wrong.length, [...wide, ...wrong].join(' | '));
}
await page.setViewportSize({ width: 1200, height: 800 });
{
  await page.goto(`${base}/en/index.html`);
  const before = await page.evaluate(() => document.body.innerHTML);
  await page.click('#eye');
  await page.waitForTimeout(300);
  check('the home page shows itself as the engine sees it', await page.locator('canvas[data-eye]').count() === 1);
  await page.click('#play');
  await page.waitForFunction(() => window.__hop?.state().ready);
  const s = await page.evaluate(() => window.__hop.state());
  check('and one can play on it', s.stars > 3 && await page.locator('canvas[data-eye]').count() === 0, JSON.stringify(s));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__hop);
  check('after which it is as it was', (await page.evaluate(() => document.body.innerHTML)) === before);
}
{
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`${base}/en/start.html`);
  const light = await ground();
  await page.click('#dark');
  const dark = await ground();
  await page.goto(`${base}/zh/start.html`);
  check('the button makes the docs dark, and the next page stays so', dark !== light && await ground() === dark && await page.getAttribute('#dark', 'aria-pressed') === 'true');
  await page.click('#dark');
  const back = await ground();
  await page.emulateMedia({ colorScheme: 'dark' });
  // The page hears of the change with its next frame.
  const told = await page.waitForSelector('#dark[aria-pressed=true]', { timeout: 3000 }).then(() => true, () => false);
  check('pressed back, it follows the system again', back === light && await ground() === dark && told, [back, light, await ground(), dark, told].join(' '));
}
await browser.close();
server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

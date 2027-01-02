// Opens `page.ts` in a real browser, does what it asks for and prints what it found. Build the docs first.
//   bun test/phone/run.mjs chrome    Chrome on this computer, made to look like a phone; for working on the page itself
//   bun test/phone/run.mjs safari    Safari on this Mac, through safaridriver
//   bun test/phone/run.mjs iphone    Safari in the simulator that is booted; Xcode does the touching, see ios/
//   bun test/phone/run.mjs android   Chrome in the emulator or on the phone that adb knows
// A simulator at times draws nothing, plays nothing or takes no touch. The page sees that without the engine and says so,
// the run ends with 2, and `… iphone again` or `… android again` restarts the simulator first.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const how = process.argv[2] ?? 'chrome', out = `test/out/phone${process.argv[3] === 'again' ? '/again' : ''}`, PORT = 8098, me = `?auto&run=${process.pid}`, url = `http://localhost:${PORT}/check.html${me}`;
const playwright = () => import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const CHROME = 'com.android.chrome/com.google.android.apps.chrome.Main';
/** None of these may take forever: while one runs, nothing else here does. */
const sh = (what, a, ms = 30000, more = {}) => execFileSync(what, a, { encoding: 'utf8', timeout: ms, killSignal: 'SIGKILL', ...more });
const adb = (...a) => sh('adb', ['shell', ...a]);
mkdirSync(out, { recursive: true });

// ---- the page, and what it says ----
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const EAR = '<script>addEventListener("error",(e)=>parent.postMessage({wrong:String(e.message)},"*"));addEventListener("unhandledrejection",(e)=>parent.postMessage({wrong:String(e.reason)},"*"));const w=console.error;console.error=(...a)=>{parent.postMessage({wrong:a.join(" ")},"*");w(...a)}</script>';
const BLIND = '<script>{const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,h){return real.call(this,k,k==="2d"?{...h,willReadFrequently:true}:h)}}</script>';
let why = '', failures = 0, passes = 0, n = 0, now = '', ended = false, hung = new Set(), hangs = [], born = Date.now(), told = Date.now();
const asked = [];
let last = 0;
const hear = (r) => {
  if (r.id <= last) return;
  last = r.id;
  told = Date.now();
  if (r.about) console.log(`ON    ${r.about}  ${r.size.join(' ')}${r.secure ? '' : '  not secure'}`);
  else if (r.ask) { console.log(`      ${r.ask}`); n++; now = `${n} ${r.ask}`; asked.push(r.ask); }
  else if (r.broke) why = r.broke;
  else if (r.shot) setTimeout(() => {
    const d = sh('adb', ['exec-out', 'screencap'], 30000, { encoding: 'buffer', maxBuffer: 1 << 26 }), w = d.readUInt32LE(0), h = d.readUInt32LE(4), off = d.length - w * h * 4, many = {};
    for (let y = 0; y < 12; y++) { let line = ''; for (let x = 0; x < 6; x++) { const i = off + (Math.floor((y + 0.5) * h / 12) * w + Math.floor((x + 0.5) * w / 6)) * 4; line += ` ${d.subarray(i, i + 3).toString('hex')}`; } console.log(`probe shot ${r.shot}${line}`); }
  }, 1500);
  else if (r.done) { ended = true; now = `${++n} done`; }
  else { if (r.ok === false) failures++; else if (r.ok) passes++; console.log(`${r.ok === null ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.more ? `  ${r.more}` : ''}`); }
};
const server = createServer((q, a) => {
  const at = new URL(q.url, 'http://x').pathname;
  // A page that an earlier run left open still talks.
  if (at === '/report') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { a.end(); if (q.url.endsWith(me)) hear(JSON.parse(b)); }); return; }
  // Each of them gets no answer the first time.
  if (at === '/hang.png') { const say = (what) => hangs.push(`${what}${q.url.split('?')[1]} ${((Date.now() - born) / 1000).toFixed(1)}`); say(hung.has(q.url) ? 'again ' : 'asked '); q.socket.once('close', () => say('let go ')); }
  if (at === '/hang.png' && !hung.has(q.url)) { hung.add(q.url); return; }
  if (at === '/start') { a.writeHead(302, { location: url }); a.end(); return; }
  if (at === '/next') { a.end(now); return; }
  if (at === '/demos.json') { a.end(JSON.stringify(readdirSync('docs/demos').filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)))); return; }
  try { let b = readFileSync(`docs/out${at === '/hang.png' ? '/demos/files/stand.png' : at}`); if (q.url.includes('?heard')) b = `<!doctype html>${EAR}${q.url.endsWith('&blind') ? BLIND : ''}${b}`; a.writeHead(200, { 'content-type': types[at.split('.').pop()] ?? 'text/plain' }); a.end(b); } catch { a.writeHead(404); a.end(); }
}).listen(PORT);

// ---- hands ----
/** Touches that go through the browser as a finger's do, so that it may scroll, zoom or click by itself. */
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) });
  const middle = async (name) => { const b = await page.getByLabel(name, { exact: true }).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const press = async (name) => { const at = await middle(name); await send('touchStart', at); await wait(60); await send('touchEnd'); };
  return { press, async push(name) { const [x, y] = await middle(name); await send('touchStart', [x, y]); for (let i = 1; i <= 10; i++) { await send('touchMove', [x + i * 8, y]); await wait(16); } await wait(300); await send('touchEnd'); },
    async fling(name) { const [x, y] = await middle(name); await send('touchStart', [x, y + 60]); for (let i = 1; i <= 8; i++) { await send('touchMove', [x, y + 60 - i * 16]); await wait(8); } await send('touchEnd'); } };
}
/** An emulator that is busy may not do what it is told the first time. */
async function sure(act, done, secs = 40) {
  for (let i = 0; i < secs; i++) { if (i % 10 === 0) act(); await wait(1000); if (done()) return; }
  throw new Error(`the device does not obey: ${act}`);
}
/**
 * A phone says that it has begun long before it is done with it. Until then Android may cover the page or close the
 * browser, and an iPhone stands still for seconds. The simulator of an iPhone runs as programs of this computer.
 */
async function calm() {
  const at = Date.now(), busy = () => {
    if (how === 'iphone') { const t = cpus().map((c) => c.times); return { idle: t.reduce((a, b) => a + b.idle, 0), all: t.reduce((a, b) => a + b.idle + b.user + b.sys + b.nice + b.irq, 0) }; }
    const t = adb('cat', '/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
    return { idle: t[3] + t[4], all: t.reduce((a, b) => a + b) };
  };
  for (let quiet = 0, was = busy(); quiet < 4 && Date.now() - at < 180000;) { await wait(2500); const is = busy(); quiet = (is.idle - was.idle) / (is.all - was.all) > 0.6 ? quiet + 1 : 0; was = is; }
  console.log(`      waited ${Math.round((Date.now() - at) / 1000)} s for the device to calm down`);
}
const hands = {
  async chrome() {
    const { chromium } = await playwright(), browser = await chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage();
    await page.goto(url);
    const see = (state) => page.evaluate((state) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); }, state);
    return { ...(await fingers(page)), type: (t) => page.keyboard.type(t), turn: (on) => page.setViewportSize(on ? { width: 780, height: 390 } : { width: 390, height: 780 }), async leave() { await see(true); await wait(500); await see(false); }, shot: (name) => page.screenshot({ path: `${out}/${name}.png` }), close: () => browser.close() };
  },
  async android() {
    await calm();
    console.log(`      ${adb('getprop', 'ro.product.model').trim()}, Chrome ${/versionName=(\S+)/.exec(adb('dumpsys', 'package', 'com.android.chrome'))?.[1]}`);
    sh('adb', ['reverse', `tcp:${PORT}`, `tcp:${PORT}`]);
    adb('settings', 'put', 'system', 'accelerometer_rotation', '0');
    adb('settings', 'put', 'system', 'user_rotation', '0');
    // Otherwise a new Chrome asks its own questions over the page.
    adb('am', 'set-debug-app', '--persistent', 'com.android.chrome');
    adb(`echo '_ --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line`);
    adb('pm', 'grant', 'com.android.chrome', 'android.permission.POST_NOTIFICATIONS');
    adb('am', 'force-stop', 'com.android.chrome');
    adb('am', 'start', '-n', CHROME, '-a', 'android.intent.action.VIEW', '-d', 'about:blank');
    sh('adb', ['forward', 'tcp:8096', 'localabstract:chrome_devtools_remote']);
    const { chromium } = await playwright();
    let browser;
    // `noDefaults`, or the page would believe that it is always looked at.
    for (let i = 0; !browser; i++) try { browser = await chromium.connectOverCDP('http://localhost:8096', { noDefaults: true }); } catch (e) { if (i > 30) throw e; await wait(1000); }
    const context = browser.contexts()[0], page = context.pages()[0] ?? await context.newPage();
    await page.goto(url);
    return {
      ...(await fingers(page)), type: async (t) => { adb('input', 'text', t); },
      // What goes through the browser arrives too slowly here to be a throw. Android itself is quick; the list lies in the middle of the screen.
      async fling() { const [w, h] = /(\d+)x(\d+)/.exec(adb('wm', 'size').split('\n').filter(Boolean).pop()).slice(1).map(Number); adb('input', 'swipe', ...[w / 2, h * 0.63, w / 2, h * 0.45, 120].map((v) => String(Math.round(v)))); },
      turn: (on) => sure(() => adb('wm', 'user-rotation', 'lock', on ? '1' : '0'), () => /mCurrentRotation=ROTATION_(\d+)/.exec(adb('dumpsys', 'window', 'displays'))?.[1] === (on ? '90' : '0')),
      async leave() {
        const front = () => /ResumedActivity.*com\.android\.chrome/.test(adb('dumpsys', 'activity', 'activities'));
        await sure(() => adb('input', 'keyevent', 'KEYCODE_HOME'), () => !front());
        await wait(3000);
        await sure(() => adb('am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-n', CHROME), front);
      },
      shot: async (name) => writeFileSync(`${out}/${name}.png`, sh('adb', ['exec-out', 'screencap', '-p'], 30000, { encoding: 'buffer', maxBuffer: 1 << 26 })), close: () => browser.close(),
    };
  },
  async safari() {
    const driver = spawn('safaridriver', ['-p', '8097'], { stdio: 'inherit' }), base = 'http://localhost:8097/session';
    const call = async (method, path, body) => { const r = await (await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json(); if (r.value?.error) throw new Error(`${path}: ${r.value.message}`); return r.value; };
    let s;
    for (let i = 0; !s; i++) try { s = `/${(await call('POST', '', { capabilities: { alwaysMatch: { browserName: 'safari' } } })).sessionId}`; } catch (e) { if (i > 10) throw e; await wait(1000); }
    await call('POST', `${s}/url`, { url });
    return {
      async press(name) { const e = Object.values(await call('POST', `${s}/element`, { using: 'css selector', value: `[aria-label="${name}"]` }))[0]; await call('POST', `${s}/element/${e}/click`, {}); },
      type: (t) => call('POST', `${s}/actions`, { actions: [{ type: 'key', id: 'k', actions: [...t].flatMap((c) => [{ type: 'keyDown', value: c }, { type: 'keyUp', value: c }]) }] }),
      shot: async (name) => writeFileSync(`${out}/${name}.png`, Buffer.from(await call('GET', `${s}/screenshot`), 'base64')),
      async close() { await call('DELETE', s).catch(() => {}); driver.kill(); },
    };
  },
  /** The test in ios/ looks at `/next` by itself. */
  async iphone() {
    await calm();
    const id = Object.values(JSON.parse(sh('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], 60000)).devices).flat()[0]?.udid;
    if (!id) throw new Error('no simulator is booted');
    execFileSync('xcodegen', ['-q'], { cwd: 'test/phone/ios' });
    // Everything Xcode keeps is large, so only the pictures go to the rest.
    const log = `${out}/xcode.log`, kept = `${mkdtempSync(join(tmpdir(), 'iphone-'))}/r.xcresult`;
    const x = spawn('sh', ['-c', `exec xcodebuild test -project test/phone/ios/Check.xcodeproj -scheme Check -destination id=${id} -resultBundlePath ${kept} CODE_SIGNING_ALLOWED=NO > ${log} 2>&1`], { stdio: 'inherit' });
    let over = false;
    x.on('exit', () => { over = true; });
    return { alone: true, over: () => over, shot: (name) => promisify(execFile)('xcrun', ['simctl', 'io', id, 'screenshot', `${out}/${name}.png`], { timeout: 20000 }), async close() {
      // The test hears that it is over, or what it kept would be lost.
      now = `${++n} done`;
      for (let i = 0; i < 60 && !over; i++) await wait(1000);
      x.kill();
      const lines = readFileSync(log, 'utf8').split('\n');
      console.log(why || failures ? lines.slice(-250).join('\n') : lines.filter((l) => /NOTE there|error:/.test(l)).join('\n'));
      try { execFileSync('xcrun', ['xcresulttool', 'export', 'attachments', '--path', kept, '--output-path', out], { timeout: 60000, stdio: 'ignore' }); } catch { /* No pictures, then. */ }
    } };
  },
};

/** A simulator that was turned off and on again. */
const fresh = {
  iphone() {
    const id = Object.values(JSON.parse(sh('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], 60000)).devices).flat()[0]?.udid;
    if (!id) throw new Error('no simulator is booted');
    sh('xcrun', ['simctl', 'shutdown', id], 120000);
    sh('xcrun', ['simctl', 'boot', id], 120000);
    sh('xcrun', ['simctl', 'bootstatus', id, '-b'], 480000);
  },
  async android() {
    try { sh('adb', ['emu', 'kill']); } catch { /* It does not even hear that. */ }
    await wait(5000);
    try { execFileSync('pkill', ['-9', '-f', 'qemu-system']); } catch { /* Gone already. */ }
    spawn(`${process.env.ANDROID_HOME}/emulator/emulator`, ['-avd', 'test', '-port', '5554', '-no-snapshot', ...process.env.EMULATOR.split(' ')], { detached: true, stdio: 'ignore' }).unref();
    await sure(() => {}, () => { try { return adb('getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } }, 240);
    adb('input', 'keyevent', '82');
  },
};

/** Not longer than that, and not after the page has given up. */
const within = (ms, what) => { let t; return Promise.race([what, new Promise((_, no) => { const end = Date.now() + ms; t = setInterval(() => { if (why) no(why); else if (Date.now() > end) no(new Error('the device does not answer')); }, 200); })]).finally(() => clearInterval(t)); };
// Whatever else may hang.
setTimeout(() => { console.log(`BROKE  ${why || 'nothing goes on any more'}`); process.exit(2); }, process.argv[3] === 'again' ? 1450000 : 1000000).unref();

let hand;
try {
  if (process.argv[3] === 'again') { console.log('      a fresh start'); await fresh[how]?.(); }
  hand = await within(360000, hands[how]());
  told = Date.now();
  const begun = Date.now();
  // The simulator has to build and begin first.
  while (!ended && !why) {
    await wait(50);
    if (Date.now() - told > (hand.alone && !n ? 360000 : 120000)) why = 'the page says nothing any more';
    if (Date.now() - begun > 660000) why = 'it takes too long';
    if (hand.alone) {
      // Before and after what Xcode does about it.
      const next = asked.shift();
      if (next) for (const when of ['a', 'b']) { await wait(1500); await hand.shot(`${how}-${n}-${next.replace(/\W/g, '-')}-${when}`).catch(() => {}); }
      if (hand.over() && !ended) { await wait(1000); if (!ended) why = 'Xcode ended before the page did'; }
      continue;
    }
    const next = asked.shift();
    if (!next) continue;
    await wait(300);
    const [what, ...rest] = next.split(' '), name = rest.join(' ');
    await within(90000, hand.shot(`${how}-${n}-${next.replace(/\W/g, '-')}`));
    if (what === 'press') await within(90000, hand.press(name));
    else if (what === 'push') await within(90000, hand.push(name));
    else if (what === 'fling') await within(90000, hand.fling(name));
    else if (what === 'type') await within(90000, (async () => { await hand.type(name); await wait(400); await hand.shot(`${how}-${n}-typed`); await hand.press('Send'); })());
    else if (what === 'turn') await within(90000, hand.turn(name !== 'back'));
    else if (what === 'leave') await within(90000, hand.leave());
  }
} catch (e) { why ||= String(e.stack ?? e); }
// Even these may hang on one that is broken.
const enough = (ms, what) => Promise.race([what, wait(ms)]);
await enough(30000, hand?.shot?.(`${how}-end`).catch(() => {}));
if (why && how === 'android') try { writeFileSync(`${out}/logcat.txt`, sh('adb', ['logcat', '-d', '-t', '5000'], 30000, { maxBuffer: 1 << 26 })); } catch { /* It does not even tell that. */ }
await enough(150000, hand?.close().catch((e) => console.log(String(e))));
server.close();
// Whether they were asked for again, and when, tells a slow machine from a browser that keeps its connections.
if (failures) console.log(`      ${hangs.join(', ')}`);
if (why) console.log(`BROKE  ${why}`);
console.log(`${how}: ${passes} passed, ${failures} failed`);
// 2 tells a machine that did not work from an engine that does not.
process.exit(why ? 2 : failures ? 1 : 0);

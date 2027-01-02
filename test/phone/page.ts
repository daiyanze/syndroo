// Goes through the engine on the device that opened it, one step after another, and says what does not work.
// Without anything after the address it is for a person with a real phone, at syndroo.com/check.html. With `?auto`
// a machine does the touching, see `run.mjs`, and what needs real sensors or somebody's ears is left out.
import { Assets, Choice, Clips, Dark, Gestures, Grid, Guide, Loop, Mic, Motion, Music, Notice, Pager, Rng, SenseError, Shell, Stereo, Synth, Tabs, Thinker, Thumbs, Typing, Webcam, atEdge, autoSharp, fillWindow, flat, hunch, keepText, keptText, lookOut, moveBody, newBody, newMind, notice, picture, reacts, remember, showMind, sight, steady, wits } from '../../src';
import { Beacon, Match, Nearby, Room, Teams, Voice, aroundTabs, meetTabs } from '../../src/lan';
import { ServerRoom } from '../../src/lan/serve';
import { ModFrame, SharedMods, modFile, shareRoom } from '../../src/mods';
import { Blocks, Stage } from '../../src/solid';
import { openWebGPU } from '../../src/solid/webgpu';
import { Core } from '../../src/wasm';
import * as queens from '../../docs/demos/files/queens';
import { WASM } from '../../docs/demos/files/queens.wasm';
import { KIND } from './kind';

const auto = new URLSearchParams(location.search).has('auto'), zh = !auto && /^zh/i.test(navigator.language);
const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
const frame = () => new Promise<number>(requestAnimationFrame);
const until = async (what: () => unknown, ms: number) => { const end = performance.now() + ms; while (!what()) { if (performance.now() > end) return false; await wait(50); } return true; };

type Result = { name: string; ok: boolean | null; more: string };
const results: Result[] = [];
let told = 0, mail = Promise.resolve();
/** One after the other, and again if one gets lost, which a busy simulator does at times. */
const tell = (r: object) => {
  if (!auto) return;
  const body = JSON.stringify({ ...r, id: ++told });
  mail = mail.then(async () => {
    for (let i = 0; i < 10; i++) { try { if ((await fetch(`report${location.search}`, { method: 'POST', body, signal: AbortSignal.timeout(5000) })).ok) return; } catch { /* Once more, then. */ } await wait(200); }
  });
};
/** `ok` is null for what this device does not have, which is no mistake. */
const note = (name: string, ok: boolean | null, more: unknown = '') => { const r = { name, ok, more: typeof more === 'string' ? more : JSON.stringify(more) }; results.push(r); tell(r); };
/** How long to wait for a hand. Xcode once took 53 seconds before it touched the simulator. `run.mjs` gives up after 120 without a word. */
const HAND = 100000;
/**
 * `machine` is asked when it went wrong: whether the simulator did not do its part. It must see that without the engine.
 * Then the run is over, and `run.mjs` begins again with a fresh one. A mistake of the engine is never excused by it.
 */
const attempt = async (name: string, f: () => Promise<[boolean | null, unknown?]>, machine?: () => unknown) => {
  let r: [boolean | null, unknown?];
  try { r = await Promise.race([f(), wait(auto ? 110000 : 600000).then((): [boolean, string] => [false, 'it took too long'])]); } catch (e) { r = [false, String(e)]; }
  const fault = auto && r[0] === false && await machine?.();
  if (fault) { tell({ broke: `${fault}, at: ${name}` }); await new Promise(() => {}); }
  note(name, ...r);
};

const Plain = window.AudioContext;

// ---- what the machine does, seen without the engine ----
const raw: Record<string, number> = {};
let leaves = false;
for (const e of ['touchstart', 'touchmove', 'input', 'resize', 'visibilitychange']) addEventListener(e, () => { raw[e] = (raw[e] ?? 0) + 1; }, true);
/** Whether the system has sent such an event since. Ask for it before the hand is asked. */
const came = (e: string) => { const was = raw[e] ?? 0; return () => (raw[e] ?? 0) === was && `the system sent no ${e}`; };
if (auto) {
  // A screen that stands still. A second only counts when the page itself was free to draw, so an engine that hangs is not excused.
  // Nor is anything else to lie over the page before it asks to be left.
  let still = 0, away = 0, over = false;
  const run = () => { still = 0; requestAnimationFrame(run); };
  requestAnimationFrame(run);
  setInterval(() => { if (document.hidden) { still = 0; away++; } else { still++; away = 0; } if (!over && (still > 30 || (away > 30 && !leaves))) { over = true; tell({ broke: still ? 'the browser draws no pictures' : 'the page is not on the screen' }); } }, 1000);
}
/** A sound card of its own, which begins with the same touches. */
let bare: AudioContext | null = null;
if (auto) for (const e of ['touchend', 'click']) addEventListener(e, () => { bare ??= new Plain(); if (bare.state !== 'running') bare.resume().catch(() => {}); }, true);
/** Whether its clock goes on within so long, from now. */
const deaf = (ms: number) => {
  const c = bare, at = c?.currentTime ?? 0;
  void c?.resume().catch(() => {});
  const ok = c && until(() => c.currentTime > at + 0.05, ms).then((ok) => { if (ok) void c.suspend().catch(() => {}); return ok; });
  return async () => !!c && !(await ok) && `the sound card stands still (${c.state} at ${c.currentTime})`;
};
/**
 * How long this device stood still: every second a thread of its own asks the server for what it answers at once. An
 * engine that keeps the page busy does not hold that up, nor does one that uses up all connections, as it goes to
 * another name of the server.
 */
const stalls: [number, number][] = [];
if (auto) new Worker(URL.createObjectURL(new Blob([`(async () => { for (let was = Date.now(); ;) {
  try { await fetch('http://127.0.0.1:${location.port}/next', { mode: 'no-cors', cache: 'no-store' }); } catch { return; }
  await new Promise((f) => setTimeout(f, 1000));
  const now = Date.now(); postMessage(now - was - 1000); was = now;
} })()`], { type: 'text/javascript' }))).onmessage = (e) => { stalls.push([Date.now(), e.data]); };
/** Whether it did so for that long since now. */
const stood = (ms: number) => {
  const from = Date.now();
  return async () => { await wait(1500); const most = Math.max(0, ...stalls.filter(([at]) => at > from).map(([, took]) => took)); return most > ms && `the device stood still for ${(most / 1000).toFixed(1)} s`; };
};
addEventListener('error', (e) => note('no errors', false, `${e.message} ${e.filename}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => note('no errors', false, String(e.reason)));

// Every sound of the engine goes through one of these, so that one can see whether it is awake.
const sounds: AudioContext[] = [];
window.AudioContext = class extends Plain { constructor(o?: AudioContextOptions) { super(o); sounds.push(this); } };

// Safari on a computer without a graphics card, as those of GitHub are, draws but cannot read back what it drew, not even on a
// plain page. There every flat canvas is kept in memory instead. `run.mjs` does the same to the examples. Nobody else gets this.
const plain = () => { try { const c = document.createElement('canvas').getContext('2d')!; c.fillRect(0, 0, 9, 9); return c.getImageData(1, 1, 1, 1).data[3] === 255; } catch { return false; } };
const blind = auto && !plain();
if (blind) {
  const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, how?: object) => unknown;
  (HTMLCanvasElement.prototype as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, kind: string, how?: object) { return real.call(this, kind, kind === '2d' ? { ...how, willReadFrequently: true } : how); };
}

// ---- the game that is touched ----
const canvas = q<HTMLCanvasElement>('canvas'), g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });
const synth = new Synth({ jump: [['square', 300, 600, 0.12, 0.2], ['hiss', 2000, 300, 0.2, 0.2]] });
const stereo = new Stereo({ left: [['sine', 440, 440, 0.5, 0.5]], right: [['sine', 660, 660, 0.5, 0.5]] });
const music = new Music({ calm: { secs: 0.6, beat: (n) => { beats++; const hz = 220 * 2 ** ([0, 3, 7, 3][n % 4] / 12); return [['sine', hz, hz, 1, 0.25]]; } } }, 0.4);
let beats = 0;
const wake = () => { synth.wake(); stereo.wake(); music.wake(); };
const thumbs = new Thumbs<'jump'>(q('#pad'), q('#stick'), wake);
let said = '', typing = false, clips: Clips<'land'> | null = null;
const line = new Typing(q('input'), { on: () => true, say: (t) => { said = t; }, change: (open) => { typing = open; } });
const guide = new Guide({ rows: (device) => [{ what: 'walk', acts: 'move', says: device === 'touch' ? 'Left thumb' : undefined }, { what: 'jump', acts: 'jump' }] });
const shell = new Shell({ title: q('#title'), paused: q('#paused'), done: q('#end') }, { jump: { keys: ['Space'], pad: ['south'] } }, { thumbs, front: () => guide.front, back: () => { guide.close(); } }), { controls } = shell;
guide.attach(shell);
const seen = { jumps: 0, far: 0, both: false, steps: 0, most: 0, pictures: 0 }, me = { x: 0.5, y: 0, vy: 0 };
const loop = new Loop((dt) => {
  seen.pictures++;
  shell.read(dt);
  const held = thumbs.pulled;
  let n = 0;
  loop.steps(dt, () => {
    n++;
    if (controls.hit('jump')) { seen.jumps++; me.vy = 9; synth.play('jump'); clips?.wake(); clips?.play('land'); }
    if (held && controls.down('jump')) seen.both = true;
    seen.far = Math.max(seen.far, controls.move.x);
    me.x = Math.max(0.05, Math.min(0.95, me.x + controls.move.x * 0.01));
    me.vy -= 0.5; me.y = Math.max(0, me.y + me.vy); if (!me.y) me.vy = 0;
    controls.flush();
  });
  seen.steps += n; seen.most = Math.max(seen.most, n);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e'; g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#fff'; g.fillRect(me.x * innerWidth - 16, innerHeight * 0.6 - 32 - me.y, 32, 32);
});
loop.start();

q('#on').onclick = () => { wake(); shell.resume(); };

// ---- what is said to the player ----
const say = (en: string, cn: string) => { q('#say').textContent = zh ? cn : en; };
/** For the machine, what it is to do now. */
const ask = (what: string) => { if (what === 'leave') leaves = true; tell({ ask: what }); };
/** A button for what only works in a press. `f` runs in it. */
const press = <T>(name: string, cn: string, f: () => T) => new Promise<T>((done) => { const b = q('#do'); b.textContent = zh ? cn : name; b.setAttribute('aria-label', name); b.hidden = false; ask(`press ${name}`); b.onclick = () => { b.hidden = true; done(f()); }; });
/** Something only a person can tell. */
const asks = (en: string, cn: string) => new Promise<boolean>((done) => { say(en, cn); const [y, n] = [q('#yes'), q('#no')]; y.textContent = zh ? '是' : 'Yes'; n.textContent = zh ? '否' : 'No'; y.hidden = n.hidden = false; for (const b of [y, n]) b.onclick = () => { y.hidden = n.hidden = true; done(b === y); }; });
const why = (e: unknown) => (e instanceof SenseError ? e.why : String(e));

async function draws(stage: Stage, c: HTMLCanvasElement): Promise<number[]> {
  stage.resize(64, 64);
  stage.light({ sky: '#fff', ground: '#fff', soft: 3, sun: '#fff', hard: 0, from: [0, 9, 0], over: [0, 0], reach: 20 });
  const red = new Blocks(stage, 4);
  let at: number[] = [];
  for (let i = 0; i < 3; i++) {
    await frame();
    red.begin(); red.put(0, 0, 0, 9, 1, 9, '#f00'); red.end();
    stage.air('#0000ff'); stage.lookDown({ x: 0, z: 0, tall: 14 }); stage.render();
    const gl = stage.api === 'webgl' && c.getContext('webgl2');
    if (gl) {
      const read = (x: number, y: number) => { const p = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
      at = [...read(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1), ...read(1, 1)];
      continue;
    }
    const s = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }).getContext('2d')!;
    s.drawImage(c, 0, 0, 64, 64);
    at = [...s.getImageData(32, 32, 1, 1).data, ...s.getImageData(1, 1, 1, 1).data];
  }
  return at;
}
const right = (p: number[]) => p[0] > 120 && p[2] < 90 && p[6] > 120 && p[4] < 90;

async function all(): Promise<void> {
  tell({ about: navigator.userAgent, size: [innerWidth, innerHeight, devicePixelRatio], secure: isSecureContext });
  if (blind) note('a plain page can read back what it drew', null, `no, with canvases in memory: ${plain()}`);
  say('Wait a moment…', '请稍等…');
  shell.show('play');
  music.play('calm');

  // ---- nobody is needed ----
  await attempt('the clock runs in even steps', async () => {
    // A simulator that has only just opened the page may stand still for some seconds. The browser itself says when pictures flow.
    for (let i = 0; i < 10; i++) await frame();
    const [a, t] = [seen.steps, performance.now()]; await wait(1000); const rate = (seen.steps - a) / (performance.now() - t) * 1000;
    // A simulator without a graphics card may fall behind, but it is never too fast.
    return [rate > (auto ? 5 : 50) && rate < 70, `${rate.toFixed(1)} a second, ${seen.pictures} pictures`];
  });
  await attempt('heavy sums run as WebAssembly, and the same without', async () => {
    const core = new Core(WASM, queens), times: number[] = [], ways = [false, true].map((plainly) => { core.plainly = plainly; const { f } = core, from = performance.now(), n = f.queens(10); times.push(Math.round(performance.now() - from)); return n; });
    core.plainly = false;
    return [core.fast && ways.every((n) => n === 724), { fast: core.fast, ways, ms: times }];
  });
  await attempt('a flat picture fills the screen', async () => {
    const r = canvas.getBoundingClientRect(), p = [...g.getImageData(canvas.width - 2, canvas.height - 2, 1, 1).data];
    return [Math.abs(r.width - innerWidth) < 2 && Math.abs(r.height - innerHeight) < 2 && p[2] > 100, [r.width, r.height, innerWidth, innerHeight, ...p]];
  });
  // Before there is a stage, which would look after itself. All the pixels take 70 ms here, so fewer of them do help.
  await attempt('what is too slow is drawn less sharp, and never shown empty', async () => {
    const wide = canvas.width, slow = new Loop(() => { const end = performance.now() + 70 * picture.eased ** 2; while (performance.now() < end); });
    autoSharp(); slow.start();
    const less = await until(() => picture.eased < 1, 30000);
    // The page's own frame has drawn by then.
    await frame(); await wait(0);
    const now = canvas.width, p = [...g.getImageData(now - 2, canvas.height - 2, 1, 1).data];
    slow.stop(); autoSharp(false);
    await frame(); await wait(0);
    return [less && now < wide && p[2] > 100 && canvas.width === wide, [wide, now, canvas.width, ...p]];
  });
  await attempt('WebGL draws', async () => { const c = document.createElement('canvas'), p = await draws(new Stage(c), c); return [right(p), p]; });
  for (const lowDelay of [true]) await attempt(`probe over ${lowDelay}`, async () => {
    const c = document.createElement('canvas'), b = document.createElement('div');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9998'; b.style.cssText = 'position:fixed;left:0;top:0;width:50%;height:50%;background:#00ff00;z-index:9999';
    document.body.append(c, b);
    const stage = new Stage(c, undefined, 0, { lowDelay }); stage.resize(innerWidth, innerHeight); stage.air('#ff00ff'); stage.lookDown({ x: 0, z: 0, tall: 5 });
    const end = performance.now() + 9000; let told = false;
    while (performance.now() < end) { await frame(); stage.render(); if (!told && performance.now() > end - 7000) { told = true; tell({ shot: String(lowDelay) }); } }
    const alpha = c.getContext('webgl2')!.getContextAttributes()!.alpha; c.remove(); b.remove();
    return [true, { alpha }];
  });
  await attempt('canvases with low delay draw', async () => {
    const c = document.createElement('canvas'), p = await draws(new Stage(c, undefined, undefined, { lowDelay: true }), c), f = flat(Object.assign(document.createElement('canvas'), { width: 9, height: 9 }), { lowDelay: true });
    f.fillStyle = '#e33'; f.fillRect(0, 0, 9, 9);
    const d = [...f.getImageData(4, 4, 1, 1).data];
    return [right(p) && d[0]! > 200 && d[2]! < 90, [p, d]];
  });
  await attempt('WebGPU draws', async () => {
    const c = document.createElement('canvas');
    let stage: Stage;
    try { stage = await openWebGPU(c); } catch (e) { return [/no WebGPU/.test(String(e)) ? null : false, String(e)]; }
    const p = await draws(stage, c); return [right(p), p];
  });
  await attempt('what is kept is there again', async () => { const v = String(Math.random()); keepText('syndroo-check', v); return [keptText('syndroo-check') === v && localStorage.getItem('syndroo-check') === v]; });
  await attempt('two can play together', async () => {
    const about = { game: 'check', version: 1, meet: meetTabs('syndroo-check'), seats: 2 };
    const host = await Room.open(about), guest = await Room.join(host.code, about);
    let heard = ''; guest.on('said', (_, d) => { heard = d; }); host.say('hello');
    const ok = await until(() => heard, 5000), seats = guest.seats.length;
    const voices = [new Voice(host), new Voice(guest)];
    const linked = await until(() => voices.every((v) => v.speakers[0]?.linked), 12000);
    for (const v of voices) v.close();
    // A state as long as this one is packed before it is sent.
    let n = 0;
    const long = Array.from({ length: 3000 }, (_, i) => (i * 7919) % 1000), matches = [host, guest].map((room) => new Match(room, { read: () => 1, step: (by) => { n += by[1] ?? 0; }, save: () => ({ n, long }) }, 1));
    const steps = setInterval(() => { for (const m of matches) m.step(); }, 16), now = () => matches[1].state(1);
    const played = await until(() => (now()?.n ?? 0) > 20, 10000), whole = String(now()?.long) === String(long);
    clearInterval(steps); guest.leave(); host.leave();
    return [ok && heard === 'hello' && seats === 2 && linked && played && whole, { heard, seats, linked, played, whole }];
  });

  await attempt('two can pick their teams', async () => {
    const about = { game: 'check', version: 1, meet: meetTabs('syndroo-teams'), seats: 2 };
    const host = await Room.open(about), guest = await Room.join(host.code, about), all = [host, guest].map((room) => new Teams(room, { size: 2 })), now = () => all.map((t) => JSON.stringify(t.all)).join(' ');
    const placed = await until(() => now() === '[[0],[1]] [[0],[1]]', 5000), asked = all[1].join(0);
    const over = await until(() => now() === '[[0,1],[]] [[0,1],[]]', 5000), end = now();
    // Full teams: both want to change, so they do.
    all[0].set({ size: 1 }); await until(() => now() === '[[0],[1]] [[0],[1]]', 5000);
    all[1].want(0); const waits = await until(() => all[0].waits(1) === 0, 5000); all[0].want(1);
    const swapped = await until(() => now() === '[[1],[0]] [[1],[0]]', 5000);
    guest.leave(); host.leave();
    return [placed && asked && over && waits && swapped, { placed, asked, end, waits, swapped }];
  });

  await attempt('a room shows up in the list of another one', async () => {
    const about = { game: 'check', version: 1, meet: meetTabs('syndroo-nearby'), seats: 2, name: 'Ann' }, list = new Nearby(aroundTabs('syndroo-nearby'), about), host = await Room.open(about);
    new Beacon(host, aroundTabs('syndroo-nearby'));
    const seen = await until(() => list.rooms[0]?.name === 'Ann' && list.rooms[0].no === '', 5000), guest = await Room.join(list.rooms[0].code, about);
    const full = await until(() => list.rooms[0]?.no === 'full', 5000), same = guest.id === list.rooms[0]?.id;
    guest.leave(); await host.lock();
    const begun = await until(() => list.rooms[0]?.no === 'closed', 5000);
    host.leave();
    const gone = await until(() => !list.rooms.length, 5000);
    list.close();
    return [seen && full && same && begun && gone, { seen, full, same, begun, gone }];
  });

  await attempt('two can play on a server that has no player', async () => {
    // The server is in this page as well. What is tried is all but the line to it.
    let x = 0;
    const server = new ServerRoom({ game: 'check', version: 1, code: 'HERE' }), about = { game: 'check', version: 1, meet: {
      open: async () => { throw new Error('not here'); },
      join: async (_: string, on: { heard(d: unknown): void; lost(): void }) => {
        const later = (fn: () => void) => { setTimeout(fn, 2); }, copy = (d: unknown) => JSON.parse(JSON.stringify(d)), end = server.enter({ send: (d) => { const c = copy(d); later(() => on.heard(c)); }, close: () => later(() => on.lost()) });
        return { server: true, tell: (d: unknown) => { const c = copy(d); later(() => end.heard(c)); }, close: () => end.lost() };
      },
    } };
    const rooms = [await Room.join('HERE', about), await Room.join('HERE', about)];
    const played = server.play<{ x: number }, number>({ step: (by) => { x += (by[0] ?? 0) + (by[1] ?? 0); }, save: () => ({ x }) }, { round: 1 });
    const matches = rooms.map((room) => new Match<{ x: number }, number>(room, { read: () => 1, step: () => {}, save: () => ({ x: 0 }) }, 1)), steps = setInterval(() => { for (const m of matches) m.step(); }, 16);
    const ok = await until(() => matches.every((m) => (m.state()?.x ?? 0) > 20), 10000), seats = rooms.map((r) => [r.me, r.host, r.served, r.seats.length].join());
    clearInterval(steps); played.end(); server.close();
    return [ok && seats.join(' ') === '0,false,true,2 1,false,true,2', { ok, seats, x }];
  });

  await attempt('pictures and recordings are loaded and read', async () => {
    const told: number[] = [], a = new Assets({ pictures: { hopper: ['demos/files/stand.png', 'demos/files/jump.png'] }, sounds: { land: ['demos/files/land-1.wav', 'demos/files/land-2.wav'], jump: 'demos/files/jump.wav' } }, (n) => told.push(n));
    await a.load();
    clips = new Clips({ land: a.sound('land') });
    return [a.picture('hopper').every((p) => p.naturalWidth > 1) && a.sound('land').length === 2 && a.sound('jump')[0].duration > 0.1 && told.length === 5 && told[4] === 1, [told.length, a.sound('jump')[0]?.duration]];
  });
  // More than the six that a browser asks one server for at once. The patience is for a machine so busy that an answer takes seconds.
  if (auto) await attempt('pictures that get no answer are asked for again', async () => {
    const a = new Assets({ pictures: { all: Array.from({ length: 8 }, (_, i) => `hang.png?${i}`) } }, () => {}, 8);
    await a.load();
    return [a.picture('all').every((p) => p.naturalWidth > 0)];
  }, stood(4000));
  await attempt('darkness has a hole where there is light, and a wall stops it', async () => {
    const d = new Dark('#000', 100), t = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('2d')!;
    t.fillStyle = '#fff'; t.fillRect(0, 0, 100, 100);
    d.begin(0, 0, 100, 100, 1); d.light(50, 50, 40, 1, { core: 0.8, shape: sight(50, 50, 40, [{ x: 60, y: 30, w: 5, h: 40 }]) }); d.draw(t);
    const at = (x: number, y: number) => t.getImageData(x, y, 1, 1).data[0];
    return [at(50, 50) > 200 && at(30, 50) > 200 && at(75, 50) < 30 && at(3, 3) < 30, [at(50, 50), at(30, 50), at(75, 50), at(3, 3)]];
  });
  await attempt('a computer player sees, reacts and remembers, and is drawn', async () => {
    const w = { ...wits(1), far: 9 }, m = newMind(), rng = new Rng(2), grid = new Grid(12, 5), me = { id: 0, x: 1.5, y: 2.5 }, foe = { id: 1, x: 7.5, y: 2.5 };
    const look = () => lookOut(m, w, me, [foe], { clear: (a, b) => grid.clear(a.x, 0.5, a.y, b.x, 0.5, b.y) })?.id ?? -1;
    notice(m, w, rng, look()); remember(m, foe.x, foe.y, 3);
    let steps = 0; while (!reacts(m, w) && steps < 99) { steady(m, w, rng, 1 / 60); steps++; }
    grid.fill(5, 0, 1, 5, 1); notice(m, w, rng, look());
    const t = Object.assign(document.createElement('canvas'), { width: 120, height: 50 }).getContext('2d')!;
    t.setTransform(10, 0, 0, 10, 0, 0); showMind(t, m, me, { w, walls: grid });
    const at = (x: number) => t.getImageData(x, 22, 1, 1).data[3];
    return [steps > 10 && steps < 25 && m.foe === -1 && hunch(m)?.[0] === 7.5 && at(40) > 0 && at(60) === 0, [steps, m.foe, at(40), at(60)]];
  });
  await attempt('long thinking goes on beside the page', async () => {
    // Timers and not pictures: a busy simulator may draw only once in this time, though nothing keeps the page from going on.
    let on = 0; const count = setInterval(() => { on++; }, 20);
    const t = new Thinker<number, number>('onmessage = ({ data }) => { const end = Date.now() + 600; while (Date.now() < end); postMessage({ id: data.id, a: data.q * 2 }); };', () => -1);
    let got = 0; t.ask(21, (a) => { got = a; });
    await until(() => got, 20000); clearInterval(count); t.end();
    return [got === 42 && on > 3, { got, on }];
  });
  await attempt('a notice goes away by itself, and an arrow points out of the window', async () => {
    const line = document.body.appendChild(document.createElement('p')), n = new Notice((what) => { line.textContent = what ?? ''; });
    n.say('boss', 0.3, 1); n.say('wood', 9);
    const first = line.textContent, loop = new Loop((dt) => n.step(dt));
    loop.start();
    const gone = await until(() => !line.textContent, 20000), e = atEdge(innerWidth * 2, innerHeight / 2, { x: 0, y: 0, w: innerWidth, h: innerHeight });
    loop.stop(); line.remove();
    return [first === 'boss' && gone && e?.x === innerWidth && e.turn === 0, [first, gone, e]];
  }, stood(4000));
  await attempt('somebody who falls lands on the ground', async () => {
    const b = newBody(10, 0, 10, 10);
    for (let i = 0; i < 120; i++) moveBody([{ x: 0, y: 100, w: 100, h: 20 }], b, 1 / 60, { gravity: 900, fall: 600 });
    return [b.on === 0 && Math.abs(b.y - 100) < 0.01, [b.x, b.y, b.on]];
  }, stood(4000));
  await attempt('a mod plays in its frame, and one that is wrong is told with its line', async () => {
    const box = document.body.appendChild(document.createElement('div')), said: unknown[] = [], wrong: { mod: string; line?: number; text: string }[] = [];
    box.style.cssText = 'position:fixed;width:20px;height:20px';
    const mod = (id: string, step: string) => `Check.mod({ api: 1, id: '${id}', version: '1.0.0', name: 'x', step: ${step} });`;
    const f = new ModFrame(box, { script: await (await fetch('check-mod.js')).text(), mods: [modFile('good.js', mod('good', '() => { try { return parent.document.title; } catch { return 7; } }')), modFile('typo.js', 'const a = 1;\nconst b = ;'), modFile('late.js', mod('late', '() => {\n  return nope;\n}'))], onSay: (x) => said.push(x), onProblem: (p) => wrong.push(p), frames: [location.origin] });
    await until(() => said.length && wrong.length > 1, 15000);
    f.stop(); box.remove();
    const line = (n: string) => wrong.find((w) => w.mod === n)?.line;
    return [String(said[0]) === '7,' && line('typo.js') === 2 && line('late.js') === 2, { said, wrong }];
  }, stood(4000));
  await attempt('a mod that the host picks is played by both, each in a frame', async () => {
    const about = { game: 'check', version: 1, meet: meetTabs('syndroo-check-mods'), seats: 2 };
    const host = await Room.open(about), guest = await Room.join(host.code, about), rooms = [host, guest];
    const [a, b] = rooms.map((room) => new SharedMods(room, { kind: KIND }));
    a.set([modFile('fast.json', JSON.stringify({ api: 1, id: 'fast', version: '1.0.0', name: 'fast', speed: 7 }))]);
    const asked = await until(() => b.mine === 'asked', 5000);
    b.agree();
    const ready = await until(() => a.ready && b.ready, 5000), script = await (await fetch('check-mod.js')).text(), at = [0, 0], wrong: string[] = [];
    const boxes = rooms.map(() => { const box = document.body.appendChild(document.createElement('div')); box.style.cssText = 'position:fixed;width:20px;height:20px'; return box; });
    const frames = rooms.map((room, i) => { const f = new ModFrame(boxes[i], { script, data: { together: true }, mods: [a, b][i].files, onSay: (x) => { at[i] = Number(x); }, onProblem: (p) => wrong.push(p.text), frames: [location.origin] }); shareRoom(f, room); return f; });
    const played = await until(() => at.every((x) => x > 70), 20000), whole = at.every((x) => x % 7 === 0);
    for (const f of frames) f.stop();
    for (const box of boxes) box.remove();
    guest.leave(); host.leave();
    return [asked && ready && played && whole && !wrong.length, { asked, ready, at, wrong }];
  });

  // ---- fingers ----
  if (!('ontouchstart' in window)) note('touch', null, 'this device has none');
  else {
    say('Tap the yellow button.', '点一下黄色按钮。'); const hand = came('touchstart'); ask('press Jump');
    await attempt('a tap on a button of the game counts once', async () => { const ok = await until(() => seen.jumps, HAND); await wait(400); return [ok && seen.jumps === 1, seen.jumps]; }, hand);
    let card = deaf(8000);
    await attempt('and lets the sound begin', async () => [await until(() => sounds.some((c) => c.state === 'running' && c.currentTime > 0.05), 8000), sounds.map((c) => c.state)], card);
    card = deaf(5000);
    await attempt('and the music', async () => { const n = beats; return [await until(() => beats > n + 1, 5000), [n, beats]]; }, card);
    say('Put a thumb on the round stick and push it to the right.', '拇指按住左边的圆盘，往右推。'); const push = came('touchmove'); ask('push Stick');
    await attempt('the stick steers', async () => [await until(() => seen.far > 0.9, HAND), seen.far], push);
    await attempt('and lets go', async () => [await until(() => !thumbs.pulled && !controls.move.x, auto ? 8000 : HAND), controls.move]);
    // Pages that are one button each, so that a swipe begins and ends on the same one.
    const box = document.createElement('div'); box.setAttribute('role', 'img'); box.ariaLabel = 'Pages'; box.style.cssText = 'position:fixed;left:50%;top:38%;width:140px;height:120px;margin-left:-70px;z-index:9';
    let pressed = 0; for (const c of ['#7ce0b8', '#ffd23d', '#9fd0ff']) { const b = document.createElement('button'); b.style.cssText = `background:${c};border:0;font-size:40px;color:#131a33`; b.textContent = '→'; b.onclick = () => { pressed++; }; box.append(b); }
    document.body.append(box); const pager = new Pager(box, { start: 2, keys: false });
    for (const [n, name] of [[1, 'a page follows the finger and turns'], [0, 'and the next, and no swipe presses what is under it']] as const) {
      say('Swipe the coloured box to the right.', '在彩色方块上往右滑。'); const slid = came('touchmove'); ask('push Pages');
      await attempt(name, async () => { const ok = await until(() => pager.page <= n && !pager.moving, HAND); await wait(500); return [ok && pager.page === n && !pressed, [pager.page, pager.at, pressed]]; }, slid);
    }
    pager.close(); box.remove();
    // A finger that is held, one that drags, and a list that a real finger has to scroll.
    const spot = document.createElement('div'); spot.setAttribute('role', 'img'); spot.ariaLabel = 'Spot'; spot.style.cssText = box.style.cssText + ';background:#d6c7ff'; document.body.append(spot);
    let taps = 0, far = 0; const felt = new Gestures(spot, { tap: () => { taps++; }, move: (g) => { far += g.dx; } });
    say('Tap the violet box.', '点一下紫色方块。'); const poked = came('touchend'); ask('press Spot');
    await attempt('a tap is a tap', async () => [await until(() => taps === 1, HAND) && Math.abs(far) < 1, [taps, far]], poked);
    say('Swipe the violet box to the right.', '在紫色方块上往右滑。'); const pulled = came('touchmove'); ask('push Spot');
    await attempt('and dragging is none', async () => { const ok = await until(() => far > 20, HAND); await wait(500); return [ok && taps === 1, [taps, far]]; }, pulled);
    felt.close(); spot.remove();
    // A list that is thrown goes on when the finger has gone, and also when it grows meanwhile.
    const long = document.createElement('div'); long.setAttribute('role', 'img'); long.ariaLabel = 'List'; long.style.cssText = box.style.cssText + ';height:240px;background:#131a33';
    const grow = () => { for (let i = 0; i < 12; i++) { const r = document.createElement('div'); r.textContent = `${long.children.length + 1}`; r.style.cssText = 'height:50px;color:#fff;font-size:24px'; long.append(r); } };
    grow(); document.body.append(long); let grown = 0, own = false, top = 0, y = 0, pushed = -1;
    const endless = new Pager(long, { list: true, keys: false, more: async () => { await wait(150); grow(); grown++; } });
    // How far the finger itself went, since a busy browser has not told the page yet how far the list is when the finger leaves.
    addEventListener('touchstart', (e) => { top = long.scrollTop; y = e.touches[0].clientY; }, { capture: true, passive: true });
    addEventListener('touchend', (e) => { pushed = y - e.changedTouches[0].clientY; }, { capture: true, passive: true });
    say('Throw the list upwards, quickly.', '在列表上快速往上甩。'); const flung = came('touchmove'); ask('fling List');
    await attempt('a thrown list goes on by itself', async () => { const ok = await until(() => { own ||= (endless as unknown as { coasts: boolean }).coasts; return pushed > 0 && long.scrollTop - top > pushed + 20; }, HAND); await wait(1500); return [ok, [pushed, long.scrollTop - top, grown, own ? 'by the engine' : 'by the browser']]; }, flung);
    endless.close(); long.remove();
    if (!auto) { seen.both = false; say('Hold the stick, and tap the yellow button with the other thumb.', '按住圆盘不放，用另一只手点黄色按钮。'); await attempt('both thumbs at once', async () => [await until(() => seen.both, HAND)]); }
    await attempt('the page neither scrolls nor zooms', async () => [!scrollY && Math.abs((visualViewport?.scale ?? 1) - 1) < 0.01 && !String(getSelection()), [scrollY, visualViewport?.scale, String(getSelection())]]);
  }

  // ---- the keyboard ----
  say('Press the button, type hey and send it.', '点按钮，输入 hey，然后发送。');
  await press('Write', '打字', () => line.open());
  await attempt('the line opens in the press', async () => [typing && document.activeElement === q('input'), String(document.activeElement?.tagName)]);
  const keys = came('input'); ask('type hey');
  const [jumps, zoom] = [seen.jumps, visualViewport?.scale ?? 1];
  await attempt('what is typed arrives, and the game does not hear it', async () => { const ok = await until(() => said, HAND); return [ok && said.trim().toLowerCase() === 'hey' && seen.jumps === jumps && !typing, said]; }, keys);
  await attempt('the keyboard leaves the page as it was', async () => { await wait(1200); const r = canvas.getBoundingClientRect(); return [Math.abs((visualViewport?.scale ?? 1) - zoom) < 0.01 && Math.abs(r.top) < 2 && Math.abs(r.height - innerHeight) < 2 && !scrollY, [zoom, visualViewport?.scale, r.top, r.height, innerHeight, scrollY]]; });

  if ('ontouchstart' in window) {
    // ---- on its side ----
    const wide = () => innerWidth > innerHeight, was = wide();
    say('Turn the phone on its side. If nothing happens, unlock its rotation.', '把手机横过来。没反应的话，先关掉系统的方向锁定。');
    let turned = came('resize'); ask('turn');
    await attempt('turned on its side, the picture fits', async () => { const ok = await until(() => wide() !== was, HAND); await wait(700); const r = canvas.getBoundingClientRect(); return [ok && Math.abs(r.width - innerWidth) < 2 && Math.abs(r.height - innerHeight) < 2 && canvas.width === Math.round(innerWidth * k), [innerWidth, innerHeight, r.width, r.height]]; }, turned);
    say('And back.', '再转回来。');
    turned = came('resize'); ask('turn back');
    await attempt('and turned back too', async () => { const ok = await until(() => wide() === was, HAND); await wait(700); const r = canvas.getBoundingClientRect(); return [ok && Math.abs(r.height - innerHeight) < 2 && !scrollX, [innerWidth, innerHeight, r.width, r.height, scrollX]]; }, turned);

    // ---- away and back ----
    let gone = false, back = false;
    document.addEventListener('visibilitychange', () => { if (document.hidden) gone = true; else if (gone) back = true; });
    seen.most = 0;
    say('Go to the home screen, wait three seconds and come back here.', '回到手机主屏幕，等三秒，再切回这里。');
    const left = came('visibilitychange'); ask('leave');
    await attempt('away for a while, the game does not leap', async () => { const ok = await until(() => back, HAND); await wait(500); return [ok && seen.most <= 7, [gone, back, seen.most]]; }, left);
    await attempt('and it is paused', async () => [shell.now === 'paused' && !q('#paused').hidden, shell.now]);
    await attempt('the page with the controls opens, fits and closes', async () => {
      guide.open(); await wait(100);
      const { front } = guide, end = front?.querySelector<HTMLElement>('[data-first]'), r = end?.getBoundingClientRect(), rows = front?.querySelectorAll('[data-guide-row]').length, wide = front?.scrollWidth, ok = !!front && rows! >= 2 && !!r && r.height >= 44 && r.bottom <= innerHeight && wide! <= innerWidth + 1;
      end?.click();
      return [ok && !guide.front && shell.now === 'paused', [controls.device, rows, r?.bottom, innerHeight, wide, innerWidth]];
    });
    await attempt('one of several is chosen, and a locked one is not', async () => {
      const box = document.createElement('div'), said: string[] = [];
      q('#paused').append(box);
      const c = new Choice(box, { of: ['easy', 'hard', 'mad'], may: (v) => v !== 'mad', draw: (v) => { const i = document.createElement('i'); i.textContent = v; return i; }, change: (v) => { said.push(v); c.show(); } });
      // Looked up each time, as the words are drawn anew after each choice.
      for (const n of [2, 1, 0, 1]) box.querySelectorAll('i')[n]!.click();
      const on = Array.from(box.querySelectorAll('[aria-pressed="true"]'), (b) => b.textContent);
      box.remove();
      return [c.value === 'hard' && on.join() === 'hard' && said.join() === 'hard,easy,hard', [c.value, said, on]];
    });
    await attempt('a tab opens, a button asks twice, and no keys are named on a phone', async () => {
      const box = document.createElement('div');
      box.innerHTML = '<div id="tabs-here"><button data-tab="tab-a">a</button><button data-tab="tab-b">b</button></div><div id="tab-a">a</div><div id="tab-b"><button id="twice" data-sure="again" data-hot="KeyR">quit</button></div>';
      q('#paused').append(box);
      let did = 0;
      const t = new Tabs(q('#tabs-here')), b = q('#twice');
      b.onclick = () => { did++; };
      q('[data-tab=tab-b]').click(); await wait(100);
      const named = b.dataset.hint ?? '', before = did, asks = (b.click(), b.textContent), once = did;
      await wait(400); b.click();
      const all = [t.now, q('#tab-a').hidden, before, asks, once, did, b.textContent, controls.device, named];
      box.remove();
      return [t.now === 'tab-b' && asks === 'again' && once === 0 && did === 1 && b.textContent === 'quit' && (controls.device === 'touch') === !named, all];
    });
    await attempt('a pause that nobody touches shows few pictures', async () => {
      // Beside it the pictures of the browser itself are counted: right after the home screen a simulator may show none for
      // seconds. Then it says nothing about the engine and is done again. An engine that hangs is found, as the browser goes on.
      let n = 0, shown = 0, few = 0, raw = 0, tries = 0;
      const own = new Loop(() => { n++; }), was = picture.doze;
      let on = true; const count = () => { shown++; if (on) requestAnimationFrame(count); };
      picture.doze = 1; own.start(); requestAnimationFrame(count);
      do {
        await wait(1500); n = shown = 0;
        const t = performance.now(); await wait(2000);
        const secs = (performance.now() - t) / 1000;
        few = n / secs; raw = shown / secs;
      } while (raw < 20 && ++tries < 8);
      on = false;
      dispatchEvent(new Event('pointermove'));
      const all = !picture.limit;
      own.stop(); picture.doze = was;
      return [few > 4 && few < 14 && all, [few, raw, tries, all]];
    });
    say('Go on with the game.', '点“继续”。');
    q('#on').textContent = zh ? '继续' : 'Go on';
    let tap = came('touchstart'); ask('press Go on');
    await attempt('until the player goes on', async () => [await until(() => shell.playing && q('#paused').hidden, HAND), shell.now], tap);
    const n = seen.jumps, b = beats;
    say('Tap the yellow button once more.', '再点一下黄色按钮。'); tap = came('touchstart'); ask('press Jump');
    await attempt('and the sound comes back with the next tap', async () => {
      const ok = await until(() => seen.jumps > n, HAND), open = sounds.filter((c) => c.state !== 'closed'), at = open.map((c) => c.currentTime);
      return [ok && open.length > 1 && (await until(() => open.every((c, i) => c.state === 'running' && c.currentTime > at[i] + 0.05), 3000)) && (await until(() => beats > b + 1, 5000)), [...sounds.map((c) => c.state), b, beats]];
    }, async () => tap() || deaf(5000)());
    say('Now leave the phone alone for half a minute.', '现在半分钟不要碰手机。');
    await attempt('after a long silence the sound begins again without a touch', async () => {
      const calm = sounds.filter((c) => c.state !== 'closed'), rested = await until(() => calm.filter((c) => c.state === 'suspended').length > 1, 40000), was = calm.map((c) => c.state);
      const at = calm.map((c) => c.currentTime);
      synth.play('jump'); stereo.play('left'); clips?.play('land');
      return [rested && (await until(() => calm.every((c, i) => c.state === 'running' && c.currentTime > at[i] + 0.05), 5000)), [was, calm.map((c) => c.state)]];
    }, () => deaf(5000)());
  }

  music.stop();

  // ---- moving the device ----
  const motion = new Motion(), touched = came('touchstart');
  // A question of the system that nobody could answer is no mistake of the engine.
  let open = 0;
  for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent] as unknown as { requestPermission?: () => Promise<string> }[]) {
    const real = E?.requestPermission;
    if (auto && real) E.requestPermission = () => { open++; return real.call(E).finally(() => { open--; }); };
  }
  say('Hold the phone as you play, then press the button and allow it.', '像玩游戏那样拿好手机，点按钮，再允许使用传感器。');
  await attempt('the sensors answer', async () => {
    try { await (await press('Sensors', '打开传感器', () => ({ p: motion.open() }))).p; } catch (e) { return [why(e) === 'denied' || (why(e) === 'none' && !auto && /iPhone|Android/.test(navigator.userAgent)) ? false : null, why(e)]; }
    return [motion.live];
  }, () => (open > 0 && 'the question of the system got no answer') || touched());
  if (!auto && motion.live) {
    for (const [en, cn, name, ok] of [
      ['Lower the right edge of the phone.', '把手机右边往下压。', 'right edge down is right', () => motion.tilt.x > 0.6 && Math.abs(motion.tilt.y) < 0.7],
      ['Now lower the left edge.', '再把左边往下压。', 'left edge down is left', () => motion.tilt.x < -0.6 && Math.abs(motion.tilt.y) < 0.7],
      ['Lower the edge that is nearest to you.', '把靠近你的那一边往下压。', 'near edge down is down', () => motion.tilt.y > 0.6 && Math.abs(motion.tilt.x) < 0.7],
    ] as [string, string, string, () => boolean][]) { say(en, cn); await attempt(name, async () => [await until(ok, 40000), motion.tilt]); }
    motion.shaken(); say('Shake the phone.', '摇一摇手机。');
    await attempt('it is shaken', async () => [await until(() => motion.shaken(), 40000)]);
    motion.shut();
  }
  if (auto) return tour();

  // ---- what only a person can tell ----
  await press('Play two sounds', '放两个声音', () => { wake(); setTimeout(() => stereo.play('left', 1, -1), 200); setTimeout(() => stereo.play('right', 1, 1), 1000); });
  await wait(1800);
  note('sound is heard', await asks('Did you hear two sounds? The phone must not be on silent.', '听到两个声音了吗？（手机不要静音）'));
  await press('Play again with the phone on silent', '把手机调成静音后再放一次', () => { wake(); setTimeout(() => stereo.play('left', 1, -1), 200); setTimeout(() => stereo.play('right', 1, 1), 1000); });
  await wait(1800);
  note('sound on silent (either is fine)', null, String(await asks('Did you hear them this time?', '这次听到了吗？')));
  const mic = new Mic();
  say('Press the button, allow the microphone and hum a note.', '点按钮，允许麦克风，然后哼一个长音。');
  await attempt('the microphone hears a note', async () => {
    try { await (await press('Microphone', '打开麦克风', () => ({ p: mic.open() }))).p; } catch (e) { return [false, why(e)]; }
    let top = 0, tone: number | null = null;
    const ok = await until(() => { top = Math.max(top, mic.level); tone = mic.pitch() ?? tone; return tone && top > 0.2; }, 30000);
    stereo.wake(); return [ok, { top, tone }];
  });
  stereo.play('left', 1, 0); await wait(700);
  note('sound is heard while the microphone is open', await asks('Did you hear a sound just now?', '刚才又听到一声了吗？'));
  say('Go to the home screen, wait three seconds, come back here and hum again.', '回到手机主屏幕，等三秒，切回这里，再哼一声。');
  await attempt('the microphone closes while one is away, and hears again afterwards', async () => {
    const was = mic.stream?.getTracks()[0], gone = await until(() => document.hidden, HAND), shut = was?.readyState;
    const ok = await until(() => !document.hidden && mic.level > 0.2, HAND);
    return [gone && shut === 'ended' && ok, [gone, shut, mic.live, mic.level]];
  });
  mic.shut();
  const cam = new Webcam();
  say('Press the button, allow the camera and wave.', '点按钮，允许摄像头，然后挥挥手。');
  await attempt('the camera sees something move', async () => {
    try { await (await press('Camera', '打开摄像头', () => ({ p: cam.open() }))).p; } catch (e) { return [false, why(e)]; }
    loop.stop();
    let most = 0; const end = performance.now() + 8000;
    while (performance.now() < end) { await frame(); cam.look(); most = Math.max(most, cam.stir()); g.setTransform(k, 0, 0, k, 0, 0); cam.draw(g, 0, 0, innerWidth, innerHeight); }
    return [most > 0.01, most];
  });
  note('the camera is upright and like a mirror', await asks('Was the picture upright and like a mirror?', '画面是正的、而且像照镜子一样吗？'));
  cam.shut();
}

/** Every example of the docs in a frame, as the docs show it. */
async function tour(): Promise<void> {
  const box = document.body.appendChild(document.createElement('iframe'));
  Object.assign(box.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '60%', border: '0', background: '#fff' });
  loop.stop();
  for (const d of await (await fetch('demos.json')).json() as string[]) await attempt(`the example ${d} runs`, async () => {
    const wrong: string[] = [];
    const hear = (e: MessageEvent) => { if (e.data?.wrong) wrong.push(e.data.wrong); };
    addEventListener('message', hear);
    await new Promise((f) => { box.onload = f; box.src = `demos/${d}.en.html?heard${blind ? '&blind' : ''}`; });
    // Some wait on a page of their own.
    box.contentDocument!.querySelector<HTMLElement>('#go, #start')?.click();
    // Only a flat canvas can be read at any time. Some examples show nothing for a moment, or for long on a slow machine.
    const c = box.contentDocument!.querySelector('canvas'), g2 = c?.getContext('2d'), colors = new Set<number>();
    // A simulator may stand still for half a minute, which says nothing about the example: only pictures count then.
    let pictures = 0;
    const view = box.contentWindow!, count = () => { pictures++; view.requestAnimationFrame(count); }, end = performance.now() + 80000;
    view.requestAnimationFrame(count);
    for (let i = 0; i < 6 || (g2 && colors.size < 2 && (i < 60 || pictures < 60) && performance.now() < end); i++) { await wait(200); if (c && g2) new Uint32Array(g2.getImageData(0, 0, c.width, c.height).data.buffer).forEach((v) => colors.add(v)); }
    removeEventListener('message', hear);
    return [!wrong.length && (!g2 || colors.size > 1), [...wrong, g2 ? `${colors.size} colours${colors.size > 1 ? '' : ` in ${pictures} pictures`}` : 'not read']];
  });
  box.remove();
}

void all().catch((e) => note('the check runs through', false, String(e))).then(() => {
  const bad = results.filter((r) => r.ok === false).length, text = `${navigator.userAgent}\n${results.map((r) => `${r.ok === null ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.more ? `  ${r.more}` : ''}`).join('\n')}`;
  loop.stop();
  for (const s of ['#pad', '#top', 'canvas']) q(s).hidden = true;
  shell.show('done');
  q('#sum').textContent = zh ? `做完了，${bad ? `有 ${bad} 项不对` : '全部正常'}。请把结果复制下来发给 Claude。` : `Finished, ${bad ? `${bad} failed` : 'all is well'}.`;
  q('#all').textContent = text;
  q('#copy').textContent = zh ? '复制结果' : 'Copy';
  q('#copy').onclick = () => void navigator.clipboard?.writeText(text).then(() => { q('#copy').textContent = zh ? '已复制' : 'Copied'; });
  tell({ done: true });
});

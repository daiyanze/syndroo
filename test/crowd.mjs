// Talking with more than 8 in one channel of a server, where the server passes the voices on. All rooms and the server are in
// one page, and the microphone is the beeping one of the browser.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const page = `
import { Room, Voice } from './src/lan';
import { ServerRoom } from './src/lan/server';
const server = new ServerRoom({ game: 'check', version: 1, seats: 64, code: 'HERE' });
/** Messages with voices to each device, and its microphone ones. */
/** In the order in which it was said. Timers do not promise that. */
const wire = new MessageChannel(), due = []; wire.port1.onmessage = () => due.shift()(); const later = (fn) => { due.push(fn); wire.port2.postMessage(0); };
globalThis.got = {}; globalThis.calls = 0;
const Real = RTCPeerConnection; globalThis.RTCPeerConnection = class extends Real { constructor(...a) { super(...a); calls++; } };
const meet = (i) => ({ open: async () => { throw new Error('not here'); }, join: async (_, on) => {
  const copy = (d) => JSON.parse(JSON.stringify(d));
  const end = server.enter({ send: (d) => { const c = copy(d); if (c.d?.n?.d?.t === 'heard' || JSON.stringify(c).includes('"heard"')) got[i] = (got[i] ?? 0) + 1; later(() => on.heard(c)); }, close: () => later(() => on.lost()) });
  return { server: true, tell: (d) => { const c = copy(d); later(() => end.heard(c)); }, close: () => end.lost() };
} });
globalThis.all = [];
globalThis.come = async () => { const i = all.length, room = await Room.join('HERE', { game: 'check', version: 1, name: 'N' + i, meet: meet(i) }), voice = new Voice(room, 'all'); voice.chime = false; all.push({ room, voice }); };
/** How loud one is over there. */
globalThis.loud = async (at, from) => { const v = all[at].voice, o = v.others.get(from), ear = new AnalyserNode(v.c, { fftSize: 2048 }), b = new Float32Array(2048); o.gain.connect(ear); let most = 0; for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 50)); ear.getFloatTimeDomainData(b); most = Math.max(most, Math.hypot(...b) / Math.sqrt(b.length)); } o.gain.disconnect(ear); return most; };
globalThis.linked = () => all.map((a) => a.voice.speakers.filter((s) => s.linked).length).join();
`;
const bundle = await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false });
const web = Bun.serve({ port: 0, fetch: () => new Response('<!DOCTYPE html><p>x</p>', { headers: { 'content-type': 'text/html' } }) });
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
try {
  const tab = await browser.newPage(), wrong = [];
  tab.on('pageerror', (e) => wrong.push(e.message));
  await tab.goto(`http://localhost:${web.port}/`);
  await tab.addScriptTag({ content: bundle.outputFiles[0].text });
  await tab.click('p');
  const come = (n) => tab.evaluate(async (n) => { for (let i = 0; i < n; i++) await come(); }, n), until = (fn, ...a) => tab.waitForFunction(fn, a, { timeout: 15000 }).then(() => true, () => false);
  await come(3);
  check('with a few everybody is connected straight to everybody', await until(() => linked() === '2,2,2') && await tab.evaluate(() => calls) === 6, await tab.evaluate(() => `${linked()} ${calls}`));
  await come(7);
  check('with ten the server passes the voices on, and the connections are gone', await until(() => all.length === 10 && all.every((a) => a.voice.many && [...a.voice.others.values()].every((o) => !o.call && o.far && o.is.linked))), await tab.evaluate(() => linked()));
  await tab.evaluate(() => all[1].voice.open());
  check('all see who talks', await until(() => all.every((a, i) => i === 1 || a.voice.speakers.find((s) => s.id === 1).talking)));
  const [near, far] = await tab.evaluate(() => Promise.all([loud(0, 1), loud(9, 1)]));
  check('and hear it', near > 0.02 && far > 0.02, `${near.toFixed(3)} ${far.toFixed(3)}`);
  await tab.evaluate(() => all[2].voice.adjust(1, { muted: true }));
  check('but not who does not want to', await tab.evaluate(() => loud(2, 1)) < 0.001);
  await tab.evaluate(() => { all[3].voice.channel = 'red'; });
  await tab.waitForTimeout(200);
  const quiet = await tab.evaluate(async () => { got = {}; await new Promise((r) => setTimeout(r, 1000)); return [got[3] ?? 0, got[1] ?? 0, got[0] ?? 0]; });
  check('nothing of it reaches the device of somebody in another channel, nor one’s own', quiet[0] === 0 && quiet[1] === 0 && quiet[2] > 5, quiet.join());
  await tab.evaluate(() => all[4].voice.open());
  await tab.waitForTimeout(600);
  const both = await tab.evaluate(async () => { got = {}; await new Promise((r) => setTimeout(r, 1000)); return got[0]; });
  check('two who talk take no more messages than one', both > 5 && both <= 18, both);
  await tab.evaluate(() => { all[1].voice.muted = true; all[4].voice.shut(); });
  await tab.waitForTimeout(700);
  const none = await tab.evaluate(async () => { got = {}; await new Promise((r) => setTimeout(r, 600)); return [Object.keys(got).length, await loud(0, 1)]; });
  check('silent, nothing is sent', none[0] === 0 && none[1] < 0.001, none.join());
  await tab.evaluate(() => { all[1].voice.muted = false; all.splice(5).forEach((a) => a.room.leave()); });
  check('when many have left all are connected straight again', await until(() => all.every((a) => !a.voice.many) && linked() === '3,3,3,0,3'), await tab.evaluate(() => linked()));
  check('and the one who talks is still heard', await until(() => all[0].voice.speakers.find((s) => s.id === 1).talking));
  check('no errors', !wrong.length, wrong.join(' '));
} finally { await browser.close(); web.stop(true); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);

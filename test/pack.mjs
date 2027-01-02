// What a server writes comes out the same at the other end, in the same order, whatever a game has in its state.
import { grainOf, Packer, settle, Unpacker } from '../src/lan/pack.ts';

let failures = 0, seed = 7;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];
const grain = grainOf({ yaw: 0.01, hp: 1 }), none = grainOf();

/** Sends `to` after `chain`, the newest first, and gives what comes out and how long it was. */
const pass = (to, chain, g = none) => { const p = new Packer(g); p.start(2); if (chain.length) p.state(to, ...[0, 1, 2].map((i) => chain[i])); else p.whole(to); const data = p.done(), u = new Unpacker(data, g); return [chain.length ? u.state(...[0, 1, 2].map((i) => chain[i])) : u.whole(), data.byteLength, data]; };
const text = JSON.stringify;

const leaf = () => pick([() => null, () => true, () => false, () => 0, () => -0, () => -7, () => rnd() * 100 - 50, () => rnd() * 1e-5, () => 1e15 * rnd(), () => 1e300, () => 2 ** 32 * rnd() >>> 0, () => 2 ** 53 - 1, () => NaN, () => Infinity, () => '', () => 'a', () => '字😀', () => 'long '.repeat(30), () => undefined])();
const thing = (deep) => { const n = rnd(); if (deep > 3 || n < 0.5) return leaf(); if (n < 0.65) return Array.from({ length: rnd() * 5 | 0 }, () => thing(deep + 1)); if (n < 0.8) return Array.from({ length: rnd() * 5 | 0 }, () => ({ id: rnd() * 9 | 0, x: rnd() * 9, v: thing(deep + 1) })); return Object.fromEntries(Array.from({ length: rnd() * 6 | 0 }, () => [pick(['x', 'yaw', 'hp', 'id', '7', '3', '键', 'constructor', '#', 'toString']), thing(deep + 1)])); };
/** Some of it goes on, some of it is new, things come and go. */
const turn = (v, deep = 0) => {
  if (typeof v === 'number') return pick([() => v, () => v + 1, () => v + 0.05, () => v + rnd() * 1e5, () => leaf()])();
  if (rnd() < 0.05) return thing(deep);
  if (Array.isArray(v)) { const l = v.map((x) => turn(x, deep + 1)); if (rnd() < 0.2) l.splice(rnd() * l.length | 0, 1); if (rnd() < 0.2) l.splice(rnd() * l.length | 0, 0, thing(deep + 1)); if (rnd() < 0.1) l.reverse(); return l; }
  if (v && typeof v === 'object') { const o = {}, keys = Object.keys(v); if (rnd() < 0.1) keys.reverse(); for (const k of keys) if (rnd() > 0.05) o[k] = turn(v[k], deep + 1); if (rnd() < 0.1) o[pick(['n', 'x', '5'])] = thing(deep + 1); return o; }
  return rnd() < 0.9 ? v : leaf();
};
{
  let bad = '', order = '', shared = '', full = '', kept = 0;
  for (let run = 0; run < 400 && !bad; run++) {
    const g = run % 2 ? grain : none;
    let game = { a: thing(0), b: [thing(0)], c: { d: thing(1) } }, host = [], guest = [];
    for (let n = 0; n < 12; n++) {
      const now = settle(game, host[0], g);
      const [got] = pass(now, guest, g), [all] = pass(now, [], g);
      if (text(got) !== text(now)) bad ||= `run ${run} step ${n}\n${text(now)}\n${text(got)}`;
      if (text(all) !== text(now)) full ||= text(now).slice(0, 300);
      if (host[0] && text(settle(game, host[0], g)) !== text(now)) order ||= text(now).slice(0, 300);
      if (host[0] && now === host[0]) kept++;
      // One message that did not get through: the next one builds on what the other end has.
      if (rnd() < 0.8) guest = [got, ...guest].slice(0, 3);
      else if (rnd() < 0.3) guest = [];
      host = [now, ...host].slice(0, 3);
      game = rnd() < 0.1 ? structuredClone(game) : turn(game);
      if (!game || typeof game !== 'object') game = {};
    }
  }
  check('whatever a game has comes out the same, also after a gap', !bad, bad.slice(0, 900));
  check('and when all of it goes at once', !full, full);
  check('a copy is the same however often it is made', !order && !shared, order);
}
{
  const round = (v, g = none) => settle(v, undefined, g);
  check('numbers keep three digits, or what the game asks for', text(round({ x: 1.23456, yaw: 1.23456, hp: 9.6, z: -0.0001, list: { yaw: [0.123, 0.5] } }, grain)) === '{"x":1.235,"yaw":1.23,"hp":10,"z":0,"list":{"yaw":[0.12,0.5]}}', text(round({ x: 1.23456, yaw: 1.23456, hp: 9.6, z: -0.0001, list: { yaw: [0.123, 0.5] } }, grain)));
  const a = round({ still: { deep: [1, 2] }, x: 1 }), b = settle({ x: 2, still: { deep: [1, 2] } }, a, none);
  check('what stays is the same object, and the keys keep their order', b.still === a.still && Object.keys(b).join() === 'still,x' && settle({ x: 2, still: { deep: [1, 2] } }, b, none) === b);
}
{
  // Sixty-four who walk, with clocks that run down and much that seldom changes.
  const who = Array.from({ length: 64 }, (_, id) => ({ id, name: `N${id}`, x: rnd() * 90, z: rnd() * 90, vx: rnd() * 4 - 2, vz: rnd() * 4 - 2, calm: 30, hp: 100, kit: { job: 'scout', ammo: { rifle: { mag: 30, spare: 90 } } }, duck: false, run: true }));
  let chain = [], sizes = [];
  for (let n = 0; n < 40; n++) { for (const p of who) { p.x += p.vx / 20; p.z += p.vz / 20; p.calm -= 0.05; if (rnd() < 0.02) p.vx = -p.vx; } const now = settle({ tick: n * 3, who }, chain[0], none), [got, size] = pass(now, chain); if (text(got) !== text(now)) check('the walkers', false); sizes.push(size); chain = [got, ...chain].slice(0, 3); }
  check('who walks on costs little, and who stands nothing', sizes.at(-1) < 260, `${sizes[0]} bytes for all of it, ${sizes.at(-1)} for a step of 64`);
  const still = pass(chain[0], [chain[0], chain[0], chain[0]])[1];
  check('where nothing happens there is nothing to say', still === 2, still);
}
{
  // Nobody can be sure who has written it.
  const [, , good] = pass(settle({ list: [{ id: 1, x: 2 }, { id: 2, x: 3 }], s: 'text' }, undefined, none), []);
  let slow = 0, odd = '';
  for (let i = 0; i < 4000; i++) {
    const data = new Uint8Array(good.slice(0)); for (let k = 0; k < 3; k++) data[1 + (rnd() * (data.length - 1) | 0)] = rnd() * 256;
    const t = performance.now();
    try { const u = new Unpacker(data.buffer); if (i % 2) u.whole(); else u.state({ list: [{ id: 1, x: 2 }], s: '' }); } catch (e) { if (!(e instanceof Error)) odd = String(e); }
    slow = Math.max(slow, performance.now() - t);
  }
  check('rubbish is refused, and soon', !odd && slow < 200 && !('polluted' in {}), `${slow.toFixed(0)} ms at most`);
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);

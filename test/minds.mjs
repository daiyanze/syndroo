// Computer players without a browser: ways with costs, jumps and links, eyes and memory, walking among others. bun test/minds.mjs
import { build } from 'esbuild';

const { outputFiles } = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false });
const E = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? ` (${more})` : ''}`); };
const { Grid, NO_WAY, Rng } = E;

// ---- ways
{
  const g = new Grid(9, 5), way = g.way(8, 2);
  g.cost(3, 1, 9, 2, 3);
  g.work();
  const went = []; let x = 0.5, z = 2.5;
  for (let n = 0; n < 40 && !(x === 8.5 && z === 2.5); n++) { [x, z] = g.next(way, x, z, 1); went.push([x, z]); }
  check('a way goes round what is dear', x === 8.5 && went.every(([a, b]) => !(a > 3 && a < 5 && b > 1 && b < 4)), went.join(' '));
  const far = g.next(way, 0.5, 2.5);
  check('and no short cut leads across it', far[0] < 3 || far[1] < 1 || far[1] > 4, far.join());
  g.fill(3, 0, 2, 1, 1); g.fill(3, 4, 2, 1, 1); g.work();
  check('through it where that is the only way', g.next(way, 2.5, 2.5)[0] > 3 && way.far[2 * 9] > 100);
  g.cost(0, 0, 1, 9, 5); g.work();
  check('and the usual way again once it is not', way.far[2 * 9] === 40, way.far[2 * 9]);
}
{
  const g = new Grid(6, 6, { aslant: false }), way = g.way(5, 5);
  g.work();
  const p = [0.5, 0.5]; let steps = 0, skew = 0;
  while (way.far[Math.floor(p[1]) * 6 + Math.floor(p[0])]) { const q = g.next(way, ...p, 1); if (q[0] !== p[0] && q[1] !== p[1]) skew++; [p[0], p[1]] = q; steps++; }
  check('from cell to cell, never aslant', steps === 10 && !skew, `${steps} ${skew}`);
}
{
  // A wall of crates all across, with a gap of water beside it.
  const g = new Grid(9, 3, { jump: 1.2, effort: 2 }), way = g.way(8, 1);
  g.fill(4, 0, 1, 3, 1); g.work();
  const said = []; let x = 0.5, z = 1.5;
  for (let n = 0; n < 20; n++) { const l = g.leg(way, x, z); if (!l) break; said.push(`${l.how} ${l.x}`); x = l.x; z = l.z; }
  check('it walks up to a crate, jumps, steps down and goes on', said.join() === 'walk 3.5,jump 4.5,walk 5.5,walk 8.5', said.join());
  g.fill(4, 0, 1, 3, 2); g.work();
  check('one that is too high stops it', way.far[9] === NO_WAY && !g.leg(way, 0.5, 1.5));
  const away = g.link(3, 1, 5, 1, 4); g.work();
  const l = g.leg(way, 3.5, 1.5), before = g.leg(way, 1.5, 1.5);
  check('a link leads over it, and is told of where it begins', l.how === 'link' && l.x === 5.5 && before.how === 'walk' && before.x === 3.5, JSON.stringify([l, before]));
  const back = g.way(0, 1); g.work();
  check('but only one way', back.far[9 + 8] === NO_WAY);
  away(); g.work();
  check('and no more once it is taken away', way.far[9] === NO_WAY);
}
{
  // Against the plain way: every cell asks its neighbours until nothing changes. Then somebody walks it and pays as they go.
  const rng = new Rng(11); let wrong = 0, lost = 0, cells = 0;
  for (let n = 0; n < 60; n++) {
    const W = 14, H = 11, jump = n % 3 ? 0 : 1, aslant = n % 4 !== 1, effort = rng.int(5), g = new Grid(W, H, { jump, aslant, effort }), dear = new Array(W * H).fill(1), links = [];
    const goal = [rng.int(W), rng.int(H)], way = g.way(...goal);
    for (let i = 0; i < 45; i++) g.set(rng.int(W), rng.int(H), rng.pick([0.5, 1, 3, Infinity]));
    g.set(...goal, 0);
    // Changes come while the work is going on.
    g.work(rng.int(60));
    for (let i = 0; i < 40; i++) { const x = rng.int(W), z = rng.int(H), t = 1 + rng.int(20); g.cost(x, z, t); dear[z * W + x] = t; }
    for (let i = 0; i < 4; i++) { const l = [rng.int(W), rng.int(H), rng.int(W), rng.int(H), 1 + rng.int(9)]; if (g.at(l[0], l[1]) || g.at(l[2], l[3])) continue; g.link(...l); links.push(l); }
    while (!way.done || g.line.length || g.now) g.work(37);
    const price = (x, z, a, b) => {
      const from = g.at(x, z), to = g.at(a, b), skew = x !== a && z !== b;
      if (from === Infinity || to === Infinity || (skew && !aslant)) return Infinity;
      const level = [from, to, g.at(x, b), g.at(a, z)];
      if (jump ? to - from > jump || (skew && level.some((h) => h !== from)) : level.slice(0, skew ? 4 : 2).some((h) => h > 0)) return Infinity;
      return (skew ? 7 : 5) * dear[b * W + a] + (jump && to > from ? effort * 5 : 0);
    };
    const far = new Array(W * H).fill(Infinity); far[goal[1] * W + goal[0]] = 0;
    const steps = (x, z) => [...[-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [x + a, z + b])).filter(([a, b]) => (a !== x || b !== z) && a >= 0 && b >= 0 && a < W && b < H).map(([a, b]) => [a, b, price(x, z, a, b)]), ...links.filter((l) => l[0] === x && l[1] === z).map((l) => [l[2], l[3], l[4] * 5])];
    for (let again = true; again;) { again = false; for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) for (const [a, b, p] of steps(x, z)) if (far[b * W + a] + p < far[z * W + x]) { far[z * W + x] = far[b * W + a] + p; again = true; } }
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const want = far[z * W + x]; cells++;
      if ((want === Infinity ? NO_WAY : want) !== way.far[z * W + x]) { wrong++; continue; }
      if (want === Infinity) continue;
      let paid = 0, a = x, b = z;
      for (let i = 0; i < 300 && (a !== goal[0] || b !== goal[1]); i++) { const l = g.leg(way, a + 0.5, b + 0.5, 1); if (!l) break; const c = Math.floor(l.x), d = Math.floor(l.z); paid += Math.min(...steps(a, b).filter((s) => s[0] === c && s[1] === d).map((s) => s[2])); a = c; b = d; }
      if (paid !== want || a !== goal[0] || b !== goal[1]) lost++;
    }
  }
  check('every way is the cheapest there is, and following it costs just that', !wrong && !lost, `${wrong} wrong, ${lost} lost of ${cells}`);
}
{
  // The quick way for plain ground and the one for all others.
  const all = [96, { jump: 0.01 }].map((how) => { const g = new Grid(30, 20, how), rng = new Rng(4), way = g.way(15, 10); for (let i = 0; i < 120; i++) g.set(rng.int(30), rng.int(20), Infinity); g.work(); return way.far.join(); });
  check('plain ground is as far either way', all[0] === all[1]);
}
{
  // A room with a dead end: whoever runs from somebody at the door goes round the pillar, not into the corner.
  const g = new Grid(15, 9); g.fill(5, 2, 5, 5, Infinity);
  const a = { x: 2.5, z: 4.5 }, b = { x: 4.5, z: 4.5 }; let least = 99;
  for (let i = 0; i < 3000; i++) {
    const to = g.way(a.x, a.z), on = g.way(b.x, b.z); g.work();
    const run = g.flee(to, b.x, b.z), hunt = g.straight(a.x, a.z, b.x, b.z) ? [b.x, b.z] : g.next(on, a.x, a.z);
    for (const [p, t, v] of [[b, run, 0.06], [a, hunt, 0.055]]) if (t) { const d = Math.hypot(t[0] - p.x, t[1] - p.z); if (d > 0) { p.x += ((t[0] - p.x) / d) * Math.min(d, v); p.z += ((t[1] - p.z) / d) * Math.min(d, v); } g.push(p, 0.3, 0); }
    least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z));
  }
  check('whoever runs away is not caught by somebody slower', least > 1, least.toFixed(2));
}

// ---- eyes, ears, memory
{
  const w = { ...E.wits(0.5), far: 20 }, m = E.newMind(0), rng = new Rng(3), me = { id: 0, x: 0, y: 0 };
  const near = { id: 1, x: 5, y: 1 }, far = { id: 2, x: 8, y: 0 }, behind = { id: 3, x: -2, y: 0 }, out = { id: 4, x: 30, y: 0 }, all = [me, far, near, behind, out];
  const wall = new Set(), eyes = { clear: (_, o) => !wall.has(o), feel: 1 };
  const first = E.lookOut(m, w, me, all, eyes);
  wall.add(near);
  const second = E.lookOut(m, w, me, all, eyes);
  check('it sees the nearest in front of it that nothing hides', first === near && second === far && E.lookOut(m, w, me, [behind, out], eyes) === null);
  behind.x = -0.5;
  check('and feels one that is right behind it', E.lookOut(m, w, me, [behind], eyes) === behind);
  wall.clear(); m.foe = 2; far.x = 6.5;
  check('it does not change its mind for little', E.lookOut(m, w, me, all, { clear: () => true }) === far);
  m.foe = -1;
  E.notice(m, w, rng, 2);
  let secs = 0; while (!E.reacts(m, w)) { E.steady(m, w, rng, 1 / 60); secs += 1 / 60; }
  check('it takes its time to react', Math.abs(secs - w.react) < 0.03, secs.toFixed(3));
  const mean = (speed, level) => { let sum = 0; const ws = E.wits(level); for (let n = 0; n < 300; n++) { const q = E.newMind(); E.notice(q, ws, rng, 1); for (let i = 0; i < 90; i++) E.steady(q, ws, rng, 1 / 60, speed); sum += Math.abs(q.ex); } return sum / 300; };
  const still = mean(0, 0.5), runs = mean(5, 0.5), hard = mean(0, 1), easy = mean(0, 0);
  let wild = 0; for (let n = 0; n < 300; n++) { const q = E.newMind(); E.notice(q, w, rng, 1); wild += Math.abs(q.ex) / 300; }
  check('its aim gets better, less so at one who runs, and the good ones aim best', still < wild / 2 && runs > still * 1.5 && hard < still && still < easy, [wild, still, runs, hard, easy].map((v) => v.toFixed(4)).join());
  E.notice(m, w, rng, -1);
  E.remember(m, 8, 0, 1);
  const knows = E.hunch(m)?.join(); for (let i = 0; i < 62; i++) E.fade(m, 1 / 60);
  check('it remembers where somebody was, for a while', knows === '8,0' && E.hunch(m) === null && !E.reacts(m, w));
  let off = 0; for (let i = 0; i < 200; i++) { E.hear(m, rng, 10, 10, 2, 1); off = Math.max(off, Math.abs(m.hint[0] - 10), Math.abs(m.hint[1] - 10)); }
  check('what it hears is only roughly there', off > 1.5 && off <= 2, off.toFixed(2));
  check('a mind can be kept and goes on the same', (() => { const a = E.newMind(1), r1 = new Rng(9), r2 = new Rng(9); E.notice(a, w, r1, 1); E.notice(E.newMind(), w, r2, 1); const b = JSON.parse(JSON.stringify(a)); for (let i = 0; i < 50; i++) { E.steady(a, w, r1, 1 / 60); E.steady(b, w, r2, 1 / 60); } return JSON.stringify(a) === JSON.stringify(b); })());
  let yaw = 3; for (let i = 0; i < 10; i++) yaw = E.turnTo(yaw, -3, 0.05);
  check('it turns the short way round', Math.abs(E.angDiff(yaw, -3)) < 1e-9, yaw);
  const times = Array.from({ length: 30 }, (_, i) => { const q = E.newMind(0, i % 10), at = []; for (let t = 0; t < 600; t++) if (E.thinks(q, 10, rng)) at.push(t); return at; });
  const busy = new Array(600).fill(0); for (const t of times.flat()) busy[t]++;
  check('many do not think all at once', times.every((a) => a.length > 50 && a.length < 72) && Math.max(...busy.slice(30)) < 12, `${times[0].length}, ${Math.max(...busy)}`);
  const q = E.newMind(); q.px = 9;
  const said = [0, 0.1, 0.15, 3].map((x) => E.stuck(q, x, 0, 0.25));
  check('it notices that it does not get on', said.join() === '0,1,2,0', said.join());
  check('from easy to hard', E.wits(0).react > E.wits(0.5).react && E.wits(0.5).react > E.wits(1).react && E.wits(2).react === E.wits(1).react);
}

// ---- among others
{
  const walk = (all, steps, careful) => {
    let deep = 0, secs = steps;
    for (let i = 0; i < steps; i++) {
      const go = all.map((p) => { const dx = p.to[0] - p.x, dy = p.to[1] - p.y, d = Math.hypot(dx, dy), k = d > 0.3 ? 1 / d : 0; return careful ? E.among(p, dx * k, dy * k, all, 0.8, {}) : { x: dx * k, y: dy * k }; });
      all.forEach((p, n) => { p.x += go[n].x * 0.05; p.y += go[n].y * 0.05; });
      for (const a of all) for (const b of all) if (a !== b) deep = Math.max(deep, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y));
      if (secs === steps && all.every((p) => Math.hypot(p.to[0] - p.x, p.to[1] - p.y) < 0.5)) secs = i;
    }
    return { deep, secs, there: secs < steps };
  };
  const pair = () => [{ x: 0, y: 0, r: 0.3, to: [10, 0] }, { x: 10, y: 0, r: 0.3, to: [0, 0] }];
  const plain = walk(pair(), 600, false), kind = walk(pair(), 600, true);
  check('two that meet head on walk past each other', plain.deep > 0.5 && kind.deep < 0.05 && kind.there, JSON.stringify([plain, kind]));
  const ring = () => Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return { x: 6 * Math.cos(a), y: 6 * Math.sin(a), r: 0.3, to: [-6 * Math.cos(a), -6 * Math.sin(a)] }; });
  const through = walk(ring(), 1200, true);
  check('ten that cross in the middle all get through', through.there && through.deep < 0.2, JSON.stringify(through));
  const heap = Array.from({ length: 6 }, () => ({ x: 0, y: 0, r: 0.3, to: [0, 0] }));
  for (let i = 0; i < 400; i++) { const go = heap.map((p) => E.among(p, 0, 0, heap, 0.5, {})); heap.forEach((p, n) => { p.x += go[n].x * 0.05; p.y += go[n].y * 0.05; }); }
  const gaps = heap.flatMap((a, i) => heap.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
  check('those in the same place come apart', Math.min(...gaps) > 0.45, Math.min(...gaps).toFixed(2));
  const calm = { x: 0, y: 0, r: 0.3 };
  check('whoever stands is not pushed about by one who is only near', E.among(calm, 0, 0, [{ x: 0.7, y: 0, r: 0.3 }], 1).x === 0);
}
{
  const rng = new Rng(8); let wrong = 0, none = 0;
  for (let i = 0; i < 2000; i++) {
    const t = { x: rng.range(-50, 50), y: rng.range(-50, 50) }, vx = rng.range(-9, 9), vy = rng.range(-9, 9), v = rng.range(1, 15), m = E.intercept(3, 4, v, t, vx, vy);
    if (!m) { none++; if (v > Math.hypot(vx, vy)) wrong++; continue; }
    if (m.secs < 0 || Math.abs(Math.hypot(m.x - 3, m.y - 4) - v * m.secs) > 1e-6 * (1 + v * m.secs) || Math.abs(m.x - t.x - vx * m.secs) > 1e-6) wrong++;
  }
  check('a shot meets one who runs, or it is said that it cannot', !wrong && none > 50, `${wrong} wrong, ${none} never`);
  check('also at just the same speed', Math.abs(E.intercept(0, 0, 5, { x: 10, y: 0 }, -5, 0).secs - 1) < 1e-9 && E.intercept(0, 0, 5, { x: 10, y: 0 }, 5, 0) === null);
}
if (bad) { console.log(`${bad} failed`); process.exit(1); }

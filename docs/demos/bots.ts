import { Grid, Keys, Loop, Rng, among, fade, fillWindow, hunch, lookOut, newMind, notice, reacts, remember, showMind, steady, stuck, turnTo, wits } from 'syndroo';
import type { Mind } from 'syndroo';

const W = 26, H = 14, DT = 1 / 60;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const say = document.querySelector<HTMLElement>('#words')!.dataset;
const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' }, () => true);

const grid = new Grid(W, H);
for (const [x, z, w, d] of [[5, 2, 1, 7], [5, 2, 5, 1], [10, 6, 1, 6], [14, 0, 1, 5], [14, 8, 6, 1], [19, 3, 1, 6], [22, 10, 1, 4]] as const) grid.fill(x, z, w, d, 1);
// Mud: three times as dear to walk through, so ways go round it where they can.
const mud = [11, 1, 3, 4] as const;
grid.cost(mud[0], mud[1], 3, mud[2], mud[3]);

interface Body { id: number; x: number; y: number; r: number }
interface Guard extends Body { mind: Mind; posts: [number, number][]; at: number; text: string }
const rng = new Rng(4);
const me: Body = { id: 0, x: 2, y: 11, r: 0.35 };
const guards: Guard[] = ([[8, 4, 12, 12], [17, 2, 17, 12], [24, 3, 21, 12]] as const).map(([ax, ay, bx, by], i) => ({ id: i + 1, x: ax + 0.5, y: ay + 0.5, r: 0.35, mind: newMind(Math.PI, i), posts: [[ax + 0.5, ay + 0.5], [bx + 0.5, by + 0.5]], at: 1, text: '' }));
const all: Body[] = [me, ...guards];
let skill = { ...wits(0.5), far: 9 }, shown = true, tick = 0, to: [number, number] | null = null;

// In the grid y is called z.
const eyes = { clear: (a: Body, b: Body) => grid.clear(a.x, 0.5, a.y, b.x, 0.5, b.y), feel: 1.2 };

function guard(b: Guard): void {
  const m = b.mind;
  fade(m, DT);
  // Looking costs most, so each looks ten times a second, and not all in the same step.
  if ((tick + b.id) % 6 === 0) notice(m, skill, rng, lookOut<Body>(m, skill, b, [me], eyes)?.id ?? -1, hunch(m) ? 0.5 : 0);
  if (m.foe >= 0) { steady(m, skill, rng, DT); if (reacts(m, skill)) remember(m, me.x, me.y, 4); }

  const hunts = reacts(m, skill), guess = hunch(m);
  b.text = hunts ? say.hunts! : m.foe >= 0 ? say.sees! : guess ? say.looks! : say.walks!;
  const goal = guess ?? b.posts[b.at];
  if (Math.hypot(goal[0] - b.x, goal[1] - b.y) < 0.6) { if (guess) m.hintT = 0; else b.at = 1 - b.at; }
  // Straight there if it can, else along the way.
  const ahead = grid.straight(b.x, b.y, ...goal) ? goal : grid.next(grid.way(...goal), b.x, b.y);
  let dx = 0, dy = 0;
  if (ahead && !(m.foe >= 0 && !hunts)) { const d = Math.hypot(ahead[0] - b.x, ahead[1] - b.y) || 1; dx = (ahead[0] - b.x) / d; dy = (ahead[1] - b.y) / d; }
  if ((tick + b.id) % 30 === 0 && (dx || dy)) stuck(m, b.x, b.y, 0.2);
  if (m.stuck > 1) [dx, dy] = [-dy, dx];
  const walk = among(b, dx, dy, guards, 0.6);
  move(b, walk.x * (hunts ? 0.052 : 0.03), walk.y * (hunts ? 0.052 : 0.03));
  if (m.foe >= 0) m.yaw = turnTo(m.yaw, Math.atan2(me.y - b.y, me.x - b.x) + m.ex, skill.turn * DT, 0.2);
  else if (dx || dy) m.yaw = turnTo(m.yaw, Math.atan2(dy, dx), skill.turn * DT, 0.1);
}
function move(b: Body, dx: number, dy: number): void {
  const p = { x: b.x + dx, z: b.y + dy };
  grid.push(p, b.r, 0);
  b.x = p.x; b.y = p.z;
}

let cell = 1, left = 0, top = 0;
const point = (e: PointerEvent): void => { const k = canvas.width / innerWidth; to = [(e.clientX * k - left) / cell, (e.clientY * k - top) / cell]; };
canvas.addEventListener('pointerdown', point);
canvas.addEventListener('pointermove', (e) => { if (e.buttons) point(e); });
document.querySelector('#level')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  skill = { ...wits(Number(b.dataset.level)), far: 9 };
  for (const o of document.querySelectorAll('#level button')) o.setAttribute('aria-pressed', String(o === b));
});
const show = document.querySelector<HTMLElement>('#show')!;
show.addEventListener('click', () => { shown = !shown; show.setAttribute('aria-pressed', String(shown)); });

const loop = new Loop((dt) => {
  loop.steps(dt, () => {
    tick++;
    grid.work(600);
    const ax = keys.axis('left', 'right'), ay = keys.axis('up', 'down');
    if (ax || ay) to = null;
    const dx = to ? to[0] - me.x : ax, dy = to ? to[1] - me.y : ay, d = Math.hypot(dx, dy);
    if (d > 0.05) move(me, (dx / d) * 0.06, (dy / d) * 0.06); else to = null;
    for (const b of guards) guard(b);
    // Caught: back to the corner, and everybody forgets.
    if (guards.some((b) => Math.hypot(b.x - me.x, b.y - me.y) < 0.75)) { me.x = 2; me.y = 11; to = null; for (const b of guards) b.mind = newMind(b.mind.yaw); }
  });
  fillWindow(canvas);
  const bar = canvas.height * 0.15;
  cell = Math.min(canvas.width / W, (canvas.height - bar) / H);
  left = (canvas.width - W * cell) / 2; top = bar + (canvas.height - bar - H * cell) / 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#131a33'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(cell, 0, 0, cell, left, top);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { g.fillStyle = grid.at(x, y) ? '#8fa3d9' : x >= mud[0] && x < mud[0] + mud[2] && y >= mud[1] && y < mud[1] + mud[3] ? '#6b5647' : (x + y) % 2 ? '#35437c' : '#313e73'; g.fillRect(x, y, 1.02, 1.02); }
  if (shown) for (const b of guards) showMind(g, b.mind, b, { w: skill, walls: grid, path: [hunch(b.mind) ?? b.posts[b.at]], text: b.text, color: reacts(b.mind, skill) ? '#ff7aa8' : '#ffd23d' });
  for (const b of all) { g.fillStyle = b === me ? '#7ce0b8' : '#ff7aa8'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
});
loop.start();

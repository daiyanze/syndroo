// Shows what computer players see and where they go, for whoever makes the game. Drawn flat, in the units of the world: over a
// 2D game, or for a 3D one onto a small canvas beside it, with z for y. Not made for players, and not quick.
import { sight, type Blind } from './dark';
import { NO_WAY, type Grid, type Way } from './grid';
import type { Mind, Wits } from './mind';

export interface Revealed {
  w: Pick<Wits, 'react' | 'view' | 'far'>;
  /** What stops its eyes, as for `sight`. */
  walls?: readonly Blind[] | Grid | ((dx: number, dy: number) => number);
  /** Cells of a grid no higher than this do not. */
  under?: number;
  /** Where it means to go, one place after the other. */
  path?: readonly (readonly [x: number, y: number])[];
  /** What to add to its angles so that 0 points to the right, such as `-Math.PI / 2` where it is up. */
  turn?: number;
  /** How far to draw what it sees where `far` of its wits is more. */
  most?: number;
  /** A word above it, such as what it is about to do. */
  text?: string;
  color?: string;
  /** How long one of your units is on the screen, for the width of lines and letters. Without it, as the canvas is set. */
  scale?: number;
}
const scaleOf = (g: CanvasRenderingContext2D): number => { const m = g.getTransform(); return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1; };

/** One of them: how far it sees and what hides the rest, where it aims, where it believes somebody to be, and its way. Brighter once it has reacted. */
export function showMind(g: CanvasRenderingContext2D, m: Mind, at: { x: number; y: number }, how: Revealed): void {
  const { w, walls, under = 0, path, turn = 0, most = 12, text, color = '#ffd23d' } = how, px = 1 / (how.scale ?? scaleOf(g));
  const r = Math.min(w.far, most), yaw = m.yaw + turn, half = Math.min(w.view, Math.PI), acts = m.foe >= 0 && m.seen > w.react;
  g.save();
  g.lineWidth = 1.5 * px; g.strokeStyle = g.fillStyle = color; g.lineJoin = 'round';
  g.save();
  g.beginPath();
  if (half < Math.PI) g.moveTo(at.x, at.y);
  g.arc(at.x, at.y, r, yaw - half, yaw + half);
  g.clip();
  const shape = walls && sight(at.x, at.y, r, walls, 0, under);
  g.beginPath();
  if (shape) for (let i = 0; i < shape.length; i += 2) g.lineTo(shape[i], shape[i + 1]); else g.arc(at.x, at.y, r, 0, Math.PI * 2);
  g.globalAlpha = acts ? 0.4 : m.foe >= 0 ? 0.28 : 0.16;
  g.fill();
  // Where it aims, as far as it sees there.
  g.clip();
  g.globalAlpha = 0.9;
  g.beginPath(); g.moveTo(at.x, at.y); g.lineTo(at.x + Math.cos(yaw) * r, at.y + Math.sin(yaw) * r);
  g.stroke();
  g.restore();
  g.globalAlpha = 0.9;
  if (path?.length) {
    g.setLineDash([5 * px, 4 * px]);
    g.beginPath(); g.moveTo(at.x, at.y);
    for (const [x, y] of path) g.lineTo(x, y);
    g.stroke();
    g.setLineDash([]);
    const [x, y] = path[path.length - 1];
    g.beginPath(); g.arc(x, y, 4 * px, 0, Math.PI * 2); g.stroke();
  }
  if (m.hint && m.hintT > 0) {
    const [x, y] = m.hint, s = 5 * px;
    g.globalAlpha = Math.min(1, 0.3 + m.hintT / 3);
    g.beginPath(); g.moveTo(x - s, y - s); g.lineTo(x + s, y + s); g.moveTo(x + s, y - s); g.lineTo(x - s, y + s); g.stroke();
  }
  if (text) {
    g.globalAlpha = 1;
    // Letters of less than a pixel are not drawn everywhere, so they get the pixels of the screen.
    g.translate(at.x, at.y); g.scale(px, px);
    g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#000a';
    g.strokeText(text, 0, -14); g.fillText(text, 0, -14);
  }
  g.restore();
}

/** How far it is to a goal from everywhere, from near in yellow to far in blue. Where there is no way nothing is drawn. */
export function showWay(g: CanvasRenderingContext2D, grid: Grid, way: Way, alpha = 0.45): void {
  let most = 1;
  for (const d of way.far) if (d !== NO_WAY && d > most) most = d;
  g.save();
  g.globalAlpha *= alpha;
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
    const d = way.far[y * grid.w + x];
    if (d === NO_WAY) continue;
    g.fillStyle = `hsl(${50 + (d / most) * 190} 90% 55%)`;
    g.fillRect(x, y, 1, 1);
  }
  g.restore();
}

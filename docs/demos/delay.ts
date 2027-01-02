import { Loop, flat, picture } from 'syndroo';

const zh = document.documentElement.lang.startsWith('zh');
const canvas = (id: string) => document.querySelector<HTMLCanvasElement>(`#${id}`)!;
// The same bar on two canvases, made in two ways.
const halves = [
  { g: flat(canvas('usual')), name: zh ? '普通' : 'Usual', ground: '#4c5f9e' },
  { g: flat(canvas('low'), { lowDelay: true }), name: zh ? '低延迟' : 'Low delay', ground: '#3a4a8c' },
];

let k = 1;
const size = () => {
  k = picture.scale();
  for (const { g } of halves) { g.canvas.width = Math.round(innerWidth * k); g.canvas.height = Math.round((innerHeight / 2) * k); }
};
size();
addEventListener('resize', size);

let x = innerWidth / 2;
addEventListener('pointerdown', (e) => { x = e.clientX; });
addEventListener('pointermove', (e) => { x = e.clientX; });

const loop = new Loop(() => {
  for (const { g, name, ground } of halves) {
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = ground;                  // covers all of it, so nothing has to be cleared
    g.fillRect(0, 0, innerWidth, innerHeight / 2);
    g.fillStyle = '#ffd23d';
    g.fillRect(x - 30, 0, 60, innerHeight / 2);
    g.fillStyle = '#fff';
    g.font = '700 18px system-ui';
    g.fillText(name, 14, 30);
  }
});
loop.start();

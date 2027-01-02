// The same game with a server on the own network: one computer runs this and need not play, the others open its
// address. `bun run duo`, then `bun examples/duo/server.mjs`. Port and code of the room can be given: `... 8080 STAR`.
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ServerRoom } from '../../src/lan/server';
import { GOAL, legal, Sim } from './rules';

const [port = 8080, code = 'STAR'] = process.argv.slice(2);
const page = readFileSync(fileURLToPath(new URL('out/index.html', import.meta.url)));

const room = new ServerRoom({ game: 'duo', version: 6, seats: 4, code, back: 60 });
let sim = null, match = null, round = 0;
function begin() {
  match?.end();
  round++;
  sim = new Sim((Math.random() * 2 ** 31) | 0, room.seats.map((s) => s.id), (e) => match.tell(e));
  match = room.play({ step: (inputs) => sim.step(inputs), save: () => sim.s, check: legal, hold: (a) => ({ ...a, dash: false }), own: Sim.own }, { round });
  room.say({ begin: round });
}
// Any player may begin, but nobody ends a round that others are in.
room.on('said', (_, m) => { if (m?.want === 'begin' && (!match || sim.s.won >= 0) && room.seats.length > 1) begin(); });
// Everybody has left, so others may come in.
room.on('seats', (all) => { if (!all.length && match) { match.end(); match = null; void room.lock(false); } });

const web = Bun.serve({
  port: +port,
  fetch(req, server) {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/room/')) return server.upgrade(req, { data: { code: pathname.slice(6) } }) ? undefined : new Response('', { status: 400 });
    return pathname === '/' ? new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('', { status: 404 });
  },
  websocket: {
    maxPayloadLength: 1 << 18,
    open(ws) {
      if (ws.data.code !== code) { ws.send(JSON.stringify({ no: 'unknown' })); ws.close(); return; }
      ws.data.guest = room.enter({ send: (m) => ws.send(JSON.stringify(m)), text: (m) => ws.send(m), bytes: (b) => ws.send(b), close: () => ws.close(), behind: () => ws.getBufferedAmount() > 65536 });
    },
    message(ws, text) { let m = null; try { m = JSON.parse(text); } catch { /* Not from this game. */ } ws.data.guest?.heard(m); },
    close(ws) { ws.data.guest?.lost(); },
  },
});
const here = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address);
console.log(`First to ${GOAL} stars. Open one of these on every device:`);
for (const a of ['localhost', ...here]) console.log(`  http://${a}:${web.port}/?meet=server#${code}`);

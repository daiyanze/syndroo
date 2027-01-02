// A small game for up to four on one Wi-Fi: who gets ten stars first. It shows all that a game has to
// do for that: open or join a room, wait for the others, and hand its rules to a match.
import { Bits, fillWindow, Keys, Loop, onPress, star, Synth, Thumbs, Typing } from '../../src';
import { Chat, LanError, type Line, Match, meet, meetServer, meetTabs, MicError, type NoMic, qr, Room, Voice, type Why } from '../../src/lan';
import { type Act, type Event, GOAL, H, legal, Sim, type State, W } from './rules';

const zh = navigator.language.startsWith('zh');
const T = (a: string, b: string) => (zh ? a : b);
const WHY: Record<Why, string> = {
  solo: '', // Comes with its own words.
  unsupported: T('这个浏览器不支持联机。', 'This browser cannot play with others.'),
  offline: T('连不上配对服务，请检查网络后重试。', 'The meeting service does not answer. Check the connection and try again.'),
  unknown: T('没有这个房间，请核对房间码。', 'There is no room with this code.'),
  full: T('房间满了。', 'The room is full.'),
  closed: T('这一局已经开始了。', 'The round has begun.'),
  game: T('这是另一个游戏的房间。', 'That room plays another game.'),
  version: T('你们的版本不一样，请都刷新页面。', 'You have different versions. Reload the page on both devices.'),
  blocked: T('浏览器不允许访问本地网络，请在地址栏左边的网站设置里打开。', 'The browser may not reach the local network. Allow it in the site settings beside the address.'),
  hostblocked: T('房主的浏览器不允许访问本地网络，请房主在地址栏左边的网站设置里打开。', 'The host\'s browser may not reach the local network. The host can allow it in the site settings beside the address.'),
  unreachable: T('连不到对方。请确认连的是同一个 Wi-Fi，没有开 VPN。公共 Wi-Fi 常常不让设备互相连接。', 'Cannot reach the other device. Be on the same Wi-Fi without a VPN. Public Wi-Fi often keeps devices apart.'),
};
const NOMIC: Record<NoMic, string> = {
  denied: T('浏览器不允许用麦克风，请在地址栏左边的网站设置里打开。你仍然能听到别人。', 'The browser may not use the microphone. Allow it in the site settings beside the address. You can still hear the others.'),
  none: T('没有找到麦克风。你仍然能听到别人。', 'There is no microphone. You can still hear the others.'),
  busy: T('麦克风现在用不了，可能被别的程序占用了。', 'The microphone cannot be used now. Another program may have it.'),
  unsupported: T('要用 https 打开网页才能用麦克风。', 'The microphone needs a page opened over https.'),
};
const COLORS = ['#ff6b57', '#3aa0ff', '#37b679', '#b678ff'];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
document.documentElement.lang = zh ? 'zh-CN' : 'en';
for (const el of document.querySelectorAll<HTMLElement>('[data-en]')) if (!zh) el.textContent = el.dataset.en!;

// `?meet=tabs` needs no service, for two tabs of one browser. `?meet=https://…` asks another one. With `?meet=server`
// the page came from `server.mjs`, which has the room and the rules.
const where = new URLSearchParams(location.search).get('meet') ?? location.origin;
const about = { game: 'duo', version: 6, seats: 4, handover: true, back: 60, meet: where === 'tabs' ? meetTabs() : where === 'server' ? meetServer(`${location.origin}/room`) : meet(where) };
$('open').hidden = where === 'server';

const show = (name: 'start' | 'lobby' | 'play') => {
  document.body.dataset.at = name;
  // In the lobby there is room for the lines on the page, in the round they lie over it.
  (name === 'lobby' ? document.querySelector('.lobby')! : document.body).append($('lines'));
};
const say = (text: string) => { $('note').textContent = text; };
const trouble = (e: unknown) => { say(e instanceof LanError ? WHY[e.why] || e.message : String(e)); };

let room: Room | null = null;
let voice: Voice | null = null;
let chat: Chat | null = null;
let match: Match<State, Act> | null = null;
let sim: Sim | null = null;
let round = 0;
const color = (id: number) => COLORS[id % COLORS.length];
const nameOf = (id: number) => (id === room?.me ? T('你', 'You') : T(`玩家 ${id + 1}`, `Player ${id + 1}`));

// ---- the lobby ----
function enter(r: Room): void {
  room = r;
  say('');
  let gone = new Set<number>();
  const seats = () => {
    $('seats').replaceChildren(...r.seats.map((s) => { const li = document.createElement('li'); li.style.setProperty('--c', color(s.id)); li.textContent = nameOf(s.id) + (s.id === r.lead ? T('（房主）', ' (host)') : '') + (s.gone ? T('，正在重连', ', reconnecting') : s.away ? T('，暂时离开', ', away') : ''); return li; }));
    $<HTMLButtonElement>('begin').disabled = r.seats.filter((s) => !s.gone).length < 2;
    const now = new Set(r.seats.filter((s) => s.gone).map((s) => s.id));
    for (const id of now) if (!gone.has(id)) say(T(`${nameOf(id)}掉线了，座位保留一分钟。`, `${nameOf(id)} dropped out. The seat is kept for a minute.`));
    for (const id of gone) if (!now.has(id)) say(r.seats.some((s) => s.id === id) ? T(`${nameOf(id)}回来了。`, `${nameOf(id)} is back.`) : T(`${nameOf(id)}没有回来。`, `${nameOf(id)} did not come back.`));
    gone = now;
  };
  r.on('seats', seats);
  seats();
  r.on('said', (from, m) => { if (from === r.lead && m?.begin && !(match && m.begin === round)) begin(m.begin); });
  r.on('host', (id) => {
    hosts(r);
    say(id === r.me ? T('房主不在了，现在由你当房主。', 'The host is gone. You are the host now.') : T(`${nameOf(id)}现在是房主。`, `${nameOf(id)} is the host now.`));
    // The old one may have gone while it began a round, and not everybody has heard of it.
    if (r.host && match) r.say({ begin: round });
  });
  // The others may have begun another round meanwhile.
  r.on('link', (up) => { say(up ? T('重新连上了。', 'Connected again.') : T('连接断了，正在重连……', 'The connection broke. Trying to come back…')); if (up && r.round !== null && !(match && r.round === round)) begin(r.round); });
  r.on('ended', (how) => { quit(); say(how === 'left' ? T('房间关了，这一局结束。', 'The room was closed. The round is over.') : T('和房主的连接断了。', 'The connection to the host broke.')); });
  r.on('missed', (why) => say(why === 'blocked' ? WHY.blocked : T('有人想进来，但没连上。', 'Somebody tried to come in but could not connect.')));
  r.on('door', (open) => { hosts(r); say(open ? '' : T('配对服务断开了，正在重连。已经进来的人不受影响。', 'Lost the meeting service, trying again. Whoever is in stays in.')); });
  // First, so that a new player in an old seat is known as such before the voice asks who is blocked.
  write(r);
  talk(r);
  hosts(r);
  show('lobby');
  // Back after the page was loaded anew.
  if (r.round !== null) begin(r.round);
}
/** What only the host sees in the lobby. */
function hosts(r: Room): void {
  $('code').textContent = r.code;
  // On a server nobody is the host, and anybody may begin.
  $('begin').hidden = !r.host && !r.served;
  $('wait').hidden = r.host || r.served;
  // The computer with the server may have opened the page by a name that only it knows.
  const known = r.host || (r.served && location.hostname !== 'localhost');
  $('invite').hidden = !known;
  if (known) picture(`${location.href.split('#')[0]}#${r.code}`);
}
function picture(link: string): void {
  const cells = qr(link);
  const n = cells.length + 8;
  const path = cells.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  $('qr').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${path}"/></svg>`;
}
async function busy(what: () => Promise<Room>): Promise<void> {
  say(T('正在连接……', 'Connecting…'));
  document.body.classList.add('busy');
  try { enter(await what()); } catch (e) { trouble(e); } finally { document.body.classList.remove('busy'); }
}
$('open').onclick = () => { sound.wake(); void busy(() => Room.open(about)); };
$('join').onsubmit = (e) => { e.preventDefault(); sound.wake(); void busy(() => Room.join($<HTMLInputElement>('typed').value, about)); };
const start = () => { if (room!.served) return room!.say({ want: 'begin' }, { to: room!.lead }); round++; room!.say({ begin: round }); begin(round); };
$('begin').onclick = start;
for (const id of ['leave', 'out']) $(id).onclick = () => { room?.leave(); quit(); };
$('again').onclick = start;
function quit(): void { match?.end(); match = null; sim = null; room = null; voice = null; chat = null; typing.close(); $('bar').hidden = $('panel').hidden = $('quick').hidden = true; $('lines').replaceChildren(); $('talkers').textContent = ''; loop.stop(); say(''); show('start'); }

// ---- talking ----
/** From the first moment everybody hears the others. The microphone stays closed until its button is pressed. */
function talk(r: Room): void {
  const v = (voice = new Voice(r, $<HTMLSelectElement>('channel').value));
  v.volume = +$<HTMLInputElement>('loud').value;
  v.gain = +$<HTMLInputElement>('gain').value;
  v.doubled = $<HTMLInputElement>('doubled').checked;
  // `quit` may already have cleared the room when the last word comes.
  v.on('change', () => { if (voice === v) heard(v); });
  $('bar').hidden = false;
  $('voices').replaceChildren();
  heard(v);
}
function heard(v: Voice): void {
  $('mic').textContent = !v.live ? T('打开麦克风', 'Open the microphone') : v.muted ? T('取消静音', 'Unmute') : T('静音', 'Mute');
  $('mic').setAttribute('aria-pressed', String(v.live && !v.muted));
  $('deaf').textContent = v.deaf ? T('恢复收听', 'Hear them again') : T('不听别人', 'Hear nobody');
  $('deaf').setAttribute('aria-pressed', String(v.deaf));
  $('talk').classList.toggle('on', v.talking);
  $('talkers').textContent = v.speakers.filter((s) => s.talking).map((s) => nameOf(s.id)).join(T('、', ', '));
  const rows = $('voices');
  for (const el of [...rows.children] as HTMLElement[]) if (!v.speakers.some((s) => `${s.id}` === el.dataset.id)) el.remove();
  for (const s of v.speakers) {
    let row = rows.querySelector<HTMLElement>(`[data-id="${s.id}"]`);
    if (!row) {
      row = document.createElement('div');
      row.dataset.id = `${s.id}`;
      row.style.setProperty('--c', color(s.id));
      const name = document.createElement('span'), loud = document.createElement('input'), mute = document.createElement('button'), here = document.createElement('button');
      Object.assign(loud, { type: 'range', min: '0', max: '2', step: '0.05', value: '1' });
      loud.setAttribute('aria-label', T(`${nameOf(s.id)}的音量`, `Volume of ${nameOf(s.id)}`));
      loud.oninput = () => v.adjust(s.id, { volume: +loud.value });
      mute.className = 'plain';
      // One button for both: who is blocked is neither heard nor read.
      mute.onclick = () => { const on = !v.speakers.find((x) => x.id === s.id)?.muted; chat?.mute(s.id, on); v.adjust(s.id, { muted: on }); };
      here.className = 'plain';
      here.onclick = () => v.adjust(s.id, { beside: !v.speakers.find((x) => x.id === s.id)?.beside });
      row.append(name, loud, mute, here);
      rows.append(row);
      // Back after another one became the host.
      if (chat?.muted(s.id)) v.adjust(s.id, { muted: true });
    }
    row.classList.toggle('on', s.talking);
    row.children[0].textContent = nameOf(s.id) + (s.channel !== v.channel ? T(`（频道 ${s.channel}）`, ` (channel ${s.channel})`) : !s.linked ? T('（连接中）', ' (connecting)') : s.beside ? T('（在旁边，直接听得到）', ' (beside you, heard without this)') : s.mic ? '' : T('（麦克风关着）', ' (microphone off)'));
    row.children[2].textContent = s.muted ? T('取消屏蔽', 'Unblock') : T('屏蔽', 'Block');
    row.children[3].textContent = s.beside ? T('不在旁边', 'Not beside me') : T('在旁边', 'Beside me');
  }
}
async function openMic(id?: string): Promise<void> {
  const v = voice;
  if (!v) return;
  try {
    await v.open(id);
    say('');
    const all = await v.mics();
    $('mics').replaceChildren(...all.map((m, i) => new Option(m.name || T(`麦克风 ${i + 1}`, `Microphone ${i + 1}`), m.id, false, m.id === id)));
    $('which').hidden = all.length < 2;
  } catch (e) { say(e instanceof MicError ? NOMIC[e.why] : String(e)); }
}
$('talk').onclick = () => { $('quick').hidden = true; $('panel').hidden = !$('panel').hidden; $('talk').setAttribute('aria-expanded', String(!$('panel').hidden)); };
$('mic').onclick = () => { if (!voice) return; if (voice.live) voice.muted = !voice.muted; else { voice.muted = false; void openMic(); } };
$('deaf').onclick = () => { if (voice) voice.deaf = !voice.deaf; };
$('mics').onchange = () => void openMic($<HTMLSelectElement>('mics').value);
$('channel').onchange = () => { const c = $<HTMLSelectElement>('channel').value; if (voice) voice.channel = c; if (chat) chat.channel = c; whom(); };
$('doubled').onchange = () => { if (voice) voice.doubled = $<HTMLInputElement>('doubled').checked; };
$('loud').oninput = () => { if (voice) voice.volume = +$<HTMLInputElement>('loud').value; };
$('gain').oninput = () => { if (voice) voice.gain = +$<HTMLInputElement>('gain').value; };
// Held down, V lets a muted player talk.
let held = false;
addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && voice?.live && voice.muted) { held = true; voice.muted = false; } });
const letGo = () => { if (held && voice) voice.muted = true; held = false; };
addEventListener('keyup', (e) => { if (e.code === 'KeyV') letGo(); });
addEventListener('blur', letGo);

// ---- writing ----
const QUICK: Record<string, string> = { gather: T('集合', 'Gather here'), wait: T('等我', 'Wait for me'), nice: T('漂亮！', 'Nice one!'), again: T('再来一局？', 'Once more?') };
/** Whether the next line is only for the own channel. */
let near = false;
function whom(): void { $('whom').textContent = near ? T(`频道 ${$<HTMLSelectElement>('channel').value}`, `Channel ${$<HTMLSelectElement>('channel').value}`) : T('所有人', 'Everybody'); }
function write(r: Room): void {
  const c = (chat = new Chat(r, { channel: $<HTMLSelectElement>('channel').value, quick: QUICK }));
  c.on('line', (l) => { if (chat === c) line(l); });
  c.on('change', () => { if (chat !== c) return; for (const li of [...$('lines').children] as HTMLElement[]) if (c.muted(+li.dataset.from!)) li.remove(); if (voice) heard(voice); });
  $('lines').replaceChildren();
}
function line(l: Line): void {
  const li = document.createElement('li'), name = document.createElement('b');
  li.dataset.from = `${l.from}`;
  li.style.setProperty('--c', color(l.from));
  name.textContent = nameOf(l.from) + (l.channel ? T(`（频道 ${l.channel}）`, ` (channel ${l.channel})`) : '');
  li.append(name, l.text);
  $('lines').append(li);
  while ($('lines').children.length > 30) $('lines').firstElementChild!.remove();
  $('lines').scrollTop = $('lines').scrollHeight;
  // Old ones fade in the round, and show again while the player types.
  setTimeout(() => li.classList.add('old'), 8000);
}
function sent(how: string): boolean {
  if (how === 'soon') say(T('发得太快了，等一下再发。', 'Too many at once. Wait a moment.'));
  else if (how === 'ok') say('');
  return how !== 'soon';
}
const typing = new Typing($<HTMLInputElement>('text'), {
  on: () => !!chat,
  say: (text) => sent(chat!.say(text, { channel: near })),
  change: (open) => { document.body.classList.toggle('typing', open); if (open) { letGo(); $('panel').hidden = $('quick').hidden = true; $('lines').scrollTop = $('lines').scrollHeight; } },
});
$('write').onclick = () => typing.open();
$('whom').onclick = () => { near = !near; whom(); };
$('short').onclick = () => { $('panel').hidden = true; $('quick').hidden = !$('quick').hidden; };
$('quick').replaceChildren(...Object.entries(QUICK).map(([name, words], i) => {
  const b = document.createElement('button'), key = document.createElement('kbd');
  b.className = 'plain';
  key.textContent = `${i + 1}`;
  b.append(words, key);
  b.onclick = () => { sent(chat!.quick(name, { channel: near })); $('quick').hidden = true; };
  return b;
}));
onPress((e) => { const name = Object.keys(QUICK)[+(/^Digit([1-9])$/.exec(e.code)?.[1] ?? 0) - 1]; if (name && chat && !(e.target as Element).matches?.('input, select')) sent(chat.quick(name, { channel: near })); });
whom();

// ---- the round ----
const sound = new Synth({ star: [['triangle', 660, 990, 0.12, 0.2]], dash: [['hiss', 900, 300, 0.12, 0.12]], won: [['triangle', 523, 523, 0.14, 0.2], ['triangle', 784, 784, 0.3, 0.2]] });
const canvas = $<HTMLCanvasElement>('field');
const g = canvas.getContext('2d')!;
const bits = new Bits('#1d2433');
const keys = new Keys({ KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'dash' }, () => !!match);
const thumbs = new Thumbs<'dash'>($('pad'), $('stick'), () => sound.wake());

function begin(n: number): void {
  const r = room!;
  round = n;
  match?.end();
  keys.clear();
  bits.clear();
  const fresh = () => new Sim((Math.random() * 2 ** 31) | 0, r.seats.map((s) => s.id), (e) => match!.tell(e));
  if (r.host) sim = fresh();
  match = new Match<State, Act>(r, {
    read: () => {
      const t = thumbs.take();
      const p = thumbs.pulled;
      const a = { x: p ? p.dx / 46 : keys.axis('left', 'right'), y: p ? p.dy / 46 : keys.axis('up', 'down'), dash: keys.hit('dash') || t.has('dash') };
      keys.flush();
      return a;
    },
    step: (inputs) => sim!.step(inputs),
    save: () => sim!.s,
    // The host is gone, and this device goes on with the rules.
    load: (s) => { sim = fresh(); if (s) sim.load(s); },
    told: (e: Event) => {
      sound.play(e.kind);
      if (e.kind !== 'dash') for (let i = 0; i < 12; i++) bits.add({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(i * 0.52) * 160, vy: Math.sin(i * 0.52) * 160, drag: 3, t: 0.6, r: 6, color: '#ffc531' });
    },
    check: legal,
    hold: (a) => ({ ...a, dash: false }),
    glide: ['x', 'y'],
    leap: 200,
    own: Sim.own,
  }, n);
  show('play');
  loop.start();
}

const loop = new Loop((dt) => {
  if (!match) return;
  loop.steps(dt, () => match?.step());
  const s = match?.state(loop.between);
  const k = Math.min(innerWidth / W, innerHeight / H);
  const dpr = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) { canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1d2433'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(k * dpr, 0, 0, k * dpr, ((innerWidth - W * k) / 2) * dpr, ((innerHeight - H * k) / 2) * dpr);
  g.fillStyle = '#2a3348'; g.fillRect(0, 0, W, H);
  if (s) {
    for (const p of s.stars) star(g, p.x, p.y, 17, '#ffc531', 0, '#1d2433');
    for (const p of s.players) {
      g.fillStyle = color(p.id); g.beginPath(); g.arc(p.x, p.y, 22, 0, 7); g.fill();
      if (p.id === room?.me) { g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(); }
      if (!room?.seats.some((x) => x.id === p.id && !x.gone)) { g.fillStyle = '#2a3348cc'; g.fill(); }
    }
    bits.draw(g, dt);
    $('score').replaceChildren(...s.players.map((p) => { const b = document.createElement('b'); b.style.setProperty('--c', color(p.id)); b.textContent = `${nameOf(p.id)} ${p.score}/${GOAL}`; return b; }));
  }
  const over = !!s && s.won >= 0;
  $('over').hidden = !over;
  if (over) { $('won').textContent = s.won === room?.me ? T('你赢了！', 'You won!') : T(`${nameOf(s.won)} 赢了`, `${nameOf(s.won)} won`); $('again').hidden = !room?.host && !room?.served; }
  const host = room?.seats.find((s) => s.id === room!.lead);
  $('hold').hidden = over || (!match?.waiting && room?.linked !== false);
  $('hold').textContent = room?.linked === false ? T('连接断了，正在重连……', 'The connection broke. Trying to come back…') : host?.away ? T('房主切到别的地方了，过几秒会换别人当房主。', 'The host is looking at something else. In a few seconds somebody else takes over.') : room?.served ? T('等服务器的消息……', 'Waiting for the server…') : T('等房主的消息……', 'Waiting for the host…');
});

const given = location.hash.slice(1);
show('start');
const before = Room.before(about);
// Loaded anew in the middle of it. A link to another room counts more.
if (before && (!given || given === before)) void busy(() => Room.back(about));
if (given) { $<HTMLInputElement>('typed').value = given; $('typed').focus(); }
// For the test, which plays by what is on the screen.
Object.assign(window, { duo: () => ({ me: room?.me, room, state: match?.state(), voice: () => voice, chat: () => chat }) });

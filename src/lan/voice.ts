import { away, onAway } from '../away';
import { beside, LONG, match, rings, TUNE, tune } from './beside';
import { near, type Signal, stays, strip } from './peer';
import { canHear, canSay, Ear, Mouth } from './relay';
import type { Room } from './room';
import { CROWD, type Heard, type Said } from './voices';

export type NoMic =
  | 'denied' // The player, the browser or the system does not allow it.
  | 'none' // There is no microphone.
  | 'busy' // There is one, but it cannot be used now. Another program may have it.
  | 'unsupported'; // The browser cannot do it, or the page was not opened over https.
/** Why the microphone stays closed. The player still hears the others. */
export class MicError extends Error {
  constructor(readonly why: NoMic) { super(why); this.name = 'MicError'; }
}

export interface Speaker {
  id: number;
  /** Where this player is, or '' for nowhere. */
  channel: string;
  /** Whether the microphone is open and not muted. */
  mic: boolean;
  talking: boolean;
  /** Whether this device and that one are connected, or hear each other by way of a server. Only those in the own channel ever are. */
  linked: boolean;
  /** How loud this player is here: 0 is silent, 1 as it came, 2 at most. */
  volume: number;
  /** Not heard here. The player does not learn of it. */
  muted: boolean;
  /** In the same room, so that this player is heard through the air and not played as well. See `Voice.doubled` and `Voice.adjust`. */
  beside: boolean;
}

/** Between two devices. `n` tells one call from the one before. */
type Word =
  | { t: 'hi' | 'at'; channel: string; mic: boolean }
  | { t: 'bye' }
  | { t: 'beside'; on: boolean }
  | { t: 'set'; beside: boolean | null }
  | { t: 'ring' }
  | { t: 'again'; n: number }
  | ({ t: 'call'; n: number } & Signal)
  | Said | Heard;
interface Call { n: number; pc: RTCPeerConnection; early: RTCIceCandidateInit[]; told: boolean; own: RTCIceCandidateInit[]; late: number; brief?: boolean; sound?: { el: HTMLAudioElement; source: AudioNode; ear: AnalyserNode; long: AnalyserNode } }
interface Other { is: Speaker; gain: GainNode; call: Call | null; until: number; tries: number; timer: number; /** Whether this device and that one noticed that they are in one room, and how sure this one is. */ mine: boolean; theirs: boolean; hits: number; misses: number; late: number; sure: number; /** What a player said about it, which counts more. */ set: boolean | null; /** Whether its tune was heard here, until when to listen for it, and whether this device still has to play its own for that one. */ rung: boolean; listen: number; owes: boolean; song?: Float32Array; /** How clearly the last one was heard, to find out why it was not. */ clear: number; /** What comes by way of the server. */ far: Ear | null }

const LOUDEST = 2;
/** The others are this much as loud while the player here talks. No phone takes all of its loudspeaker out of the microphone. */
const HUSH = 0.5;
/** With as many others in a channel each bit of sound is half as long, and comes sooner by about 20 ms. With more, twice as many messages would crowd the Wi-Fi. */
const FEW = 2;
/** As loud as this counts as talking, and it goes on for as many milliseconds after. */
const TALK = 0.012;
const REST = 350;
/** The own microphone is compared with what comes in this much later, in seconds, so that both parts of a match fit. */
const HELD = 0.1;
/** Steps from one comparison to the next, of a tenth of a second. */
const EVERY = 4;
/** As many in a row, with the same delay, for one room, where a clear one counts twice; and as often not at all, or not for as many milliseconds, for two. */
const HITS = 4;
const CLEAR = 16;
const MISSES = 17;
const STALE = 120000;
/** A tune is announced this much before, in seconds, so that the others stop playing what comes in and hear it through the air or not at all. */
const AHEAD = 0.25;
/** So long they listen, in ms: until a slow loudspeaker and a slow microphone are done with it. */
const LISTEN = (AHEAD + TUNE + 0.9) * 1000;
/** Whoever opens the microphone last plays a tune. As close together as this, in ms, it is the one who calls. */
const TOGETHER = 1500;
const level = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(LOUDEST, v)) : 1);
const tidy = (channel: unknown) => String(channel ?? '').slice(0, 40);

/**
 * Players in one room who talk to each other. Everybody is connected straight to everybody in the same
 * channel, so what is said in one channel never reaches a device in another, not even that of the host.
 * On a server with more than 8 in one channel that would be too many connections. There everybody sends their voice
 * once, and the server passes it on to those in the channel.
 * It ends with the room.
 */
export class Voice {
  private c: AudioContext;
  private others = new Map<number, Other>();
  private mic: { stream: MediaStream; source: AudioNode } | null = null;
  /** What the microphone goes through, and what the others are sent. */
  private pre: GainNode;
  private ear: AnalyserNode;
  private held: DelayNode;
  private long: AnalyserNode;
  private out: MediaStreamAudioDestinationNode;
  private at: string;
  private hushed = false;
  private quiet = false;
  private twice = false;
  private tuned = true;
  private ticks = 0;
  /** While the tune of another device may come, and while that of this one does, in ms. */
  private hark = false;
  private ringing = 0;
  private opened = 0;
  private loud = 1;
  private sent = 1;
  private until = 0;
  private talks = false;
  private asked = 0;
  private n = 0;
  private over = false;
  private timer = 0;
  private heard = new Float32Array(1024);
  private longMic = new Float32Array(LONG);
  private longFar = new Float32Array(LONG);
  private listeners = new Set<() => void>();
  private unseat: () => void;
  private unhear: () => void;
  /** There are so many in the channel that the server passes the voices on, see voices.ts, and what the own one goes through then. */
  private many = false;
  private mouth: Mouth | null = null;
  /** How often it listens for who is talking, in ms. */
  private each = 0;

  /** Hears the others at once. The microphone stays closed until `open`. One room has one `Voice`. */
  constructor(private room: Room, channel = 'all') {
    this.at = tidy(channel);
    const c = (this.c = new AudioContext({ latencyHint: 'interactive' }));
    this.pre = c.createGain();
    this.ear = c.createAnalyser();
    this.ear.fftSize = 1024;
    this.held = new DelayNode(c, { maxDelayTime: HELD, delayTime: HELD });
    this.long = new AnalyserNode(c, { fftSize: LONG });
    this.held.connect(this.long);
    this.out = c.createMediaStreamDestination();
    this.out.channelCount = 1;
    this.pre.connect(this.ear);
    this.pre.connect(this.out);
    this.unhear = onAway(() => this.pace());
    this.pace();
    for (const e of ['pointerup', 'keydown']) addEventListener(e, this.wake, true);
    this.wake();
    const seats = room.on('seats', (seats) => { 
      for (const [id, o] of [...this.others]) {
        const seat = seats.find((s) => s.id === id);
        if (!seat) { this.forget(id); this.crowd(); }
        // It may come back, and then it says where it is. How loud it is here stays as it was.
        else if (seat.gone && o.is.channel) { o.is.channel = ''; o.is.mic = false; this.crowd(); this.link(o); this.changed(); }
      }
    });
    // What was said on the way to a host that was gone did not arrive.
    const host = room.on('host', () => this.tell('at'));
    // The others have hung up meanwhile.
    const link = room.on('link', (up) => { if (!up) return; for (const o of this.others.values()) { this.hang(o); o.tries = 0; } this.tell('hi'); this.changed(); });
    this.unseat = () => { seats(); host(); link(); };
    room.answer('call', { heard: (from, word) => this.hear(from, word), over: () => this.close() });
    if (room.closed) this.close(); else this.tell('hi');
  }

  // ---- the own side ----
  /** Whom this player talks with and hears. '' is nobody. */
  get channel(): string { return this.at; }
  set channel(name: string) {
    const to = tidy(name);
    if (this.over || to === this.at) return;
    this.at = to;
    this.tell('at');
    this.crowd();
    for (const o of this.others.values()) { o.owes = true; this.link(o); }
    this.changed();
  }
  /** Whether the microphone is open, muted or not. */
  get live(): boolean { return !!this.mic; }
  /** Mutes the microphone. Silence is sent instead. For a key to talk with, set it to false while the key is down. */
  get muted(): boolean { return this.hushed; }
  set muted(on: boolean) {
    if (this.hushed === !!on) return;
    this.hushed = !!on;
    this.hush();
    this.speak();
    if (this.mic) this.tell('at');
    this.changed();
  }
  /** How loud the own voice is sent: 0 is silent, 1 as it is, 2 at most. */
  get gain(): number { return this.sent; }
  set gain(v: number) { this.pre.gain.value = this.sent = level(v); this.feed(); this.changed(); }
  /** Whether the own voice is being sent and loud enough to be heard. */
  get talking(): boolean { return this.talks; }

  /**
   * Opens the microphone, for which the browser asks the player. Call it from a press. Called again with
   * the `id` of another one from `mics`, it changes to that. Throws a `MicError`.
   */
  async open(id?: string): Promise<void> {
    this.wake();
    if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported');
    if (this.over) return;
    const mine = ++this.asked;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) } });
    } catch (e) {
      const name = (e as Error)?.name;
      throw new MicError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'busy');
    }
    // It was closed, or asked for once more, while the player read the question.
    if (this.over || mine !== this.asked) { for (const t of stream.getTracks()) t.stop(); return; }
    this.drop();
    let source: AudioNode;
    try { source = this.c.createMediaStreamSource(stream); } catch { for (const t of stream.getTracks()) t.stop(); this.shown(); throw new MicError('busy'); }
    source.connect(this.pre);
    source.connect(this.held);
    this.mic = { stream, source };
    // It may be somewhere else by now.
    this.opened = performance.now();
    for (const o of this.others.values()) o.owes = true;
    // Pulled out, or taken away by the player.
    for (const t of stream.getTracks()) t.onended = () => { if (this.mic?.stream === stream) this.shut(); };
    this.hush();
    this.shown();
  }
  /** Closes the microphone, and the browser's sign for it goes out. The others can still be heard. */
  shut(): void { this.asked++; if (this.mic) { this.drop(); this.shown(); } }
  /** The microphones of this device. Browsers only name them after `open`. */
  async mics(): Promise<{ id: string; name: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId).map((d) => ({ id: d.deviceId, name: d.label }));
  }

  // ---- the others ----
  /** Everybody else in the room who has a `Voice`, in any channel. */
  get speakers(): readonly Speaker[] { return [...this.others.values()].map((o) => o.is).sort((a, b) => a.id - b.id); }
  /** How loud all the others are together: 0 is silent, 1 as they came, 2 at most. */
  get volume(): number { return this.loud; }
  set volume(v: number) { this.loud = level(v); this.balance(); this.changed(); }
  /** Hears nobody. The microphone is not touched. */
  get deaf(): boolean { return this.quiet; }
  set deaf(on: boolean) { this.quiet = !!on; this.balance(); this.changed(); }
  /**
   * For players with headphones: the others stay as loud while this player talks, and those who are in the same
   * room are played too. They are not played by themselves: the microphone over there
   * would hear the loudspeaker here, and everything said would come back again and again.
   */
  get doubled(): boolean { return this.twice; }
  set doubled(on: boolean) { this.twice = !!on; this.balance(); this.changed(); }
  /**
   * Whether this device plays a short tune when its microphone is open and somebody else's is too. Those who
   * hear it through the air know that they are in the same room. Without it only talking can show that, which takes longer and is less sure.
   */
  get chime(): boolean { return this.tuned; }
  set chime(on: boolean) { this.tuned = !!on; }
  /**
   * One player. How loud and whether muted is only for this device. `beside` says whether that player is in the same room, for
   * both devices, when they did not notice it or are wrong; null leaves it to them again. It is forgotten when the player leaves.
   */
  adjust(id: number, to: { volume?: number; muted?: boolean; beside?: boolean | null }): void {
    const o = this.others.get(id);
    if (!o) return;
    if (to.volume !== undefined) o.is.volume = level(to.volume);
    if (to.muted !== undefined) o.is.muted = to.muted;
    if (to.beside !== undefined) { o.set = to.beside; this.room.call('call', { t: 'set', beside: o.set }, id); o.is.beside = this.told(o); }
    this.play(o);
    this.changed();
  }

  /** Called whenever anything here is different, such as who is talking. Returns what stops it again. */
  on(what: 'change', fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Browsers only let sound begin from a press. The next one anywhere on the page does it by itself. */
  wake = (): void => {
    if (this.over) return;
    if (this.c.state !== 'running') void this.c.resume().catch(() => {});
    for (const o of this.others.values()) if (o.call?.sound?.el.paused) this.play(o);
  };
  /** Leaves the talk, but not the room. */
  close(): void {
    if (this.over) return;
    this.tell('bye');
    this.over = true;
    this.asked++;
    this.unseat();
    this.unhear();
    this.room.answer('call', null);
    clearInterval(this.timer);
    for (const e of ['pointerup', 'keydown']) removeEventListener(e, this.wake, true);
    for (const id of [...this.others.keys()]) this.forget(id);
    this.drop();
    this.speak();
    this.talks = false;
    void this.c.close().catch(() => {});
    this.changed();
    this.listeners.clear();
  }

  /** Out of sight nobody sees who is talking. An open microphone needs to know it all the same, for how loud the others are. */
  private pace(): void {
    const each = away() && (!this.mic || this.hushed) ? 1000 : 100;
    if (each === this.each || this.over) return;
    this.each = each;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.listen(), each) as unknown as number;
  }
  private changed(): void { this.pace(); for (const fn of [...this.listeners]) fn(); }
  private balance(): void { for (const o of this.others.values()) this.play(o); }
  /**
   * An element plays the others, and not the sound card of the page: browsers promise to take out of the
   * microphone what came in over a connection and is played as it is, but not what the page made of it.
   * It is also sooner. Only what an element cannot do takes the longer way: louder than it came, and on an
   * iPhone any loudness in between.
   */
  private play(o: Other): void {
    const loud = this.quiet || o.is.muted || this.hark || (o.is.beside && !this.twice) ? 0 : o.is.volume * this.loud, el = o.call?.sound?.el;
    if (el) { el.muted = !loud; el.volume = Math.min(1, loud); }
    const plain = !!el && (!loud || Math.abs(el.volume - loud) < 0.001);
    if (el && !plain) el.muted = true;
    // Not by way of the page, where nothing is taken out of the microphone for sure.
    if (el && plain && loud && this.talks && !this.twice) el.volume = loud * HUSH;
    o.gain.gain.value = plain ? 0 : o.far && this.talks && !this.twice ? loud * HUSH : loud;
    if (el?.paused) void el.play().catch(() => { /* With the next press, then. */ });
  }
  /** What the others are sent: the microphone as it is, which is soonest, or what was made of it. */
  private get voice(): MediaStreamTrack { return (this.sent === 1 && this.mic?.stream.getAudioTracks()[0]) || this.out.stream.getAudioTracks()[0]; }
  private feed(): void { for (const o of this.others.values()) for (const s of o.call?.pc.getSenders() ?? []) if (s.track !== this.voice) void s.replaceTrack(this.voice).catch(() => {}); }
  private hush(): void { for (const t of this.mic?.stream.getTracks() ?? []) t.enabled = !this.hushed; }
  private drop(): void {
    this.mic?.source.disconnect();
    for (const t of this.mic?.stream.getTracks() ?? []) { t.onended = null; t.stop(); }
    this.mic = null;
  }
  private shown(): void { this.feed(); this.speak(); this.tell('at'); this.changed(); }
  private tell(t: 'hi' | 'at' | 'bye', to?: number): void {
    if (!this.over) this.room.call('call', t === 'bye' ? { t } : { t, channel: this.at, mic: !!this.mic && !this.hushed }, to);
  }

  /** Looks whether the microphone here hears a player who is talking sooner than the network brings it. */
  private compare(o: Other, now: number): void {
    const far = o.call?.sound?.long;
    if (o.mine && !o.rung && o.is.talking && now - o.sure > STALE) this.settle(o, false);
    if (!far || !o.is.talking || !this.mic || this.hushed || this.c.state !== 'running') return;
    this.long.getFloatTimeDomainData(this.longMic);
    far.getFloatTimeDomainData(this.longFar);
    const same = beside(this.longMic, this.longFar, this.c.sampleRate, HELD);
    if (same === null) return;
    if (!same) { o.hits = Math.max(0, o.hits - 1); if (++o.misses >= MISSES && !o.rung) this.settle(o, false); return; }
    o.hits = (Math.abs(match.late - o.late) < 0.025 ? o.hits : 0) + (match.sharp > CLEAR ? 2 : 1);
    o.late = match.late;
    if (o.hits < HITS) return;
    o.misses = 0;
    o.sure = now;
    this.settle(o, true);
  }
  private settle(o: Other, mine: boolean): void {
    if (o.mine === mine) return;
    o.mine = mine;
    o.hits = o.misses = 0;
    this.room.call('call', { t: 'beside', on: mine }, o.is.id);
    this.together(o);
  }
  private together(o: Other): void { o.is.beside = this.told(o); this.play(o); this.changed(); }
  private told(o: Other): boolean { return o.set ?? (o.mine || o.theirs); }

  /** Plays the tune of this device when somebody has not had it yet, and listens for those of the others. */
  private chimes(now: number): void {
    const open = !!this.mic && !this.hushed && this.c.state === 'running';
    let due = false;
    for (const o of this.others.values()) {
      if (o.listen && open) {
        this.long.getFloatTimeDomainData(this.longMic);
        const heard = rings(this.longMic, (o.song ??= tune(o.is.id, this.c.sampleRate)), this.c.sampleRate);
        o.clear = Math.max(o.clear, match.sharp);
        if (heard) { o.listen = 0; o.rung = true; this.settle(o, true); }
      }
      // Not heard any more: from here on only talking shows it.
      if (o.listen && now > o.listen) { o.listen = 0; if (open) { o.rung = false; o.misses = 0; } }
      if (open && o.owes && o.is.linked && o.is.mic) due = true;
    }
    const hark = [...this.others.values()].some((o) => o.listen);
    if (hark !== this.hark) { this.hark = hark; this.balance(); }
    if (!due || !this.tuned || this.twice || hark || now < this.ringing) return;
    for (const o of this.others.values()) if (o.is.linked && o.is.mic) o.owes = false;
    this.ringing = now + LISTEN;
    this.room.call('call', { t: 'ring' });
    const song = tune(this.room.me, this.c.sampleRate), b = this.c.createBuffer(1, song.length, this.c.sampleRate), s = this.c.createBufferSource();
    b.copyToChannel(song, 0);
    s.buffer = b;
    s.connect(this.c.destination);
    s.start(this.c.currentTime + AHEAD);
  }

  /** Looks who is talking. */
  private listen(): void {
    const now = performance.now();
    const loud = (ear: AnalyserNode) => { ear.getFloatTimeDomainData(this.heard); let sum = 0; for (const v of this.heard) sum += v * v; return Math.sqrt(sum / this.heard.length) > TALK; };
    let news = false;
    if (this.mic && !this.hushed && loud(this.ear)) this.until = now + REST;
    const talks = !!this.mic && !this.hushed && now < this.until;
    if (talks !== this.talks) { this.talks = talks; this.balance(); news = true; }
    for (const o of this.others.values()) {
      const ear = o.call?.sound?.ear;
      if (ear && loud(ear)) o.until = now + REST;
      const on = (!!ear || !!o.far) && o.is.mic && now < o.until;
      if (on !== o.is.talking) { o.is.talking = on; news = true; }
    }
    if (news) this.changed();
    this.chimes(now);
    if (++this.ticks % EVERY === 0) for (const o of this.others.values()) this.compare(o, now);
  }

  // ---- connecting ----
  private hear(from: number, w: Word): void {
    if (this.over || !w) return;
    if (w.t === 'heard' && this.room.served && from === this.room.lead) { this.comes(w); return; }
    if (from === this.room.me || !this.room.seats.some((s) => s.id === from)) return;
    if (w.t === 'bye') { if (this.others.has(from)) { this.forget(from); this.crowd(); this.changed(); } return; }
    if (w.t === 'hi' || w.t === 'at') {
      let o = this.others.get(from);
      if (!o) {
        const gain = this.c.createGain();
        gain.gain.value = 0;
        gain.connect(this.c.destination);
        o = { is: { id: from, channel: '', mic: false, talking: false, linked: false, volume: 1, muted: false, beside: false }, gain, call: null, until: 0, tries: 0, timer: 0, mine: false, theirs: false, hits: 0, misses: 0, late: 0, sure: 0, set: null, rung: false, listen: 0, owes: true, clear: 0, far: null };
        this.others.set(from, o);
      }
      // Somebody who begins anew knows nothing of an old call.
      if (w.t === 'hi') { o.mine = o.theirs = o.rung = false; o.is.beside = this.told(o); o.hits = o.misses = 0; o.owes = this.leads(o); this.hang(o); this.tell('at', from); if (o.set !== null) this.room.call('call', { t: 'set', beside: o.set }, from); }
      const came = tidy(w.channel) !== o.is.channel || (w.mic === true && !o.is.mic);
      o.is.channel = tidy(w.channel);
      o.is.mic = w.mic === true;
      // That one plays its tune, and once is enough.
      if (w.t === 'at' && came && o.is.mic && this.mic && !this.hushed && !(this.leads(o) && performance.now() - this.opened < TOGETHER)) o.owes = false;
      this.crowd();
      this.link(o);
      this.changed();
      return;
    }
    const o = this.others.get(from);
    if (o && w.t === 'beside') { o.theirs = w.on === true; this.together(o); return; }
    if (o && w.t === 'set') { o.set = typeof w.beside === 'boolean' ? w.beside : null; this.together(o); return; }
    if (!o || !this.near(o)) return;
    if (w.t === 'ring') { o.listen = performance.now() + LISTEN; o.clear = 0; this.hark = true; this.balance(); return; }
    if (w.t === 'again') { if (this.leads(o) && o.call?.n === w.n) this.retry(o); return; }
    if (w.t !== 'call' || this.many) return;
    if (w.sdp?.type === 'offer' && !this.leads(o)) { this.hang(o); this.dial(o, w.n); }
    if (o.call && o.call.n === w.n) void this.take(o, o.call, w);
  }
  /** Looks whether there are so many here that the server has to pass the voices on. Everybody counts the same people, so all come to the same. */
  private crowd(): void {
    const many = this.room.served && !!this.at && [...this.others.values()].filter((o) => this.near(o)).length >= CROWD;
    if (many === this.many) return;
    this.many = many;
    for (const o of this.others.values()) this.link(o);
    this.speak();
  }
  /** Begins to send the own voice to the server, or ends it. */
  private speak(): void {
    const on = this.many && !this.over && !!this.mic && !this.hushed && canSay();
    if (on === !!this.mouth) return;
    this.mouth?.close();
    this.mouth = on ? new Mouth(this.c, this.pre, (n, d) => { if (!this.over) this.room.call('call', { t: 'said', n, d }, this.room.lead); }) : null;
  }
  private comes(w: Heard): void {
    for (const [id, n, d] of w.all) {
      const o = this.others.get(id);
      if (!o?.far || !this.near(o)) continue;
      o.until = performance.now() + REST;
      if (!o.is.muted && !this.quiet) o.far.take(n, d);
    }
  }
  private near(o: Other): boolean { return !!this.at && o.is.channel === this.at; }
  /** Of two devices, always the same one calls. */
  private leads(o: Other): boolean { return this.room.me < o.is.id; }

  /** Calls or hangs up, as the channels say. */
  private link(o: Other): void {
    if (!this.near(o)) { this.hang(o); o.tries = 0; return; }
    if (this.many) { if (o.far) return; this.hang(o); o.tries = 0; if (canHear()) { o.far = new Ear(this.c, o.gain); o.is.linked = true; this.play(o); } return; }
    if (o.far) this.hang(o);
    if (o.call || o.timer || !this.leads(o)) return;
    const call = this.dial(o, ++this.n);
    if (call) void this.describe(o, call).catch(() => this.broke(o, call));
  }
  private dial(o: Other, n: number): Call | null {
    let pc: RTCPeerConnection;
    // As in `Peer`: no servers, so there is no way into another network.
    try { pc = new RTCPeerConnection({ iceServers: [] }); } catch { return null; }
    const call: Call = (o.call = { n, pc, early: [], told: false, own: [], late: 0 });
    call.late = setTimeout(() => this.broke(o, call), 15000) as unknown as number;
    if (this.leads(o)) pc.addTransceiver(this.voice, { direction: 'sendrecv', streams: [this.out.stream] });
    pc.onicecandidate = ({ candidate: c }) => { if (c?.candidate && stays(c.candidate)) { if (call.told) this.room.call('call', { t: 'call', n, ice: c.toJSON() }, o.is.id); else call.own.push(c.toJSON()); } };
    pc.ontrack = ({ track }) => {
      if (o.call !== call || call.sound) return;
      const stream = new MediaStream([track]);
      // Chrome only hands on what comes in when an element plays it too, even a muted one.
      const el = new Audio();
      el.srcObject = stream;
      const source = this.c.createMediaStreamSource(stream), ear = new AnalyserNode(this.c, { fftSize: 1024 }), long = new AnalyserNode(this.c, { fftSize: LONG });
      source.connect(long);
      source.connect(ear);
      source.connect(o.gain);
      call.sound = { el, source, ear, long };
      this.play(o);
    };
    pc.onconnectionstatechange = async () => {
      if (o.call !== call) return;
      const s = pc.connectionState;
      if (s === 'failed') return this.broke(o, call);
      if (s === 'connected') {
        clearTimeout(call.late);
        if (!(await near(pc).catch(() => true))) { if (o.call === call) this.hang(o); return; }
        if (o.call !== call) return;
        o.tries = 0;
      }
      const on = pc.connectionState === 'connected';
      if (o.is.linked !== on) { o.is.linked = on; this.changed(); }
    };
    return call;
  }
  /** Asks the other side for short bits. Who is called does as the one who calls. */
  private short(call: Call, sdp: string): string {
    const few = call.brief ?? [...this.others.values()].filter((o) => this.near(o)).length <= FEW;
    return few ? sdp.replace(/a=rtpmap:\d+ opus[^\r\n]*\r\n/i, '$&a=ptime:10\r\n') : sdp;
  }
  private async describe(o: Other, call: Call): Promise<void> {
    await call.pc.setLocalDescription();
    if (o.call !== call) return;
    const d = call.pc.localDescription!;
    this.room.call('call', { t: 'call', n: call.n, sdp: { type: d.type, sdp: this.short(call, strip(d.sdp)) } }, o.is.id);
    call.told = true;
    for (const ice of call.own.splice(0)) this.room.call('call', { t: 'call', n: call.n, ice }, o.is.id);
  }
  private async take(o: Other, call: Call, s: Signal): Promise<void> {
    const { pc } = call;
    try {
      if (s.sdp) {
        await pc.setRemoteDescription({ type: s.sdp.type, sdp: strip(String(s.sdp.sdp)) });
        for (const c of call.early.splice(0)) await pc.addIceCandidate(c);
        if (s.sdp.type === 'offer') {
          call.brief = /^a=ptime:10\r?$/m.test(String(s.sdp.sdp));
          const t = pc.getTransceivers()[0];
          t.direction = 'sendrecv';
          await t.sender.replaceTrack(this.voice);
          await this.describe(o, call);
        }
      } else if (s.ice && stays(String(s.ice.candidate))) {
        if (pc.remoteDescription) await pc.addIceCandidate(s.ice); else call.early.push(s.ice);
      }
    } catch { if (o.call === call) this.broke(o, call); }
  }
  private broke(o: Other, call: Call): void {
    if (o.call !== call) return;
    if (this.leads(o)) this.retry(o);
    else { this.room.call('call', { t: 'again', n: call.n }, o.is.id); this.hang(o); }
    this.changed();
  }
  /** Once more, after a while that gets longer. */
  private retry(o: Other): void {
    this.hang(o);
    o.timer = setTimeout(() => { o.timer = 0; this.link(o); }, Math.min(15000, 500 * 2 ** o.tries++)) as unknown as number;
  }
  private hang(o: Other): void {
    clearTimeout(o.timer);
    o.timer = 0;
    o.until = 0;
    o.is.linked = o.is.talking = false;
    if (o.far) { o.far.close(); o.far = null; o.gain.gain.value = 0; }
    const call = o.call;
    if (!call) return;
    o.call = null;
    clearTimeout(call.late);
    call.sound?.source.disconnect();
    if (call.sound) { call.sound.el.pause(); call.sound.el.srcObject = null; }
    o.gain.gain.value = 0;
    call.pc.close();
  }
  private forget(id: number): void {
    const o = this.others.get(id);
    if (!o) return;
    this.others.delete(id);
    this.hang(o);
    o.gain.disconnect();
  }
}

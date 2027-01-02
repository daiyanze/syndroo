// The voice of this device as small bits for a server, and those of the others as sound again. See voices.ts.
import { BIT, BITS } from './voices';

const RATE = 48000, SIZE = (RATE * BIT) / 1000;
/** Bits per second of one voice. Speech is clear with it. */
const SPEED = 24000;
/** Before one is loud enough there are already as many bits, so that no word loses its beginning; and one is not silent for as many after. */
const BEFORE = 5;
const AFTER = 20;
/** As loud as this counts as talking, the same as in voice.ts. */
const TALK = 0.012;
/** Seconds that what comes in waits at first, so that the next one is there in time, and at most. */
const WAIT = 0.08;
const LATE = 0.4;

/** Takes the sound out in pieces of one bit. It runs beside the page, which may be busy. */
const TAKE = `registerProcessor('syndroo-take', class extends AudioWorkletProcessor {
  constructor() { super(); this.o = new Float32Array(${SIZE}); this.n = 0; this.at = 0; this.last = 0; }
  process([[i]]) {
    if (!i) return true;
    const by = sampleRate / ${RATE};
    for (; this.at < i.length; this.at += by) {
      const k = Math.floor(this.at), a = k ? i[k - 1] : this.last;
      this.o[this.n++] = a + (i[k] - a) * (this.at - k);
      if (this.n === ${SIZE}) { this.port.postMessage(this.o); this.n = 0; }
    }
    this.at -= i.length; this.last = i[i.length - 1];
    return true;
  }
});`;

const text = (b: Uint8Array): string => { let s = ''; for (const c of b) s += String.fromCharCode(c); return btoa(s); };
const bytes = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** What of it this browser can do. Without it one is not heard, or hears nobody, in a room with many. */
export const canSay = (): boolean => typeof AudioEncoder !== 'undefined' && typeof AudioWorkletNode !== 'undefined';
export const canHear = (): boolean => typeof AudioDecoder !== 'undefined';

/** Turns the sound of `from` into bits while somebody talks. */
export class Mouth {
  private node: AudioWorkletNode | null = null;
  private coder: AudioEncoder;
  private before: Float32Array[] = [];
  private after = 0;
  private n = 0;
  private bits: string[] = [];
  private over = false;
  constructor(private c: AudioContext, private from: AudioNode, private send: (n: number, bits: string[]) => void) {
    this.coder = new AudioEncoder({ output: (chunk) => this.made(chunk), error: () => this.close() });
    this.coder.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: SPEED });
    void this.begin();
  }
  private async begin(): Promise<void> {
    const at = URL.createObjectURL(new Blob([TAKE], { type: 'text/javascript' }));
    try { await this.c.audioWorklet.addModule(at); } catch { return; } finally { URL.revokeObjectURL(at); }
    if (this.over) return;
    this.node = new AudioWorkletNode(this.c, 'syndroo-take', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    this.node.port.onmessage = ({ data }) => this.take(data as Float32Array);
    this.from.connect(this.node);
  }
  private take(s: Float32Array): void {
    if (this.over || this.coder.state !== 'configured') return;
    let sum = 0;
    for (const v of s) sum += v * v;
    if (Math.sqrt(sum / s.length) > TALK) this.after = AFTER; else if (this.after) this.after--;
    this.before.push(s);
    if (!this.after) { if (this.before.length > BEFORE) this.before.shift(); return; }
    for (const b of this.before.splice(0)) {
      const data = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: SIZE, numberOfChannels: 1, timestamp: this.n++ * BIT * 1000, data: b as Float32Array<ArrayBuffer> });
      this.coder.encode(data);
      data.close();
    }
  }
  private made(chunk: EncodedAudioChunk): void {
    const b = new Uint8Array(chunk.byteLength);
    chunk.copyTo(b);
    this.bits.push(text(b));
    if (this.bits.length < BITS) return;
    const first = Math.round(chunk.timestamp / (BIT * 1000)) - this.bits.length + 1;
    this.send(Math.max(0, first), this.bits);
    this.bits = [];
  }
  close(): void {
    if (this.over) return;
    this.over = true;
    if (this.node) { this.from.disconnect(this.node); this.node.port.onmessage = null; this.node.port.close(); }
    if (this.coder.state !== 'closed') this.coder.close();
  }
}

/** Plays the bits of one player into `to`. */
export class Ear {
  private decoder: AudioDecoder | null = null;
  /** When the next bit begins, by the clock of the sound card, and its number. */
  private next = 0;
  private due = -1;
  private playing = new Set<AudioBufferSourceNode>();
  constructor(private c: AudioContext, private to: AudioNode) {}
  take(n: number, bits: readonly string[]): void {
    if (this.c.state !== 'running') return;
    if (!this.decoder || this.decoder.state === 'closed') {
      this.decoder = new AudioDecoder({ output: (d) => this.play(d), error: () => { this.decoder = null; } });
      this.decoder.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1 });
    }
    // Something was not said or got lost: what comes now waits a little again.
    if (n !== this.due && this.next < this.c.currentTime + WAIT) this.next = 0;
    this.due = n + bits.length;
    bits.forEach((b, i) => {
      try { this.decoder?.decode(new EncodedAudioChunk({ type: 'key', timestamp: (n + i) * BIT * 1000, data: bytes(b) as Uint8Array<ArrayBuffer> })); } catch { /* It is no sound. */ }
    });
  }
  private play(d: AudioData): void {
    const now = this.c.currentTime, b = this.c.createBuffer(1, d.numberOfFrames, d.sampleRate), s = this.c.createBufferSource();
    d.copyTo(b.getChannelData(0), { planeIndex: 0, format: 'f32-planar' });
    d.close();
    if (this.next < now) this.next = now + WAIT;
    // So much has piled up that it would stay late for good.
    if (this.next > now + LATE) return;
    s.buffer = b;
    s.connect(this.to);
    s.onended = () => { this.playing.delete(s); s.disconnect(); };
    s.start(this.next);
    this.playing.add(s);
    this.next += b.duration;
  }
  close(): void {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
    for (const s of this.playing) { s.onended = null; s.stop(); s.disconnect(); }
    this.playing.clear();
  }
}

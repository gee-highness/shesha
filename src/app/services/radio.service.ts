import { Injectable, inject, signal } from '@angular/core';
import { AudioService } from './audio.service';

interface Station { id: string; name: string; tag: string; bpm: number; root: number; scale: number[]; prog: number[][]; kind: 'house' | 'gospel' | 'rock' }
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
export const STATIONS: Station[] = [
  { id: 'shesha', name: 'Shesha FM', tag: 'Amapiano & house from Manzini', bpm: 112, root: 45, scale: MINOR, prog: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]], kind: 'house' },
  { id: 'sibebe', name: 'Sibebe Gospel', tag: 'Voices over the hills', bpm: 76, root: 50, scale: MAJOR, prog: [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]], kind: 'gospel' },
  { id: 'lowveld', name: 'Lowveld Rock', tag: 'Guitars, dust and tar', bpm: 128, root: 40, scale: MINOR, prog: [[0, 4, 7], [5, 9, 12], [3, 7, 10], [4, 8, 11]], kind: 'rock' },
];
const DJ = ['You are listening to {n}, the sound of the Kingdom.', 'Manzini, Matsapha, Mbabane: {n} is with you all the way.', 'Drive safe on the MR3, we play it smooth on {n}.', 'That was a hot one. Stay tuned to {n}.', 'Traffic is moving slowly near the bus rank, take your time.'];

/**
 * In-car radio: three procedurally generated stations (Web Audio, no samples to license): a four-on-the-floor house groove with
 * log-drum bass, a slow gospel choir pad, a power-chord rock riff; an occasional DJ line via the browser's speech synthesis.
 * Scheduling is look-ahead (25 ms timer, 0.2 s window) so it never glitches under frame drops.
 */
@Injectable({ providedIn: 'root' })
export class RadioService {
  private audio = inject(AudioService);
  readonly station = signal(-1);   // -1 = off
  readonly now = signal('Radio off');
  private gain: GainNode | null = null; private timer: ReturnType<typeof setInterval> | null = null; private nextT = 0; private step = 0; private djT = 0;
  private noise: AudioBuffer | null = null;

  get stations(): Station[] { return STATIONS; }
  cycle(): void { this.set(this.station() >= STATIONS.length - 1 ? -1 : this.station() + 1); }
  set(i: number): void {
    this.station.set(i);
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.gain) { this.gain.gain.setTargetAtTime(0, this.gain.context.currentTime, 0.05); }
    try { speechSynthesis.cancel(); } catch { /* none */ }
    if (i < 0) { this.now.set('Radio off'); return; }
    const b = this.audio.bus(); if (!b) { this.now.set(STATIONS[i].name); return; }
    if (!this.gain) { this.gain = b.ctx.createGain(); this.gain.connect(b.out); }
    if (!this.noise) { const n = b.ctx.sampleRate * 0.5, buf = b.ctx.createBuffer(1, n, b.ctx.sampleRate), d = buf.getChannelData(0); for (let k = 0; k < n; k++) d[k] = Math.random() * 2 - 1; this.noise = buf; }
    this.gain.gain.setTargetAtTime(0.5, b.ctx.currentTime, 0.1);
    this.nextT = b.ctx.currentTime + 0.1; this.step = 0; this.djT = b.ctx.currentTime + 25 + Math.random() * 20;
    this.now.set(`${STATIONS[i].name} · ${STATIONS[i].tag}`);
    this.timer = setInterval(() => this.pump(), 25);
  }

  private pump(): void {
    const b = this.audio.bus(), st = STATIONS[this.station()]; if (!b || !st || !this.gain) return;
    const spb = 60 / st.bpm / 4;   // seconds per 16th
    while (this.nextT < b.ctx.currentTime + 0.2) { this.play(b.ctx, st, this.step, this.nextT); this.nextT += spb; this.step++; }
    if (b.ctx.currentTime > this.djT) { this.djT = b.ctx.currentTime + 45 + Math.random() * 40; this.say(st); }
  }

  private freq(st: Station, deg: number, oct = 0): number { const n = st.scale.length, o = Math.floor(deg / n), d = ((deg % n) + n) % n; return 440 * Math.pow(2, (st.root + st.scale[d] + 12 * (o + oct) - 69) / 12); }
  private tone(ctx: AudioContext, type: OscillatorType, f: number, t: number, dur: number, vol: number, lp = 4000): void {
    const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = type; o.frequency.setValueAtTime(f, t); fl.type = 'lowpass'; fl.frequency.value = lp;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(fl).connect(g).connect(this.gain!); o.start(t); o.stop(t + dur + 0.05);
  }
  private hat(ctx: AudioContext, t: number, vol: number, len = 0.04): void {
    const s = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter(); s.buffer = this.noise; hp.type = 'highpass'; hp.frequency.value = 7000;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(hp).connect(g).connect(this.gain!); s.start(t); s.stop(t + len + 0.02);
  }
  private kick(ctx: AudioContext, t: number, vol: number): void {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g).connect(this.gain!); o.start(t); o.stop(t + 0.3);
  }

  private play(ctx: AudioContext, st: Station, i: number, t: number): void {
    const bar = Math.floor(i / 16), s = i % 16, chord = st.prog[bar % st.prog.length];
    if (st.kind === 'house') {
      if (s % 4 === 0) this.kick(ctx, t, 0.9);
      if (s % 2 === 1) this.hat(ctx, t, 0.16); if (s === 4 || s === 12) this.hat(ctx, t, 0.22, 0.12);          // clap-ish
      if ([0, 3, 6, 10, 13].includes(s)) this.tone(ctx, 'sine', this.freq(st, chord[0] - 7, 0) * (s === 6 ? 1.5 : 1), t, 0.28, 0.55, 600);   // log-drum bass
      if (s % 8 === 2 || s === 14) for (const d of chord) this.tone(ctx, 'triangle', this.freq(st, d, 1), t, 0.35, 0.09, 2400);
      if (bar % 4 >= 2 && s % 4 === 3) this.tone(ctx, 'sine', this.freq(st, chord[(s >> 2) % 3] + 7, 1), t, 0.2, 0.1, 3000);
    } else if (st.kind === 'gospel') {
      if (s === 0) for (const d of chord) { this.tone(ctx, 'sawtooth', this.freq(st, d, 0), t, 60 / st.bpm * 4, 0.07, 1100); this.tone(ctx, 'sine', this.freq(st, d, 1), t, 60 / st.bpm * 4, 0.1, 1800); }
      if (s % 4 === 0) this.hat(ctx, t, 0.05, 0.08);
      if (s === 0 || s === 8) this.tone(ctx, 'sine', this.freq(st, chord[0] - 7, 0), t, 0.9, 0.35, 500);
      if (s === 6 || s === 10) this.tone(ctx, 'triangle', this.freq(st, chord[(s >> 1) % 3] + 7, 1), t, 0.5, 0.12, 2200);   // melody: call and answer
    } else {
      if (s % 8 === 0) this.kick(ctx, t, 1); if (s === 4 || s === 12) this.hat(ctx, t, 0.35, 0.14); if (s % 2 === 0) this.hat(ctx, t, 0.1);
      if ([0, 2, 3, 6, 8, 10, 11, 14].includes(s)) { const f = this.freq(st, chord[0], 0) / 2; this.tone(ctx, 'sawtooth', f, t, 0.18, 0.2, 900); this.tone(ctx, 'sawtooth', f * 1.5, t, 0.18, 0.14, 900); this.tone(ctx, 'square', f * 2, t, 0.16, 0.05, 1800); }
    }
  }

  private say(st: Station): void {
    try {
      if (typeof speechSynthesis === 'undefined') return;
      const u = new SpeechSynthesisUtterance(DJ[Math.floor(Math.random() * DJ.length)].replace('{n}', st.name)); u.rate = 1.05; u.pitch = 0.9; u.volume = 0.6; speechSynthesis.speak(u);
    } catch { /* no voices */ }
  }
}

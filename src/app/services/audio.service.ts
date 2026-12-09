import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class AudioService {
  readonly isMuted = signal<boolean>(false);
  readonly masterVolume = signal<number>(0.8);
  readonly engineVolume = signal<number>(0.9);
  readonly tireVolume = signal<number>(0.8);
  readonly sfxVolume = signal<number>(0.85);

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private isUnlocked = false;

  // Engine audio nodes
  private engineGain: GainNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscMid: OscillatorNode | null = null;
  private oscHigh: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  // Tire skid audio nodes
  private tireGain: GainNode | null = null;
  private tireNoiseNode: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  // Surface rumble audio nodes
  private surfaceGain: GainNode | null = null;
  private surfaceNoiseNode: AudioBufferSourceNode | null = null;

  // Wind audio nodes
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  /** The shared context + master bus (null until unlocked) for the radio and ambience. */
  public bus(): { ctx: AudioContext; out: GainNode } | null { return this.ctx && this.masterGain && this.isUnlocked ? { ctx: this.ctx, out: this.masterGain } : null; }
  public unlockAudio(): void {
    if (this.isUnlocked) return;
    try {
      const windowWithWebkit = window as Window & { webkitAudioContext?: typeof AudioContext };
      const AudioCtxClass = window.AudioContext || windowWithWebkit.webkitAudioContext;
      if (!AudioCtxClass) return;
      this.ctx = new AudioCtxClass();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.masterVolume(), this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.setupEngineSynth();
      this.setupTireNoise();
      this.setupSurfaceNoise();
      this.setupWindNoise();

      this.isUnlocked = true;
    } catch {
      // AudioContext unavailable
    }
  }

  private setupEngineSynth(): void {
    if (!this.ctx || !this.masterGain) return;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.01, this.ctx.currentTime);

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(800, this.ctx.currentTime);
    this.engineFilter.Q.setValueAtTime(3.0, this.ctx.currentTime);

    // Sub oscillator (V8/I4 low rumble drone)
    this.oscSub = this.ctx.createOscillator();
    this.oscSub.type = 'triangle';
    this.oscSub.frequency.setValueAtTime(55, this.ctx.currentTime);

    // Mid oscillator (mechanical engine block growl)
    this.oscMid = this.ctx.createOscillator();
    this.oscMid.type = 'sawtooth';
    this.oscMid.frequency.setValueAtTime(110, this.ctx.currentTime);

    // High oscillator (cam / intake rasp)
    this.oscHigh = this.ctx.createOscillator();
    this.oscHigh.type = 'sawtooth';
    this.oscHigh.frequency.setValueAtTime(220, this.ctx.currentTime);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.5;
    const midGain = this.ctx.createGain();
    midGain.gain.value = 0.35;
    const highGain = this.ctx.createGain();
    highGain.gain.value = 0.2;

    this.oscSub.connect(subGain).connect(this.engineFilter);
    this.oscMid.connect(midGain).connect(this.engineFilter);
    this.oscHigh.connect(highGain).connect(this.engineFilter);

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.oscSub.start();
    this.oscMid.start();
    this.oscHigh.start();
  }

  private setupTireNoise(): void {
    if (!this.ctx || !this.masterGain) return;

    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.setValueAtTime(1200, this.ctx.currentTime);
    this.tireFilter.Q.setValueAtTime(4.0, this.ctx.currentTime);

    // Procedural white noise buffer
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.tireNoiseNode = this.ctx.createBufferSource();
    this.tireNoiseNode.buffer = buffer;
    this.tireNoiseNode.loop = true;

    this.tireNoiseNode.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);

    this.tireNoiseNode.start();
  }

  private setupSurfaceNoise(): void {
    if (!this.ctx || !this.masterGain) return;

    this.surfaceGain = this.ctx.createGain();
    this.surfaceGain.gain.setValueAtTime(0, this.ctx.currentTime);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, this.ctx.currentTime);

    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.surfaceNoiseNode = this.ctx.createBufferSource();
    this.surfaceNoiseNode.buffer = buffer;
    this.surfaceNoiseNode.loop = true;

    this.surfaceNoiseNode.connect(filter);
    filter.connect(this.surfaceGain);
    this.surfaceGain.connect(this.masterGain);

    this.surfaceNoiseNode.start();
  }

  private setupWindNoise(): void {
    if (!this.ctx || !this.masterGain) return;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.setValueAtTime(300, this.ctx.currentTime);

    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const windSource = this.ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;

    windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    windSource.start();
  }

  /**
   * Updates real-time synthesized engine audio tied to physics RPM, throttle, and speed.
   */
  public updateEngineAudio(rpm: number, throttle: number, speedKmh: number, maxRpm: number): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted()) return;

    const t = this.ctx.currentTime;
    const normRpm = Math.max(0.1, Math.min(1.0, rpm / maxRpm));

    // Base engine fundamental frequency
    const baseFreq = 30 + normRpm * 130; // 30Hz idle to 160Hz redline fundamental
    if (this.oscSub) this.oscSub.frequency.setTargetAtTime(baseFreq, t, 0.05);
    if (this.oscMid) this.oscMid.frequency.setTargetAtTime(baseFreq * 2.0, t, 0.05);
    if (this.oscHigh) this.oscHigh.frequency.setTargetAtTime(baseFreq * 3.5, t, 0.05);

    // Resonant intake filter opens with throttle and RPM
    if (this.engineFilter) {
      const cutoff = 400 + throttle * 2800 + normRpm * 3200;
      this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.04);
    }

    // Engine volume scales with throttle load
    if (this.engineGain) {
      const vol = (0.2 + throttle * 0.6 + normRpm * 0.2) * this.engineVolume();
      this.engineGain.gain.setTargetAtTime(vol, t, 0.04);
    }

    // Wind noise rises exponentially with speed
    if (this.windGain && this.windFilter) {
      const windVol = Math.pow(Math.min(1, speedKmh / 220), 2.2) * 0.45;
      this.windGain.gain.setTargetAtTime(windVol, t, 0.1);
      this.windFilter.frequency.setTargetAtTime(200 + speedKmh * 8, t, 0.1);
    }
  }

  /**
   * Updates tire slip squeal noise.
   */
  public updateTireAudio(maxSlipAngleDeg: number, isSkidding: boolean, speedKmh: number): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.tireGain) return;

    const t = this.ctx.currentTime;
    if (speedKmh > 10 && (isSkidding || maxSlipAngleDeg > 12)) {
      const intensity = Math.min(1.0, (maxSlipAngleDeg - 10) / 25);
      const vol = intensity * 0.6 * this.tireVolume();
      this.tireGain.gain.setTargetAtTime(vol, t, 0.04);

      if (this.tireFilter) {
        this.tireFilter.frequency.setTargetAtTime(900 + intensity * 800, t, 0.04);
      }
    } else {
      this.tireGain.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  /**
   * Updates surface chatter (gravel, dirt, grass).
   */
  public updateSurfaceAudio(surfaceClass: number, speedKmh: number): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.surfaceGain) return;

    const t = this.ctx.currentTime;
    // Classes 1, 4, 7, 10 are dirt/gravel/sand
    const isRough = [1, 4, 6, 7, 10, 12].includes(surfaceClass);
    if (isRough && speedKmh > 15) {
      const vol = Math.min(0.5, (speedKmh / 150) * 0.4);
      this.surfaceGain.gain.setTargetAtTime(vol, t, 0.05);
    } else {
      this.surfaceGain.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  /** Police siren wail: level 0..1 (0 stops it). Distance falloff is decided by the caller. */
  private siren: { o: OscillatorNode; l: OscillatorNode; g: GainNode } | null = null;
  public setSiren(level: number, pitch = 1): void {
    if (!this.ctx || !this.isUnlocked || !this.masterGain) return;
    if (level > 0.02 && !this.siren && !this.isMuted()) {
      const o = this.ctx.createOscillator(), l = this.ctx.createOscillator(), lg = this.ctx.createGain(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 900; l.type = 'sine'; l.frequency.value = 0.55; lg.gain.value = 320; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.7;
      l.connect(lg); lg.connect(o.frequency); o.connect(f); f.connect(g); g.gain.value = 0; g.connect(this.masterGain); o.start(); l.start(); this.siren = { o, l, g };
    }
    if (this.siren) { const t = this.ctx.currentTime; this.siren.o.detune.setTargetAtTime(1200 * Math.log2(pitch), t, 0.2); this.siren.g.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.1, t, 0.15); if (level <= 0.02 && this.siren.g.gain.value < 0.002) { this.siren.o.stop(); this.siren.l.stop(); this.siren = null; } }
  }

  /** Car horn: two detuned square tones (a "two-tone" horn), held while `on`. */
  private hornNodes: { o: OscillatorNode[]; g: GainNode } | null = null;
  public setHorn(on: boolean): void {
    if (!this.ctx || !this.isUnlocked || !this.masterGain) return;
    if (on && !this.hornNodes && !this.isMuted()) {
      const g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
      const o = [392, 494].map((hz) => { const x = this.ctx!.createOscillator(); x.type = 'square'; x.frequency.value = hz; x.connect(f); x.start(); return x; });
      g.gain.setValueAtTime(0, this.ctx.currentTime); g.gain.linearRampToValueAtTime(0.16, this.ctx.currentTime + 0.03);
      f.connect(g); g.connect(this.masterGain); this.hornNodes = { o, g };
    } else if (!on && this.hornNodes) {
      const { o, g } = this.hornNodes; this.hornNodes = null; const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.06); o.forEach((x) => x.stop(t + 0.08));
    }
  }

  /** Indicator relay: a short click, higher on the "on" edge. */
  public playIndicatorTick(on: boolean): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'square'; o.frequency.value = on ? 1900 : 1500; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.035);
    o.connect(g); g.connect(this.masterGain); o.start(t); o.stop(t + 0.04);
  }

  /**
   * Exhaust backfire pop & bang on deceleration.
   */
  public playBackfirePop(): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140 + Math.random() * 80, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.12);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, t);

      gain.gain.setValueAtTime(0.7 * this.sfxVolume(), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    } catch {
      return;
    }
  }

  /**
   * Gear shift mechanical clunk.
   */
  public playGearShift(): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(60, t + 0.08);

      gain.gain.setValueAtTime(0.4 * this.sfxVolume(), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch {
      return;
    }
  }

  /**
   * Collision impact clatter.
   */
  public playCollision(impulse: number): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.25);

      const vol = Math.min(0.9, impulse * 0.8) * this.sfxVolume();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    } catch {
      return;
    }
  }

  /** Pistol shot: a noise crack through a falling low-pass plus a low thump. */
  /** Train horn: two blended diesel horn tones (about 311 + 370 Hz), a long blast then a short one; quieter and duller with distance. */
  /** Level-crossing bell: one ding (call ~every 0.55 s while the booms are down). */
  public playCrossingBell(dist = 0): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain || dist > 220) return;
    try {
      const t0 = this.ctx.currentTime, v = 0.16 * this.sfxVolume() / (1 + dist / 25), g = this.ctx.createGain(); g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.45); g.connect(this.masterGain);
      for (const f of [1760, 2640, 3520]) { const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + 0.5); }
    } catch { return; }
  }

  public playTrainHorn(dist = 0): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;
    try {
      const t0 = this.ctx.currentTime, vol = 0.22 * this.sfxVolume() / (1 + dist / 80), lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = dist > 150 ? 900 : 2200; lp.connect(this.masterGain);
      for (const [start, len] of [[0, 1.5], [1.9, 0.7]]) for (const f of [311, 370, 622]) {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f * 0.998; const a = t0 + start, v = f === 622 ? vol * 0.25 : vol;
        g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.08); g.gain.setValueAtTime(v, a + len - 0.12); g.gain.linearRampToValueAtTime(0, a + len); o.connect(g).connect(lp); o.start(a); o.stop(a + len + 0.05);
      }
    } catch { return; }
  }

  public playShot(dist = 0): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;
    try {
      const t = this.ctx.currentTime, n = Math.floor(this.ctx.sampleRate * 0.3), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(dist > 40 ? 1500 : 6000, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.25);
      const g = this.ctx.createGain(), vol = 0.8 * this.sfxVolume() / (1 + dist / 30); g.gain.setValueAtTime(vol, t);
      src.connect(lp).connect(g).connect(this.masterGain); src.start(t);
      this.playCollision(0.5 / (1 + dist / 30));
    } catch { return; }
  }

  private chirpT = 0;
  /** Ambience: bird chirps by day (more away from town), a low crowd murmur near people. Call every frame. */
  public ambientTick(dt: number, daylight: boolean, rural: boolean, peopleNear: number): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted()) return;
    this.chirpT -= dt; if (this.chirpT > 0) return;
    this.chirpT = (rural ? 0.8 : 2.5) + Math.random() * (rural ? 2.5 : 6);
    const t = this.ctx.currentTime;
    if (daylight) { const n = 2 + Math.floor(Math.random() * 3), base = 2200 + Math.random() * 1800; for (let i = 0; i < n; i++) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), s = t + i * 0.11; o.type = 'sine'; o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.5), s + 0.07);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.05 * this.sfxVolume(), s + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, s + 0.09); o.connect(g).connect(this.masterGain!); o.start(s); o.stop(s + 0.1); } }
    else { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.value = 3800 + Math.random() * 200;   // night: crickets
      g.gain.setValueAtTime(0, t); for (let k = 0; k < 6; k++) { g.gain.setValueAtTime(0.018 * this.sfxVolume(), t + k * 0.07); g.gain.setValueAtTime(0, t + k * 0.07 + 0.035); } o.connect(g).connect(this.masterGain!); o.start(t); o.stop(t + 0.5); }
    if (peopleNear > 3 && Math.random() < 0.4) { const n = Math.floor(this.ctx.sampleRate * 0.6), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI);
      const src = this.ctx.createBufferSource(), bp = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 450 + Math.random() * 250; bp.Q.value = 1.5; g.gain.value = 0.05 * this.sfxVolume(); src.connect(bp).connect(g).connect(this.masterGain!); src.start(t); }
  }

  /**
   * Speed camera radar flash beep.
   */
  public playSpeedTrapChirp(): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1800, t);
      osc.frequency.setValueAtTime(2400, t + 0.08);

      gain.gain.setValueAtTime(0.35 * this.sfxVolume(), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    } catch {
      return;
    }
  }

  /**
   * Checkpoint chime.
   */
  public playCheckpointChime(): void {
    if (!this.ctx || !this.isUnlocked || this.isMuted() || !this.masterGain) return;

    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t); // A5
      osc.frequency.setValueAtTime(1174.66, t + 0.08); // D6

      gain.gain.setValueAtTime(0.4 * this.sfxVolume(), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    } catch {
      return;
    }
  }
}

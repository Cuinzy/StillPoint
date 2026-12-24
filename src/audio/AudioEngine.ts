/**
 * Procedural audio, Web Audio API only: oscillators, filtered noise, envelopes.
 * No files, no network, no music.
 *
 * Graph: voices → master gain → compressor (soft limiter) → destination.
 * The AudioContext is created on the first user gesture and never recreated.
 * One-shot nodes disconnect themselves when they end, so nothing leaks.
 */

const MASTER_LEVEL = 0.55;
const AMBIENT_OPEN = 1500;
const AMBIENT_FROZEN = 260;
/** Pentatonic steps (semitones) climbed by consecutive near-misses. */
const STREAK_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

type Ctor = typeof AudioContext;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted: boolean;
  private hidden = false;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a user gesture handler. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const AC: Ctor | undefined =
        globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.build(this.ctx);
    }
    if (this.ctx.state === 'suspended' && !this.hidden) void this.ctx.resume().catch(() => undefined);
  }

  private build(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 10;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
    this.master.connect(comp);

    // One second of white noise, reused by every noise voice.
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Ambient: the faint air inside a watch case.
    this.ambientFilter = ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = AMBIENT_OPEN;
    this.ambientFilter.Q.value = 0.4;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.0;
    const bed = ctx.createBufferSource();
    bed.buffer = this.noise;
    bed.loop = true;
    bed.connect(this.ambientFilter);
    this.ambientFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.master);
    bed.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.03);
  }

  /** Tab hidden / shown. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend().catch(() => undefined);
    else void this.ctx.resume().catch(() => undefined);
  }

  /** Ambient bed on (in a run) or off (menus). */
  setAmbient(on: boolean): void {
    if (!this.ctx || !this.ambientGain) return;
    this.ambientGain.gain.setTargetAtTime(on ? 0.012 : 0, this.ctx.currentTime, 0.4);
  }

  // ── Voices ───────────────────────────────────────────────────────────────

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private live(): boolean {
    return this.ctx !== null && this.master !== null && !this.muted && this.ctx.state === 'running';
  }

  private osc(type: OscillatorType, freq: number, start: number): OscillatorNode {
    const ctx = this.ctx as AudioContext;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    return o;
  }

  private env(start: number, peak: number, attack: number, decay: number): GainNode {
    const ctx = this.ctx as AudioContext;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
    return g;
  }

  private play(src: AudioScheduledSourceNode, chain: AudioNode[], start: number, stop: number): void {
    let node: AudioNode = src;
    for (const c of chain) {
      node.connect(c);
      node = c;
    }
    node.connect(this.master as GainNode);
    src.onended = () => {
      src.disconnect();
      for (const c of chain) c.disconnect();
    };
    src.start(start);
    src.stop(stop);
  }

  private noiseSource(): AudioBufferSourceNode {
    const ctx = this.ctx as AudioContext;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    return s;
  }

  private filter(type: BiquadFilterType, freq: number, q: number, start: number): BiquadFilterNode {
    const ctx = this.ctx as AudioContext;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, start);
    f.Q.value = q;
    return f;
  }

  /** Entering STILLPOINT: falling tone, warm low pulse, ambience filtered down. */
  freeze(): void {
    if (!this.live()) return;
    const t = this.now();
    const sweep = this.osc('sine', 440, t);
    sweep.frequency.exponentialRampToValueAtTime(92, t + 0.42);
    this.play(sweep, [this.env(t, 0.16, 0.012, 0.5)], t, t + 0.6);

    const low = this.osc('sine', 68, t);
    low.frequency.exponentialRampToValueAtTime(52, t + 0.5);
    this.play(low, [this.env(t, 0.3, 0.02, 0.6)], t, t + 0.7);

    const air = this.noiseSource();
    const lp = this.filter('lowpass', 2600, 0.7, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.4);
    this.play(air, [lp, this.env(t, 0.07, 0.01, 0.42)], t, t + 0.5);

    if (this.ambientFilter) this.ambientFilter.frequency.setTargetAtTime(AMBIENT_FROZEN, t, 0.08);
  }

  /** Leaving STILLPOINT: a clean escapement click, then the room opens up again. */
  release(): void {
    if (!this.ctx) return;
    const t = this.now();
    if (this.ambientFilter) this.ambientFilter.frequency.setTargetAtTime(AMBIENT_OPEN, t, 0.1);
    if (!this.live()) return;
    const a = this.noiseSource();
    this.play(a, [this.filter('bandpass', 3300, 7, t), this.env(t, 0.42, 0.001, 0.03)], t, t + 0.06);
    const b = this.noiseSource();
    const t2 = t + 0.034;
    this.play(b, [this.filter('bandpass', 2150, 6, t2), this.env(t2, 0.26, 0.001, 0.035)], t2, t2 + 0.07);
    const ping = this.osc('sine', 2480, t);
    this.play(ping, [this.env(t, 0.03, 0.002, 0.05)], t, t + 0.08);
  }

  /** Kalimba-like tine. Pitch climbs with the precision streak. */
  nearMiss(streak: number): void {
    if (!this.live()) return;
    const t = this.now();
    const step = STREAK_SCALE[Math.min(Math.max(streak - 1, 0), STREAK_SCALE.length - 1)];
    const f = 587.33 * Math.pow(2, step / 12);
    const body = this.osc('sine', f, t);
    this.play(body, [this.env(t, 0.2, 0.004, 0.85)], t, t + 0.95);
    const tine = this.osc('sine', f * 5.95, t);
    this.play(tine, [this.env(t, 0.05, 0.002, 0.11)], t, t + 0.15);
    const wood = this.osc('triangle', f * 2.01, t);
    this.play(wood, [this.env(t, 0.035, 0.003, 0.25)], t, t + 0.3);
    const click = this.noiseSource();
    this.play(click, [this.filter('highpass', 4200, 0.7, t), this.env(t, 0.05, 0.001, 0.012)], t, t + 0.03);
  }

  /** Dry knock of wood on ceramic. */
  collision(): void {
    if (!this.live()) return;
    const t = this.now();
    const knock = this.noiseSource();
    this.play(knock, [this.filter('bandpass', 880, 3.2, t), this.env(t, 0.55, 0.002, 0.13)], t, t + 0.18);
    const body = this.osc('triangle', 210, t);
    body.frequency.exponentialRampToValueAtTime(128, t + 0.09);
    this.play(body, [this.env(t, 0.32, 0.002, 0.18)], t, t + 0.24);
    const shard = this.osc('sine', 1240, t + 0.012);
    this.play(shard, [this.env(t + 0.012, 0.05, 0.001, 0.07)], t + 0.012, t + 0.1);
  }

  /** Heartbeat of the frozen world. */
  pulse(energy: number): void {
    if (!this.live()) return;
    const t = this.now();
    const o = this.osc('sine', 62 + (1 - energy) * 14, t);
    this.play(o, [this.filter('lowpass', 240, 0.8, t), this.env(t, 0.22, 0.006, 0.17)], t, t + 0.22);
  }

  /** Faint escapement tick of the running world. */
  tick(accent: boolean): void {
    if (!this.live()) return;
    const t = this.now();
    const n = this.noiseSource();
    this.play(n, [this.filter('bandpass', accent ? 2700 : 2050, 9, t), this.env(t, accent ? 0.05 : 0.035, 0.001, 0.022)], t, t + 0.04);
  }

  /** Two soft tines a fifth apart. */
  record(): void {
    if (!this.live()) return;
    const t = this.now();
    for (const [delay, f] of [[0, 783.99], [0.11, 1174.66]] as const) {
      const o = this.osc('sine', f, t + delay);
      this.play(o, [this.env(t + delay, 0.12, 0.004, 0.9)], t + delay, t + delay + 1);
    }
  }

  /** Small mechanical tick for menu buttons. */
  ui(): void {
    if (!this.live()) return;
    const t = this.now();
    const n = this.noiseSource();
    this.play(n, [this.filter('bandpass', 3000, 5, t), this.env(t, 0.09, 0.001, 0.02)], t, t + 0.04);
  }
}

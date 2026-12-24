import type { Palette } from './Palette';

/** Which clock drives a particle. World particles stop dead in STILLPOINT. */
export const ParticleClock = { Real: 0, World: 1, Player: 2 } as const;
export type ParticleClock = (typeof ParticleClock)[keyof typeof ParticleClock];

export const ParticleColor = { Brass: 0, BrassLight: 1, Ink: 2, Accent: 3, Detail: 4 } as const;
export type ParticleColor = (typeof ParticleColor)[keyof typeof ParticleColor];

/**
 * Fixed-size particle pool stored in typed arrays: no allocation after start-up,
 * a hard cap on active particles, oldest slot recycled when full.
 */
export class ParticleSystem {
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size: Float32Array;
  private readonly drag: Float32Array;
  private readonly color: Uint8Array;
  private readonly clock: Uint8Array;
  private cursor = 0;
  readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.color = new Uint8Array(capacity);
    this.clock = new Uint8Array(capacity);
  }

  clear(): void {
    this.life.fill(0);
  }

  spawn(
    x: number, y: number, vx: number, vy: number,
    life: number, size: number, color: ParticleColor, clock: ParticleClock, drag = 2,
  ): void {
    let slot = -1;
    for (let n = 0; n < this.capacity; n++) {
      const i = (this.cursor + n) % this.capacity;
      if (this.life[i] <= 0) { slot = i; break; }
    }
    if (slot < 0) slot = this.cursor;
    this.cursor = (slot + 1) % this.capacity;
    this.x[slot] = x;
    this.y[slot] = y;
    this.vx[slot] = vx;
    this.vy[slot] = vy;
    this.life[slot] = life;
    this.maxLife[slot] = life;
    this.size[slot] = size;
    this.color[slot] = color;
    this.clock[slot] = clock;
    this.drag[slot] = drag;
  }

  update(dt: number, worldScale: number, playerScale: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      const c = this.clock[i];
      const s = c === ParticleClock.Real ? 1 : c === ParticleClock.World ? worldScale : playerScale;
      if (s === 0) continue;
      const step = dt * s;
      this.life[i] -= step;
      const damp = Math.exp(-this.drag[i] * step);
      this.vx[i] *= damp;
      this.vy[i] *= damp;
      this.x[i] += this.vx[i] * step;
      this.y[i] += this.vy[i] * step;
    }
  }

  draw(ctx: CanvasRenderingContext2D, pal: Palette): void {
    for (let colorIndex = 0; colorIndex < 5; colorIndex++) {
      let style: string;
      switch (colorIndex) {
        case ParticleColor.Brass: style = pal.brass; break;
        case ParticleColor.BrassLight: style = pal.brassLight; break;
        case ParticleColor.Ink: style = pal.ink; break;
        case ParticleColor.Accent: style = pal.accent; break;
        default: style = pal.detail; break;
      }
      ctx.fillStyle = style;
      for (let i = 0; i < this.capacity; i++) {
        if (this.life[i] <= 0 || this.color[i] !== colorIndex) continue;
        const t = this.life[i] / this.maxLife[i];
        ctx.globalAlpha = t < 0.3 ? t / 0.3 : 1;
        const s = this.size[i] * (0.4 + 0.6 * t);
        ctx.fillRect(this.x[i] - s / 2, this.y[i] - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }
}

import { CENTER_X } from '../game/GameConfig';
import { TAU, fract, lerp, pulse, sdPolygon } from '../utils/MathUtils';
import { Obstacle, f2 } from './Obstacle';

export interface IrisParams {
  /** Outer radius of the blades. */
  radius: number;
  blades: number;
  /** Inner radius (aperture) when fully open / fully closed. */
  innerOpen: number;
  innerClosed: number;
  /** Angular half-width of each blade when open / closed (radians). */
  widthOpen: number;
  widthClosed: number;
  /** Breathing period (world seconds). */
  period: number;
  /** Half-width of the closing blink, as a fraction of the period. */
  blink: number;
  /** Blade steps the whole iris turns per period (integer, signed). */
  turns: number;
  phase: number;
  rotPhase: number;
}

/** Blades twist slightly as they close, like a camera diaphragm. */
const MAX_SKEW = 0.3;

/**
 * D. Mechanical diaphragm. Convex quadrilateral blades rest retracted against
 * the rim, then expand in sync, twisting as they close, and retract again: a
 * shutter blink. The sphere's axis runs through two opposite gaps, which the
 * blades seal for an instant. The aperture never shrinks below a sphere, so
 * the centre is always a still point.
 */
export class Iris extends Obstacle {
  readonly kind = 'iris';
  readonly p: IrisParams;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  aperture = 0;
  openness = 0;
  rotation = 0;

  constructor(params: IrisParams) {
    super();
    this.p = { ...params };
    this.xs = new Float64Array(params.blades * 4);
    this.ys = new Float64Array(params.blades * 4);
    this.period = params.period;
    this.extentTop = params.radius + 3;
    this.extentBottom = params.radius + 3;
  }

  setTime(t: number): void {
    const p = this.p;
    const ph = fract(t / p.period + p.phase);
    const o = 1 - pulse(ph, p.blink);
    this.openness = o;
    const a = lerp(p.innerClosed, p.innerOpen, o);
    this.aperture = a;
    const hw = lerp(p.widthClosed, p.widthOpen, o);
    const skew = (1 - o) * MAX_SKEW;
    this.rotation = p.rotPhase + p.turns * (TAU / p.blades) * (t / p.period);
    const R = p.radius;
    const cy = this.y;
    for (let i = 0; i < p.blades; i++) {
      const c = this.rotation + (i * TAU) / p.blades;
      const k = i * 4;
      const a0 = c - hw + skew;
      const a1 = c + hw + skew;
      const a2 = c + hw;
      const a3 = c - hw;
      this.xs[k] = CENTER_X + a * Math.cos(a0);
      this.ys[k] = cy + a * Math.sin(a0);
      this.xs[k + 1] = CENTER_X + a * Math.cos(a1);
      this.ys[k + 1] = cy + a * Math.sin(a1);
      this.xs[k + 2] = CENTER_X + R * Math.cos(a2);
      this.ys[k + 2] = cy + R * Math.sin(a2);
      this.xs[k + 3] = CENTER_X + R * Math.cos(a3);
      this.ys[k + 3] = cy + R * Math.sin(a3);
    }
  }

  distance(px: number, py: number): number {
    // Cheap reject: outside the blade disc by more than any query needs.
    const dx = px - CENTER_X;
    const dy = py - this.y;
    const rho = Math.sqrt(dx * dx + dy * dy);
    if (rho > this.p.radius + 60) return rho - this.p.radius;
    if (rho < this.aperture - 60) return this.aperture - rho;
    let d = Infinity;
    for (let i = 0; i < this.p.blades; i++) {
      const di = sdPolygon(px, py, this.xs, this.ys, i * 4, 4);
      if (di < d) d = di;
    }
    return d;
  }

  signature(): string {
    const p = this.p;
    return `iris(${f2(this.y)},${f2(p.radius)},${p.blades},${f2(p.innerOpen)},${f2(p.innerClosed)},${f2(p.widthOpen)},${f2(p.period)},${f2(p.blink)},${p.turns},${f2(p.phase)},${f2(p.rotPhase)})`;
  }
}

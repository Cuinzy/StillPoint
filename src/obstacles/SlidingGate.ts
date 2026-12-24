import { CENTER_X, WORLD_WIDTH } from '../game/GameConfig';
import { TAU, fract, sdBox } from '../utils/MathUtils';
import { Obstacle, f2 } from './Obstacle';

export interface GateParams {
  /** Centre of the aperture (world x). */
  cx: number;
  /** Half aperture when fully open. */
  hMax: number;
  /** Half aperture when fully closed (0 = the leaves touch). */
  hMin: number;
  period: number;
  /** Phase offset as a fraction of the period. */
  phase: number;
  /** Exponent < 1 keeps the gate open longer, > 1 keeps it shut longer. */
  openBias: number;
  thickness: number;
  /** Lateral drift of the aperture centre (0 = none). Drift runs at half speed. */
  drift: number;
}

/** A. Sliding gate: two slate leaves gliding on rails, opening and closing a central aperture. */
export class SlidingGate extends Obstacle {
  readonly kind = 'gate';
  static readonly OUTER = 60;
  readonly p: GateParams;
  gapCenter = CENTER_X;
  half = 0;
  openness = 0;

  constructor(params: GateParams) {
    super();
    this.p = { ...params };
    this.period = params.drift ? params.period * 2 : params.period;
    this.extentTop = params.thickness / 2 + 2;
    this.extentBottom = params.thickness / 2 + 2;
  }

  setTime(t: number): void {
    const p = this.p;
    const ph = fract(t / p.period + p.phase);
    const s = Math.pow(0.5 - 0.5 * Math.cos(TAU * ph), p.openBias);
    this.openness = s;
    this.half = p.hMin + (p.hMax - p.hMin) * s;
    this.gapCenter = p.cx + (p.drift ? p.drift * Math.sin(TAU * (t / (p.period * 2) + p.phase)) : 0);
  }

  get leftEdge(): number {
    return this.gapCenter - this.half;
  }

  get rightEdge(): number {
    return this.gapCenter + this.half;
  }

  distance(px: number, py: number): number {
    const th = this.p.thickness / 2;
    const l0 = -SlidingGate.OUTER;
    const l1 = this.leftEdge;
    const r0 = this.rightEdge;
    const r1 = WORLD_WIDTH + SlidingGate.OUTER;
    const dl = sdBox(px, py, (l0 + l1) / 2, this.y, (l1 - l0) / 2, th);
    const dr = sdBox(px, py, (r0 + r1) / 2, this.y, (r1 - r0) / 2, th);
    return dl < dr ? dl : dr;
  }

  signature(): string {
    const p = this.p;
    return `gate(${f2(this.y)},${f2(p.cx)},${f2(p.hMax)},${f2(p.hMin)},${f2(p.period)},${f2(p.phase)},${f2(p.openBias)},${f2(p.drift)})`;
  }
}

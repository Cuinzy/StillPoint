import { fract, lerp, pulse, sdCapsule } from '../utils/MathUtils';
import { Obstacle, f2 } from './Obstacle';

export interface ScissorParams {
  /** Wall the linkage is mounted on: -1 left, +1 right. */
  side: -1 | 1;
  /** World x of the wall pins. */
  wallX: number;
  cells: number;
  /** Length of each bar (pin to pin, diagonal of a cell). */
  barLength: number;
  /** Bar angle from horizontal when retracted / extended (radians). */
  angleRetracted: number;
  angleExtended: number;
  period: number;
  phase: number;
  /** Half-width of the strike as a fraction of the period (smaller = snappier). */
  strike: number;
  barWidth: number;
}

/**
 * E. Articulated bars (lazy tongs). Pairs of bars rotate around their pins and
 * punch a jaw across the sphere's axis, then fold back against the wall. A
 * brief wind-up announces each strike. The jaw travels horizontally and the
 * linkage flattens as it extends, so the solid band on the axis stays thin.
 */
export class ScissorArm extends Obstacle {
  readonly kind = 'scissor';
  readonly p: ScissorParams;
  readonly pinsX: Float64Array;
  angle = 0;
  extension = 0;
  halfH = 0;
  tipX = 0;

  constructor(params: ScissorParams) {
    super();
    this.p = { ...params };
    this.pinsX = new Float64Array(params.cells + 1);
    this.period = params.period;
    const ext = (params.barLength * Math.sin(params.angleRetracted)) / 2 + params.barWidth + 2;
    this.extentTop = ext;
    this.extentBottom = ext;
  }

  /** Direction in which the linkage extends (+1 to the right). */
  get dir(): number {
    return -this.p.side;
  }

  setTime(t: number): void {
    const p = this.p;
    const ph = fract(t / p.period + p.phase);
    // Short anticipation (the linkage gathers itself), then a quick strike.
    const windup = pulse(fract(ph + p.strike + 0.06), 0.06) * 0.08;
    const e = pulse(ph, p.strike) - windup;
    this.extension = e;
    this.angle = lerp(p.angleRetracted, p.angleExtended, e);
    const cw = p.barLength * Math.cos(this.angle);
    this.halfH = (p.barLength * Math.sin(this.angle)) / 2;
    const dir = this.dir;
    for (let k = 0; k <= p.cells; k++) this.pinsX[k] = p.wallX + dir * k * cw;
    this.tipX = this.pinsX[p.cells];
  }

  distance(px: number, py: number): number {
    const r = this.p.barWidth / 2;
    const top = this.y - this.halfH;
    const bot = this.y + this.halfH;
    // Beyond the jaw: only the jaw can be nearest.
    const beyond = (px - this.tipX) * this.dir;
    if (beyond > 0) return sdCapsule(px, py, this.tipX, top, this.tipX, bot, r + 1);
    let d = sdCapsule(px, py, this.tipX, top, this.tipX, bot, r + 1);
    for (let k = 0; k < this.p.cells; k++) {
      const x0 = this.pinsX[k];
      const x1 = this.pinsX[k + 1];
      const d1 = sdCapsule(px, py, x0, top, x1, bot, r);
      const d2 = sdCapsule(px, py, x0, bot, x1, top, r);
      if (d1 < d) d = d1;
      if (d2 < d) d = d2;
    }
    return d;
  }

  signature(): string {
    const p = this.p;
    return `scissor(${f2(this.y)},${p.side},${p.cells},${f2(p.barLength)},${f2(p.angleRetracted)},${f2(p.angleExtended)},${f2(p.period)},${f2(p.phase)},${f2(p.strike)})`;
  }
}

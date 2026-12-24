import { CENTER_X } from '../game/GameConfig';
import { TAU, sdAnnularSector } from '../utils/MathUtils';
import { Obstacle, f2 } from './Obstacle';

export interface RingParams {
  radius: number;
  thickness: number;
  /** Number of solid arcs (and therefore of openings). */
  arcs: number;
  /** Angular length of each solid arc (radians). */
  arcSpan: number;
  /** Angular velocity (rad / world second, signed). Never 0. */
  omega: number;
  /** Initial rotation (radians). */
  phase: number;
}

/**
 * C. Rotating ring, centred on the sphere's axis. The axis crosses the ring
 * twice (bottom and top); the sphere needs an opening at each crossing, and the
 * hollow centre is a safe place to freeze and re-time the exit.
 */
export class RotatingRing extends Obstacle {
  readonly kind = 'ring';
  readonly p: RingParams;
  base = 0;

  constructor(params: RingParams) {
    super();
    this.p = { ...params };
    this.period = TAU / (Math.abs(params.omega) * params.arcs);
    const ext = params.radius + params.thickness / 2 + 3;
    this.extentTop = ext;
    this.extentBottom = ext;
  }

  get innerRadius(): number {
    return this.p.radius - this.p.thickness / 2;
  }

  get outerRadius(): number {
    return this.p.radius + this.p.thickness / 2;
  }

  arcStart(i: number): number {
    return this.base + (i * TAU) / this.p.arcs;
  }

  setTime(t: number): void {
    this.base = this.p.phase + this.p.omega * t;
  }

  distance(px: number, py: number): number {
    const rIn = this.innerRadius;
    const rOut = this.outerRadius;
    let d = Infinity;
    for (let i = 0; i < this.p.arcs; i++) {
      const di = sdAnnularSector(px, py, CENTER_X, this.y, rIn, rOut, this.arcStart(i), this.p.arcSpan);
      if (di < d) d = di;
    }
    return d;
  }

  signature(): string {
    const p = this.p;
    return `ring(${f2(this.y)},${f2(p.radius)},${p.arcs},${f2(p.arcSpan)},${f2(p.omega)},${f2(p.phase)})`;
  }
}

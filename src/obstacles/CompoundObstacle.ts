import { Obstacle } from './Obstacle';

/**
 * F. Compound mechanism: several mechanisms sharing one encounter (one reward,
 * one validation). Children are built with commensurate periods, so the
 * compound period is simply the longest one.
 */
export class CompoundObstacle extends Obstacle {
  readonly kind = 'compound';

  constructor(
    readonly label: string,
    readonly children: Obstacle[],
  ) {
    super();
    this.y = 0;
    let top = Infinity;
    let bottom = -Infinity;
    let period = 0;
    for (const c of children) {
      top = Math.min(top, c.y - c.extentTop);
      bottom = Math.max(bottom, c.y + c.extentBottom);
      period = Math.max(period, c.period);
    }
    this.extentTop = this.y - top;
    this.extentBottom = bottom - this.y;
    this.period = period;
  }

  setTime(t: number): void {
    for (const c of this.children) c.setTime(t);
  }

  distance(px: number, py: number): number {
    let d = Infinity;
    for (const c of this.children) {
      const dc = c.distance(px, py);
      if (dc < d) d = dc;
    }
    return d;
  }

  override translate(dy: number): void {
    super.translate(dy);
    for (const c of this.children) c.translate(dy);
  }

  signature(): string {
    return `${this.label}[${this.children.map((c) => c.signature()).join('|')}]`;
  }
}

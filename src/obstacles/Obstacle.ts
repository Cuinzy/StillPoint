export type ObstacleKind = 'gate' | 'pendulum' | 'ring' | 'iris' | 'scissor' | 'compound';

/**
 * Base mechanism.
 *
 * A mechanism's geometry is a pure function of the world clock: `setTime(t)`
 * computes the pose, `distance(x, y)` returns the signed distance to its solid
 * parts. Because every mechanism reads the same clock, freezing the clock
 * freezes all of them at once, and the generator can replay any instant to
 * validate that a passage exists.
 *
 * World coordinates: y grows downwards; the sphere travels towards negative y.
 */
export abstract class Obstacle {
  abstract readonly kind: ObstacleKind;

  /** Reference y in world space. */
  y = 0;
  /** Vertical scan window around `y` used to derive the bands (positive distances). */
  extentTop = 0;
  extentBottom = 0;
  /** World-time period after which the mechanism repeats exactly. */
  period = 1;

  /** Range of sphere-centre y where a collision is possible (hitTop < hitBottom). */
  hitTop = 0;
  hitBottom = 0;
  /** Range of sphere-centre y where a near-miss can be measured. */
  nearTop = 0;
  nearBottom = 0;

  /** Position in the generated sequence. */
  index = -1;
  /** The first mechanism of a run, tuned to teach the freeze. */
  teaching = false;

  // Encounter tracking (near-miss system).
  resolved = false;
  entered = false;
  minGap = Infinity;
  minGapFrozen = false;
  usedFreeze = false;

  abstract setTime(t: number): void;
  abstract distance(px: number, py: number): number;
  /** Stable textual description of the parameters, used by determinism tests. */
  abstract signature(): string;

  translate(dy: number): void {
    this.y += dy;
    this.hitTop += dy;
    this.hitBottom += dy;
    this.nearTop += dy;
    this.nearBottom += dy;
  }
}

export function f2(n: number): string {
  return n.toFixed(2);
}

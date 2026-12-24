import { TAU, sdCircle } from '../utils/MathUtils';
import { Obstacle, f2 } from './Obstacle';

/** Visual gravity used to tie a pendulum's length to its period (T = 2π·√(L/g)). */
export const PENDULUM_G = 2500;

export function pendulumPeriod(length: number): number {
  return TAU * Math.sqrt(length / PENDULUM_G);
}

export function pendulumLengthFor(period: number): number {
  const k = period / TAU;
  return PENDULUM_G * k * k;
}

export interface PendulumParams {
  pivotX: number;
  length: number;
  /** Peak angle (radians) from vertical. */
  amplitude: number;
  period: number;
  phase: number;
  bobRadius: number;
}

/**
 * B. Pendulum. The rod hangs from a structural pivot drawn in the background
 * layer (hairlines never collide); the heavy slate bob is the only solid part.
 * The bob crosses the sphere's axis horizontally at the bottom of its arc,
 * where it moves fastest: readable, quick, and fair.
 *
 * `y` is the bob centre at rest (lowest point of the arc).
 */
export class Pendulum extends Obstacle {
  readonly kind = 'pendulum';
  readonly p: PendulumParams;
  angle = 0;
  bobX = 0;
  bobY = 0;

  constructor(params: PendulumParams) {
    super();
    this.p = { ...params };
    this.period = params.period;
    this.extentTop = params.length * (1 - Math.cos(params.amplitude)) + params.bobRadius + 4;
    this.extentBottom = params.bobRadius + 4;
  }

  get pivotY(): number {
    return this.y - this.p.length;
  }

  setTime(t: number): void {
    const p = this.p;
    this.angle = p.amplitude * Math.sin(TAU * (t / p.period + p.phase));
    this.bobX = p.pivotX + p.length * Math.sin(this.angle);
    this.bobY = this.pivotY + p.length * Math.cos(this.angle);
  }

  distance(px: number, py: number): number {
    return sdCircle(px, py, this.bobX, this.bobY, this.p.bobRadius);
  }

  signature(): string {
    const p = this.p;
    return `pendulum(${f2(this.y)},${f2(p.pivotX)},${f2(p.length)},${f2(p.amplitude)},${f2(p.period)},${f2(p.phase)},${f2(p.bobRadius)})`;
  }
}

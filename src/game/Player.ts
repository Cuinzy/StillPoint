import { CENTER_X, CONFIG } from './GameConfig';
import { clamp01 } from '../utils/MathUtils';

/** Normal (unfrozen) speed of the sphere after travelling `distance` world units. */
export function speedAtDistance(distance: number): number {
  const p = CONFIG.player;
  const k = clamp01(distance / p.speedRampDistance);
  const eased = k * (2 - k);
  return p.baseSpeed + (p.maxSpeed - p.baseSpeed) * eased;
}

/** Seconds needed to travel `distance` from the start without freezing. */
export function timeToTravel(distance: number): number {
  let t = 0;
  const step = 8;
  for (let d = 0; d < distance; d += step) {
    const s = Math.min(step, distance - d);
    t += s / speedAtDistance(d + s / 2);
  }
  return t;
}

/** A stretch of the path travelled while frozen, in world y (start >= end). */
export interface FreezeSpan {
  start: number;
  end: number;
}

const MAX_SPANS = 12;

/**
 * The brass sphere. It never changes direction: it only moves along x = CENTER_X
 * towards negative y, at a speed scaled by the player time scale.
 */
export class Player {
  readonly radius = CONFIG.player.radius;
  readonly x = CENTER_X;
  y = 0;
  prevY = 0;
  distance = 0;
  readonly spans: FreezeSpan[] = [];
  private spanOpen = false;

  reset(): void {
    this.y = 0;
    this.prevY = 0;
    this.distance = 0;
    this.spans.length = 0;
    this.spanOpen = false;
  }

  get speed(): number {
    return speedAtDistance(this.distance);
  }

  step(dt: number, playerTimeScale: number): void {
    this.prevY = this.y;
    const dy = this.speed * playerTimeScale * dt;
    this.y -= dy;
    this.distance += dy;
    if (this.spanOpen) this.spans[this.spans.length - 1].end = this.y;
  }

  beginFreeze(): void {
    if (this.spanOpen) return;
    this.spans.push({ start: this.y, end: this.y });
    if (this.spans.length > MAX_SPANS) this.spans.shift();
    this.spanOpen = true;
  }

  endFreeze(): void {
    this.spanOpen = false;
  }
}

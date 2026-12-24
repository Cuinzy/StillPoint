import type { Obstacle } from '../obstacles/Obstacle';

/** Slack added around the precomputed hit band before skipping an obstacle. */
const BAND_SLACK = 8;

/**
 * Returns the mechanism the sphere overlaps, if any.
 * Mechanisms must already be posed at the current world time.
 */
export function findCollision(obstacles: readonly Obstacle[], x: number, y: number, radius: number): Obstacle | null {
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (y < ob.hitTop - BAND_SLACK || y > ob.hitBottom + BAND_SLACK) continue;
    if (ob.distance(x, y) < radius) return ob;
  }
  return null;
}

/** Would a sphere centred at (x, y) touch solid geometry right now? Used by the frozen trajectory preview. */
export function isBlocked(obstacles: readonly Obstacle[], x: number, y: number, radius: number): boolean {
  return findCollision(obstacles, x, y, radius) !== null;
}

/** Smallest clearance between the sphere's edge and any solid (Infinity when nothing is near). */
export function clearance(obstacles: readonly Obstacle[], x: number, y: number, radius: number): number {
  let best = Infinity;
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (y < ob.nearTop - BAND_SLACK || y > ob.nearBottom + BAND_SLACK) continue;
    const gap = ob.distance(x, y) - radius;
    if (gap < best) best = gap;
  }
  return best;
}

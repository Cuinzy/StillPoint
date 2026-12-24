import { CONFIG } from './GameConfig';
import type { Obstacle } from '../obstacles/Obstacle';

export interface EncounterResult {
  obstacle: Obstacle;
  nearMiss: boolean;
  /** Smallest clearance recorded during the encounter (world units). */
  gap: number;
  /** True when the closest approach happened with time flowing (energy reward allowed). */
  flowing: boolean;
  usedFreeze: boolean;
}

/**
 * Tracks the closest approach to each mechanism while the sphere crosses its
 * near band, then resolves the encounter exactly once when the sphere has
 * passed it completely. A resolved mechanism can never reward again.
 */
export class NearMissSystem {
  constructor(private readonly threshold: number = CONFIG.nearMiss.threshold) {}

  update(
    obstacles: readonly Obstacle[],
    x: number,
    y: number,
    radius: number,
    frozen: boolean,
    out: EncounterResult[],
  ): void {
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (ob.resolved) continue;
      if (y <= ob.nearBottom && y >= ob.nearTop) {
        ob.entered = true;
        if (frozen) ob.usedFreeze = true;
        const gap = ob.distance(x, y) - radius;
        if (gap < ob.minGap) {
          ob.minGap = gap;
          ob.minGapFrozen = frozen;
        }
      } else if (y < ob.nearTop) {
        ob.resolved = true;
        const nearMiss = ob.entered && ob.minGap >= 0 && ob.minGap <= this.threshold;
        out.push({
          obstacle: ob,
          nearMiss,
          gap: ob.minGap,
          flowing: !ob.minGapFrozen,
          usedFreeze: ob.usedFreeze,
        });
      }
    }
  }
}

import { CENTER_X, CONFIG } from './GameConfig';
import type { Obstacle } from '../obstacles/Obstacle';

/**
 * Passage validation.
 *
 * The player cannot wait: without freezing, the sphere crosses a mechanism at a
 * world phase dictated by its arrival. Freezing lets it cover distance while the
 * world clock is stopped, i.e. it can only reach a mechanism *earlier* in world
 * time, paying energy for every unit travelled frozen.
 *
 * In (position, world time) space every move is either
 *   unfrozen: +ds in position, +ds/v in world time, free
 *   frozen:   +ds in position, +0 in world time, costs ds / (0.15·v) seconds
 * The validator runs a dynamic programme over that grid for every possible
 * arrival phase and returns the energy needed in the worst case. A mechanism is
 * accepted only if every arrival phase has a viable trajectory within budget.
 */

export interface ValidationResult {
  ok: boolean;
  /** Worst-case freeze needed over all arrival phases (seconds). */
  worstCost: number;
  /** Average freeze needed (seconds). */
  meanCost: number;
  /** Fraction of arrival phases that pass without freezing at all. */
  freeFraction: number;
}

/** Derives the hit band and near band (in sphere-centre y) by sampling one period. */
export function computeBands(ob: Obstacle, radius: number = CONFIG.player.radius, nearThreshold: number = CONFIG.nearMiss.threshold): void {
  const samples = CONFIG.validation.bandSamples;
  const step = CONFIG.validation.bandStep;
  const reach = radius + nearThreshold + 6;
  const y0 = ob.y - ob.extentTop - reach;
  const y1 = ob.y + ob.extentBottom + reach;
  let hitTop = Infinity;
  let hitBottom = -Infinity;
  let nearTop = Infinity;
  let nearBottom = -Infinity;
  for (let s = 0; s < samples; s++) {
    ob.setTime((ob.period * s) / samples);
    for (let y = y0; y <= y1; y += step) {
      const d = ob.distance(CENTER_X, y);
      if (d < radius) {
        if (y < hitTop) hitTop = y;
        if (y > hitBottom) hitBottom = y;
      }
      if (d < radius + nearThreshold) {
        if (y < nearTop) nearTop = y;
        if (y > nearBottom) nearBottom = y;
      }
    }
  }
  const pad = step * 2;
  if (hitTop === Infinity) {
    ob.hitTop = ob.y;
    ob.hitBottom = ob.y;
  } else {
    ob.hitTop = hitTop - pad;
    ob.hitBottom = hitBottom + pad;
  }
  if (nearTop === Infinity) {
    ob.nearTop = ob.y - 2;
    ob.nearBottom = ob.y + 2;
  } else {
    ob.nearTop = Math.min(nearTop - pad, ob.hitTop);
    ob.nearBottom = Math.max(nearBottom + pad, ob.hitBottom);
  }
}

const INF = 0x7fff;

/**
 * @param speed  unfrozen sphere speed at this mechanism (world units / s)
 * @param budget maximum freeze (seconds) the worst arrival phase may require
 */
export function validatePassage(ob: Obstacle, speed: number, budget: number): ValidationResult {
  const ds = CONFIG.validation.ds;
  const radius = CONFIG.player.radius;
  const safety = CONFIG.validation.safety;
  const fs = CONFIG.time.playerTimeScaleFrozen;

  const yStart = ob.hitBottom + ds;
  const yEnd = ob.hitTop - ds;
  const n = Math.max(1, Math.ceil((yStart - yEnd) / ds));
  const dtw = ds / speed;
  const frozenStepCost = ds / (fs * speed);
  const F = Math.floor(budget / frozenStepCost);
  const periodSteps = Math.max(1, Math.round(ob.period / dtw));
  const jOffset = F;
  const cols = periodSteps + n + F + 1;

  // clear[i * cols + c]: is the sphere free at position i and world-time column c?
  const clear = new Uint8Array((n + 1) * cols);
  const limit = radius + safety;
  for (let c = 0; c < cols; c++) {
    ob.setTime((c - jOffset) * dtw);
    for (let i = 0; i <= n; i++) {
      clear[i * cols + c] = ob.distance(CENTER_X, yStart - i * ds) >= limit ? 1 : 0;
    }
  }

  const cur = new Int16Array(cols);
  const nxt = new Int16Array(cols);
  let worst = 0;
  let total = 0;
  let free = 0;

  for (let a = jOffset; a < jOffset + periodSteps; a++) {
    // Entering the band: shift k steps earlier by freezing on the clear runway before it.
    const lo = a - F;
    cur.fill(INF, lo, a + n + 1);
    for (let k = 0; k <= F; k++) {
      const j = a - k;
      if (clear[j]) cur[j] = k;
    }
    for (let i = 1; i <= n; i++) {
      const row = i * cols;
      const hi = a + i;
      nxt.fill(INF, lo, hi + 1);
      for (let j = lo; j <= hi; j++) {
        if (!clear[row + j]) continue;
        let best = INF;
        const frozen = cur[j];
        if (frozen < INF && frozen + 1 < best) best = frozen + 1;
        if (j > lo) {
          const flowing = cur[j - 1];
          if (flowing < best) best = flowing;
        }
        if (best <= F) nxt[j] = best;
      }
      cur.set(nxt.subarray(lo, hi + 1), lo);
    }
    let minSteps = INF;
    for (let j = lo; j <= a + n; j++) if (cur[j] < minSteps) minSteps = cur[j];
    if (minSteps > F) {
      return { ok: false, worstCost: Infinity, meanCost: Infinity, freeFraction: 0 };
    }
    if (minSteps > worst) worst = minSteps;
    total += minSteps;
    if (minSteps === 0) free++;
  }

  return {
    ok: true,
    worstCost: worst * frozenStepCost,
    meanCost: (total / periodSteps) * frozenStepCost,
    freeFraction: free / periodSteps,
  };
}

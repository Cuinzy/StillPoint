import { describe, expect, it } from 'vitest';
import { ObstacleGenerator } from '../src/game/ObstacleGenerator';
import { TimeController } from '../src/game/TimeController';
import { Player } from '../src/game/Player';
import { NearMissSystem, type EncounterResult } from '../src/game/NearMissSystem';
import { findCollision } from '../src/game/CollisionSystem';
import { CONFIG } from '../src/game/GameConfig';
import type { Obstacle } from '../src/obstacles/Obstacle';

type Policy = 'idle' | 'bot';

/** Runs the real systems headless, with either no input or a simple look-ahead bot. */
function run(seed: number, policy: Policy, maxCleared = 40) {
  const gen = new ObstacleGenerator(seed);
  const obs: Obstacle[] = [];
  const time = new TimeController();
  const p = new Player();
  const nm = new NearMissSystem();
  const enc: EncounterResult[] = [];
  const dt = CONFIG.simStep;
  let wt = 0;
  let cleared = 0;
  let nearMisses = 0;
  let frozenWorldDrift = 0;

  const hitAt = (t: number, y: number) => {
    for (const o of obs) {
      if (y < o.hitTop - 8 || y > o.hitBottom + 8) continue;
      o.setTime(t);
      if (o.distance(p.x, y) < p.radius + 1.5) return true;
    }
    return false;
  };

  for (let step = 0; step < 120 * 300; step++) {
    while (obs.length === 0 || obs[obs.length - 1].nearTop > p.y - 1500) obs.push(gen.next());
    let held = false;
    if (policy === 'bot') {
      const v = p.speed;
      let predicted = false;
      for (let k = 1; k <= 40 && !predicted; k++) predicted = hitAt(wt + k * dt * 1.5, p.y - v * k * dt * 1.5);
      let clear = true;
      for (let d = 0; d <= 70 && clear; d += 4) clear = !hitAt(wt, p.y - d);
      held = predicted && (clear || time.frozen);
    }
    time.update(held, dt);
    const before = wt;
    wt += dt * time.worldTimeScale;
    if (time.frozen) frozenWorldDrift += wt - before;
    p.step(dt, time.playerTimeScale);
    for (const o of obs) o.setTime(wt);
    if (findCollision(obs, p.x, p.y, p.radius)) return { cleared, nearMisses, died: true, frozenWorldDrift };
    enc.length = 0;
    nm.update(obs, p.x, p.y, p.radius, time.frozen, enc);
    for (const e of enc) {
      cleared++;
      if (e.nearMiss) {
        nearMisses++;
        if (e.flowing) time.addEnergy(CONFIG.time.nearMissEnergy);
      }
    }
    if (cleared >= maxCleared) break;
  }
  return { cleared, nearMisses, died: false, frozenWorldDrift };
}

describe('headless runs', () => {
  it('without input the sphere advances on its own and meets the teaching gate', () => {
    const r = run(11, 'idle');
    expect(r.died).toBe(true);
    expect(r.cleared).toBe(0);
  });

  it('a simple look-ahead bot gets far: the generated course is playable', () => {
    let total = 0;
    for (const seed of [1, 2, 4, 5]) {
      const r = run(seed, 'bot');
      expect(r.cleared).toBeGreaterThanOrEqual(25);
      expect(r.frozenWorldDrift).toBe(0); // the world clock never moves while frozen
      total += r.nearMisses;
    }
    expect(total).toBeGreaterThan(10);
  }, 60000);
});

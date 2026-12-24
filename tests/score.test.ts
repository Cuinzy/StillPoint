import { describe, expect, it } from 'vitest';
import { ScoreSystem, multiplierFor } from '../src/game/ScoreSystem';
import { NearMissSystem, type EncounterResult } from '../src/game/NearMissSystem';
import { CENTER_X, CONFIG } from '../src/game/GameConfig';
import { SlidingGate } from '../src/obstacles/SlidingGate';
import { computeBands } from '../src/game/PassValidator';

const settings = { perObstacle: 10, perNearMiss: 25, distanceUnit: 100, maxMultiplier: 8 };

describe('ScoreSystem', () => {
  it('adds distance, mechanisms and near-misses with the streak multiplier', () => {
    const s = new ScoreSystem(settings);
    s.updateDistance(1050);
    expect(s.score).toBe(10);
    expect(s.registerObstacle(false)).toEqual({ points: 10, multiplier: 1 });
    expect(s.registerObstacle(true)).toEqual({ points: 35, multiplier: 1 });
    expect(s.registerObstacle(true)).toEqual({ points: 60, multiplier: 2 });
    expect(s.registerObstacle(true)).toEqual({ points: 85, multiplier: 3 });
    expect(s.score).toBe(10 + 10 + 35 + 60 + 85);
    expect(s.bestStreak).toBe(3);
  });

  it('a distant pass resets the streak', () => {
    const s = new ScoreSystem(settings);
    s.registerObstacle(true);
    s.registerObstacle(true);
    s.registerObstacle(false);
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(2);
    expect(s.multiplier).toBe(1);
  });

  it('caps the multiplier', () => {
    expect(multiplierFor(20, 8)).toBe(8);
    expect(multiplierFor(0, 8)).toBe(1);
  });
});

describe('NearMissSystem', () => {
  function setup(hMax: number) {
    const g = new SlidingGate({ cx: CENTER_X, hMax, hMin: hMax, period: 2, phase: 0, openBias: 1, thickness: 20, drift: 0 });
    g.y = -200;
    computeBands(g);
    return g;
  }

  function cross(g: SlidingGate, frozenAt?: (y: number) => boolean): EncounterResult[] {
    const nm = new NearMissSystem(CONFIG.nearMiss.threshold);
    const out: EncounterResult[] = [];
    for (let y = 0; y > -400; y -= 2) {
      g.setTime(0);
      nm.update([g], CENTER_X, y, CONFIG.player.radius, frozenAt ? frozenAt(y) : false, out);
    }
    return out;
  }

  it('rewards a tight pass exactly once, after the mechanism is fully passed', () => {
    const g = setup(CONFIG.player.radius + 6); // 6 units of clearance
    const out = cross(g);
    expect(out).toHaveLength(1);
    expect(out[0].nearMiss).toBe(true);
    expect(out[0].gap).toBeCloseTo(6, 0);
    expect(out[0].flowing).toBe(true);
    expect(g.resolved).toBe(true);
  });

  it('a wide pass is not a near-miss', () => {
    const out = cross(setup(80));
    expect(out).toHaveLength(1);
    expect(out[0].nearMiss).toBe(false);
  });

  it('a near-miss made while frozen scores but is flagged as not flowing (no energy)', () => {
    const g = setup(CONFIG.player.radius + 6);
    const out = cross(g, () => true);
    expect(out[0].nearMiss).toBe(true);
    expect(out[0].flowing).toBe(false);
    expect(out[0].usedFreeze).toBe(true);
  });
});

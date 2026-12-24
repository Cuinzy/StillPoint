import { describe, expect, it } from 'vitest';
import { ObstacleGenerator } from '../src/game/ObstacleGenerator';
import { validatePassage } from '../src/game/PassValidator';
import { speedAtDistance } from '../src/game/Player';
import { CONFIG } from '../src/game/GameConfig';
import { dailySeed, hashString, SeededRandom, utcDateString } from '../src/utils/SeededRandom';

function sequence(seed: number, n: number): string[] {
  const g = new ObstacleGenerator(seed);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(g.next().signature());
  return out;
}

describe('seeded randomness', () => {
  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(42);
    for (let i = 0; i < 1000; i++) {
      const v = a.next();
      expect(v).toBe(b.next());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('daily seed comes from the UTC date as YYYY-MM-DD', () => {
    expect(utcDateString(new Date(Date.UTC(2026, 11, 3, 23, 59)))).toBe('2026-12-03');
    expect(utcDateString(new Date('2027-01-01T00:30:00+05:00'))).toBe('2026-12-31');
    expect(dailySeed('2026-12-23')).toBe(hashString('2026-12-23'));
    expect(dailySeed('2026-12-23')).not.toBe(dailySeed('2026-12-24'));
  });
});

describe('procedural generation', () => {
  it('the same seed yields the same sequence of mechanisms', () => {
    const seed = dailySeed('2026-12-23');
    expect(sequence(seed, 80)).toEqual(sequence(seed, 80));
  });

  it('different seeds yield different sequences', () => {
    expect(sequence(1, 30)).not.toEqual(sequence(2, 30));
  });

  it('mechanisms are ordered upwards with spacing and introduce every kind', () => {
    const g = new ObstacleGenerator(7);
    const kinds = new Set<string>();
    let prevTop = 0;
    for (let i = 0; i < 60; i++) {
      const ob = g.next();
      kinds.add(ob.kind);
      expect(ob.nearBottom).toBeLessThan(prevTop - 100);
      prevTop = ob.nearTop;
    }
    expect([...kinds].sort()).toEqual(['compound', 'gate', 'iris', 'pendulum', 'ring', 'scissor']);
  });

  it('every generated mechanism has a viable passage within the freeze budget', () => {
    for (const seed of [3, 99, dailySeed('2026-12-23')]) {
      const g = new ObstacleGenerator(seed);
      for (let i = 0; i < 70; i++) {
        const ob = g.next();
        const v = speedAtDistance(-ob.nearBottom);
        const result = validatePassage(ob, v, CONFIG.generation.budgetHard + 0.6);
        expect(result.ok, `${ob.signature()}`).toBe(true);
        expect(result.worstCost).toBeLessThanOrEqual(CONFIG.time.maxFreezeSeconds);
      }
    }
  });

  it('the first mechanism teaches the freeze: it shuts on an untouched arrival', () => {
    const g = new ObstacleGenerator(5);
    const first = g.next();
    expect(first.teaching).toBe(true);
    expect(first.kind).toBe('gate');
    const result = validatePassage(first, CONFIG.player.baseSpeed, CONFIG.generation.budgetHard);
    expect(result.ok).toBe(true);
    expect(result.freeFraction).toBeLessThan(1);
  });
});

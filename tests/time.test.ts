import { describe, expect, it } from 'vitest';
import { TimeController } from '../src/game/TimeController';

const strict = {
  worldTimeScaleFrozen: 0,
  playerTimeScaleFrozen: 0.15,
  maxFreezeSeconds: 4,
  nearMissEnergy: 0.2,
  passiveRegenPerSecond: 0,
  passiveRegenDelay: 1,
};
const dt = 1 / 120;

function hold(tc: TimeController, held: boolean, seconds: number) {
  const events: string[] = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    const e = tc.update(held, dt);
    if (e) events.push(e);
  }
  return events;
}

describe('TimeController', () => {
  it('freezes on the very step the control is held and exposes both time scales', () => {
    const tc = new TimeController(strict);
    expect(tc.worldTimeScale).toBe(1);
    expect(tc.playerTimeScale).toBe(1);
    expect(tc.update(true, dt)).toBe('freeze');
    expect(tc.frozen).toBe(true);
    expect(tc.worldTimeScale).toBe(0);
    expect(tc.playerTimeScale).toBe(0.15);
  });

  it('resumes when released', () => {
    const tc = new TimeController(strict);
    tc.update(true, dt);
    expect(tc.update(false, dt)).toBe('release');
    expect(tc.worldTimeScale).toBe(1);
  });

  it('drains energy over the maximum freeze time', () => {
    const tc = new TimeController(strict);
    hold(tc, true, 1);
    expect(tc.energy).toBeCloseTo(0.75, 2);
    hold(tc, true, 2);
    expect(tc.energy).toBeCloseTo(0.25, 2);
  });

  it('depletion forces time back on and requires a release before freezing again', () => {
    const tc = new TimeController(strict);
    const events = hold(tc, true, 4.5);
    expect(events).toEqual(['freeze', 'depleted']);
    expect(tc.frozen).toBe(false);
    expect(tc.locked).toBe(true);
    tc.addEnergy(0.5);
    hold(tc, true, 0.5);
    expect(tc.frozen).toBe(false); // still holding: stays locked
    tc.update(false, dt);
    expect(tc.locked).toBe(false);
    expect(tc.update(true, dt)).toBe('freeze');
  });

  it('caps restored energy at 100 %', () => {
    const tc = new TimeController(strict);
    hold(tc, true, 0.4);
    tc.addEnergy(0.2);
    tc.addEnergy(0.2);
    expect(tc.energy).toBe(1);
  });

  it('cannot freeze with an empty ring', () => {
    const tc = new TimeController(strict);
    tc.energy = 0;
    expect(tc.update(true, dt)).toBe(null);
    expect(tc.frozen).toBe(false);
  });

  it('passive regeneration only after the delay, and only while time flows', () => {
    const tc = new TimeController({ ...strict, passiveRegenPerSecond: 0.1, passiveRegenDelay: 1 });
    hold(tc, true, 2);
    const e0 = tc.energy;
    hold(tc, false, 0.9);
    expect(tc.energy).toBeCloseTo(e0, 5);
    hold(tc, false, 1);
    expect(tc.energy).toBeGreaterThan(e0);
  });
});

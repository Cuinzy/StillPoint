import { describe, expect, it } from 'vitest';
import { CENTER_X, CONFIG } from '../src/game/GameConfig';
import { findCollision, clearance } from '../src/game/CollisionSystem';
import { computeBands } from '../src/game/PassValidator';
import { SlidingGate } from '../src/obstacles/SlidingGate';
import { RotatingRing } from '../src/obstacles/RotatingRing';
import { Pendulum, pendulumPeriod } from '../src/obstacles/Pendulum';
import { Iris } from '../src/obstacles/Iris';
import { ScissorArm } from '../src/obstacles/ScissorArm';

const R = CONFIG.player.radius;

function gate(): SlidingGate {
  const g = new SlidingGate({ cx: CENTER_X, hMax: 80, hMin: 0, period: 2, phase: 0, openBias: 1, thickness: 20, drift: 0 });
  g.y = -500;
  computeBands(g);
  return g;
}

describe('collisions match the drawn geometry', () => {
  it('gate: closed blocks, open lets the sphere through', () => {
    const g = gate();
    g.setTime(0); // phase 0: fully closed
    expect(g.half).toBeCloseTo(0);
    expect(findCollision([g], CENTER_X, g.y, R)).toBe(g);
    g.setTime(1); // phase 0.5: fully open
    expect(g.half).toBeCloseTo(80);
    expect(findCollision([g], CENTER_X, g.y, R)).toBe(null);
  });

  it('gate: the sphere edge counts, not only its centre', () => {
    const g = gate();
    g.setTime(1);
    // Leaf face at y - 10. A sphere centred 10 + R - 0.5 below the face, placed over a leaf, touches it.
    expect(findCollision([g], CENTER_X + 100, g.y + 10 + R - 0.5, R)).toBe(g);
    expect(findCollision([g], CENTER_X + 100, g.y + 10 + R + 0.5, R)).toBe(null);
  });

  it('ring: an opening on the axis is free, an arc on the axis is solid', () => {
    const ring = new RotatingRing({ radius: 80, thickness: 12, arcs: 1, arcSpan: 0.5, omega: 1, phase: Math.PI / 2 - 0.25 });
    ring.y = -400;
    computeBands(ring);
    ring.setTime(0); // arc centred at the bottom crossing (+90°)
    expect(findCollision([ring], CENTER_X, ring.y + 80, R)).toBe(ring);
    expect(findCollision([ring], CENTER_X, ring.y - 80, R)).toBe(null); // top crossing is open
    expect(findCollision([ring], CENTER_X, ring.y, R)).toBe(null); // hollow centre
  });

  it('pendulum: only the bob is solid, the rod is structural', () => {
    const p = new Pendulum({ pivotX: CENTER_X, length: 250, amplitude: 0.5, period: pendulumPeriod(250), phase: 0, bobRadius: 18 });
    p.y = -300;
    p.setTime(0); // angle 0: bob straight below the pivot, on the axis
    expect(p.distance(CENTER_X, p.y)).toBeLessThan(0);
    expect(p.distance(CENTER_X, p.pivotY + 100)).toBeGreaterThan(50); // along the rod: no collision
  });

  it('iris: the centre aperture is always a safe still point', () => {
    const iris = new Iris({ radius: 90, blades: 6, innerOpen: 74, innerClosed: 30, widthOpen: 0.2, widthClosed: 0.5, period: 2, blink: 0.1, turns: 0, phase: 0, rotPhase: Math.PI / 2 - Math.PI / 6 });
    iris.y = 0;
    for (let k = 0; k < 40; k++) {
      iris.setTime((k / 40) * 2);
      expect(iris.distance(CENTER_X, 0)).toBeGreaterThan(R);
    }
    iris.setTime(1); // middle of the blink: gaps sealed on the axis
    expect(iris.distance(CENTER_X, 60)).toBeLessThan(R);
  });

  it('scissor: retracted is clear of the axis, struck reaches it', () => {
    const s = new ScissorArm({ side: -1, wallX: 18, cells: 5, barLength: 56, angleRetracted: 1.0, angleExtended: 0.25, period: 2, phase: 0, strike: 0.1, barWidth: 7 });
    s.y = 0;
    s.setTime(0);
    expect(s.distance(CENTER_X, 0)).toBeGreaterThan(R);
    s.setTime(1); // phase 0.5: full strike
    expect(s.distance(CENTER_X, 0)).toBeLessThan(R);
  });

  it('clearance reports the gap to the nearest solid', () => {
    const g = gate();
    g.setTime(1);
    expect(clearance([g], CENTER_X, g.y, R)).toBeCloseTo(80 - R, 1);
  });
});

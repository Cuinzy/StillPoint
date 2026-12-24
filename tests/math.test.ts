import { describe, expect, it } from 'vitest';
import {
  clamp, fract, formatScore, lerp, pulse, sdAnnularSector, sdBox, sdCapsule, sdCircle, sdPolygon, distPointSegment, wrapAngle, TAU,
} from '../src/utils/MathUtils';

describe('basic helpers', () => {
  it('clamps, lerps and wraps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(fract(2.75)).toBeCloseTo(0.75);
    expect(fract(-0.25)).toBeCloseTo(0.75);
    expect(wrapAngle(-Math.PI / 2)).toBeCloseTo(1.5 * Math.PI);
    expect(wrapAngle(TAU + 1)).toBeCloseTo(1);
  });

  it('pulse is a bump centred on phase 0.5', () => {
    expect(pulse(0.5, 0.1)).toBe(1);
    expect(pulse(0.1, 0.1)).toBe(0);
    expect(pulse(0.45, 0.1)).toBeGreaterThan(0);
    expect(pulse(0.45, 0.1)).toBeCloseTo(pulse(0.55, 0.1));
  });

  it('formats scores with thin separators', () => {
    expect(formatScore(0)).toBe('0');
    expect(formatScore(999)).toBe('999');
    expect(formatScore(12480)).toBe('12\u2009480');
    expect(formatScore(1234567)).toBe('1\u2009234\u2009567');
  });
});

describe('signed distances', () => {
  it('segment distance', () => {
    expect(distPointSegment(0, 5, -10, 0, 10, 0)).toBeCloseTo(5);
    expect(distPointSegment(13, 4, -10, 0, 10, 0)).toBeCloseTo(5);
  });

  it('circle and box', () => {
    expect(sdCircle(10, 0, 0, 0, 4)).toBeCloseTo(6);
    expect(sdCircle(1, 0, 0, 0, 4)).toBeCloseTo(-3);
    expect(sdBox(15, 0, 0, 0, 10, 5)).toBeCloseTo(5);
    expect(sdBox(13, 9, 0, 0, 10, 5)).toBeCloseTo(5); // corner: 3-4-5
    expect(sdBox(0, 0, 0, 0, 10, 5)).toBeCloseTo(-5);
  });

  it('capsule', () => {
    expect(sdCapsule(0, 10, -5, 0, 5, 0, 3)).toBeCloseTo(7);
    expect(sdCapsule(8, 0, -5, 0, 5, 0, 3)).toBeCloseTo(0);
  });

  it('polygon (convex and concave) uses the right sign', () => {
    const xs = [0, 10, 10, 0];
    const ys = [0, 0, 10, 10];
    expect(sdPolygon(5, 5, xs, ys, 0, 4)).toBeCloseTo(-5);
    expect(sdPolygon(15, 5, xs, ys, 0, 4)).toBeCloseTo(5);
    // Concave "L": the notch is outside.
    const lx = [0, 10, 10, 4, 4, 0];
    const ly = [0, 0, 4, 4, 10, 10];
    expect(sdPolygon(7, 7, lx, ly, 0, 6)).toBeGreaterThan(0);
    expect(sdPolygon(2, 7, lx, ly, 0, 6)).toBeLessThan(0);
  });

  it('annular sector: inside, radial, and beyond the end faces', () => {
    // Sector from 0 to 90° (canvas orientation: +x towards +y), radii 40..50.
    const half = Math.PI / 2;
    expect(sdAnnularSector(45, 1, 0, 0, 40, 50, 0.001, half)).toBeLessThan(0);
    expect(sdAnnularSector(60 * Math.cos(0.7), 60 * Math.sin(0.7), 0, 0, 40, 50, 0, half)).toBeCloseTo(10);
    expect(sdAnnularSector(30 * Math.cos(0.7), 30 * Math.sin(0.7), 0, 0, 40, 50, 0, half)).toBeCloseTo(10);
    // A point just past the start face (negative angle) is measured to that face.
    expect(sdAnnularSector(45, -6, 0, 0, 40, 50, 0, half)).toBeCloseTo(6);
    // Opposite side of the ring is far away.
    expect(sdAnnularSector(-45, 0, 0, 0, 40, 50, 0, half)).toBeGreaterThan(40);
  });
});

import { CENTER_X, CONFIG, WORLD_WIDTH } from './GameConfig';
import { computeBands, validatePassage, type ValidationResult } from './PassValidator';
import { speedAtDistance, timeToTravel } from './Player';
import { SeededRandom } from '../utils/SeededRandom';
import { TAU, clamp, clamp01, fract, lerp } from '../utils/MathUtils';
import type { Obstacle } from '../obstacles/Obstacle';
import { SlidingGate, type GateParams } from '../obstacles/SlidingGate';
import { Pendulum, pendulumLengthFor, pendulumPeriod } from '../obstacles/Pendulum';
import { RotatingRing } from '../obstacles/RotatingRing';
import { Iris } from '../obstacles/Iris';
import { ScissorArm } from '../obstacles/ScissorArm';
import { CompoundObstacle } from '../obstacles/CompoundObstacle';

export type MechanismKind = 'gate' | 'pendulum' | 'scissor' | 'ring' | 'iris' | 'compound';

/** A resting stretch marked by a calibration line. */
export interface Milestone {
  y: number;
  distance: number;
}

const DEG = Math.PI / 180;
const R = CONFIG.player.radius;
const G = CONFIG.generation;

/** First appearance of each mechanism: the opening sequence is authored, not rolled. */
const INTRODUCTIONS: Record<number, MechanismKind> = {
  0: 'gate',
  1: 'pendulum',
  2: 'gate',
  3: 'scissor',
  6: 'ring',
  10: 'iris',
  15: 'compound',
};

/**
 * Some mechanisms are inherently longer to cross; they may ask for a little more
 * freeze in their worst case (still well inside a full ring).
 */
const KIND_BUDGET_BONUS: Record<MechanismKind, number> = {
  gate: 0, pendulum: 0, scissor: 0.6, ring: 0.2, iris: 0.4, compound: 0.3,
};

/**
 * Procedural level design.
 *
 * Difficulty rises with the obstacle index, modulated by a slow wave so tense
 * stretches alternate with gentler ones, and every 7-10 mechanisms a longer
 * resting stretch appears. Each candidate is validated (see PassValidator):
 * when it fails, parameters are eased and re-rolled; after too many failures a
 * guaranteed-passable gate is used. Everything is driven by one seeded stream.
 */
export class ObstacleGenerator {
  private readonly rng: SeededRandom;
  private index = 0;
  private cursorY: number;
  private restCountdown: number;
  private recentKinds: MechanismKind[] = [];
  readonly milestones: Milestone[] = [];
  lastValidation: ValidationResult | null = null;
  attemptsUsed = 0;
  fallbacks = 0;

  constructor(seed: number) {
    this.rng = new SeededRandom(seed);
    this.cursorY = -G.leadIn;
    this.restCountdown = this.rng.int(G.restEveryMin, G.restEveryMax);
  }

  get count(): number {
    return this.index;
  }

  /** Difficulty in [0, 1] for the i-th mechanism, with a gentle wave for rhythm. */
  static difficulty(i: number): number {
    const base = clamp01(i / G.difficultyRamp);
    const wave = 0.86 + 0.14 * Math.sin(i * 1.3);
    return clamp01(base * wave);
  }

  next(): Obstacle {
    const i = this.index++;
    let d = ObstacleGenerator.difficulty(i);
    let gap = 0;
    if (i > 0) {
      gap = lerp(G.spacingEasy, G.spacingHard, d) * this.rng.range(0.92, 1.12);
      this.restCountdown--;
      if (this.restCountdown <= 0) {
        const extra = this.rng.range(G.restExtraMin, G.restExtraMax);
        this.milestones.push({ y: this.cursorY - gap * 0.5 - extra * 0.5, distance: -(this.cursorY - gap * 0.5 - extra * 0.5) });
        gap += extra;
        this.restCountdown = this.rng.int(G.restEveryMin, G.restEveryMax);
        d *= 0.75; // the first mechanism after a rest is gentler
      }
    }
    const bottomY = this.cursorY - gap;
    const speed = speedAtDistance(-bottomY);
    const kind = this.chooseKind(i, d);
    // The teaching gate is the one place a freeze is expected: it gets the full budget.
    const budget = i === 0 ? G.budgetHard : lerp(G.budgetEasy, G.budgetHard, d) + KIND_BUDGET_BONUS[kind];

    let chosen: Obstacle | null = null;
    let attempts = 0;
    for (; attempts < G.maxAttempts && !chosen; attempts++) {
      const ease = attempts / G.maxAttempts;
      const de = d * (1 - 0.75 * ease);
      const candidate = i === 0 ? this.buildTeachingGate() : this.build(kind, de);
      computeBands(candidate);
      candidate.translate(bottomY - candidate.nearBottom);
      if (i === 0) this.alignTeachingGate(candidate as SlidingGate);
      const result = validatePassage(candidate, speed, budget);
      if (result.ok) {
        chosen = candidate;
        this.lastValidation = result;
      }
    }
    this.attemptsUsed = attempts;
    if (!chosen) {
      this.fallbacks++;
      chosen = this.buildSafeGate();
      computeBands(chosen);
      chosen.translate(bottomY - chosen.nearBottom);
      this.lastValidation = validatePassage(chosen, speed, budget);
    }

    chosen.index = i;
    chosen.teaching = i === 0;
    this.recentKinds.push(kind);
    if (this.recentKinds.length > 3) this.recentKinds.shift();
    this.cursorY = chosen.nearTop;
    return chosen;
  }

  private chooseKind(i: number, d: number): MechanismKind {
    const intro = INTRODUCTIONS[i];
    if (intro) return intro;
    const kinds: MechanismKind[] = ['gate', 'pendulum'];
    const weights: number[] = [1, 1];
    if (i >= 3) { kinds.push('scissor'); weights.push(0.95); }
    if (i >= 6) { kinds.push('ring'); weights.push(1.05); }
    if (i >= 10) { kinds.push('iris'); weights.push(1.0); }
    if (i >= 15) { kinds.push('compound'); weights.push(0.35 + 0.9 * d); }
    const last = this.recentKinds[this.recentKinds.length - 1];
    const prev = this.recentKinds[this.recentKinds.length - 2];
    for (let k = 0; k < kinds.length; k++) {
      if (kinds[k] === last) weights[k] *= kinds[k] === prev ? 0 : 0.35;
    }
    return kinds[this.rng.weighted(weights)];
  }

  private build(kind: MechanismKind, de: number): Obstacle {
    switch (kind) {
      case 'gate': return this.buildGate(de);
      case 'pendulum': return this.buildPendulum(de);
      case 'scissor': return this.buildScissor(de);
      case 'ring': return this.buildRing(de);
      case 'iris': return this.buildIris(de);
      case 'compound': return this.buildCompound(de);
    }
  }

  // ── A. Gates ────────────────────────────────────────────────────────────

  private gateParams(de: number, periodOverride?: number): GateParams {
    const rng = this.rng;
    const hMax = lerp(96, 70, de) * rng.range(0.94, 1.06);
    const drift = !periodOverride && de > 0.55 && rng.chance(0.45) ? rng.range(18, 40) * de : 0;
    const offset = de > 0.3 ? rng.range(-1, 1) * 45 * de : 0;
    const cx = clamp(CENTER_X + offset, 40 + hMax + drift, WORLD_WIDTH - 40 - hMax - drift);
    return {
      cx,
      hMax,
      hMin: 0,
      period: periodOverride ?? lerp(2.5, 1.6, de) * rng.range(0.92, 1.08),
      phase: rng.next(),
      openBias: lerp(0.4, 0.56, de) * rng.range(0.92, 1.08),
      thickness: 20,
      drift,
    };
  }

  private buildGate(de: number): SlidingGate {
    return new SlidingGate(this.gateParams(de));
  }

  private buildTeachingGate(): SlidingGate {
    return new SlidingGate({
      cx: CENTER_X, hMax: 100, hMin: 0, period: 2.8, phase: 0, openBias: 0.42, thickness: 20, drift: 0,
    });
  }

  /**
   * The first gate shuts exactly when an untouched sphere would reach it: the
   * aperture is visibly open on approach and closing on arrival, so holding to
   * freeze while it is open is the natural answer.
   */
  private alignTeachingGate(gate: SlidingGate): void {
    const arrival = timeToTravel(-(gate.y + gate.p.thickness / 2 + R));
    const crossing = (gate.p.thickness + 2 * R) / CONFIG.player.baseSpeed;
    const closedAt = arrival + crossing * 0.5;
    gate.p.phase = fract(-closedAt / gate.p.period);
  }

  private buildSafeGate(): SlidingGate {
    return new SlidingGate({
      cx: CENTER_X, hMax: 90, hMin: R + 10, period: 2.6, phase: this.rng.next(), openBias: 0.6, thickness: 20, drift: 0,
    });
  }

  // ── B. Pendulums ────────────────────────────────────────────────────────

  private buildPendulum(de: number, periodOverride?: number): Pendulum {
    const rng = this.rng;
    const length = periodOverride
      ? pendulumLengthFor(periodOverride)
      : rng.range(lerp(200, 240, de), lerp(290, 340, de));
    const bobRadius = lerp(15, 23, de) * rng.range(0.95, 1.05);
    let amplitude = lerp(0.62, 0.36, de) * rng.range(0.9, 1.1);
    // The bob must swing clear of the axis on both sides.
    const minAmp = Math.asin(Math.min(0.95, (bobRadius + R + 34) / length));
    amplitude = Math.max(amplitude, minAmp);
    return new Pendulum({
      pivotX: CENTER_X + rng.range(-1, 1) * lerp(0, 36, de),
      length,
      amplitude,
      period: periodOverride ?? pendulumPeriod(length),
      phase: rng.next(),
      bobRadius,
    });
  }

  // ── E. Articulated bars ─────────────────────────────────────────────────

  private buildScissor(de: number, opts?: { side?: -1 | 1; period?: number; reachCenter?: boolean; phase?: number }): ScissorArm {
    const rng = this.rng;
    const side = opts?.side ?? rng.sign();
    const wallX = side < 0 ? 18 : WORLD_WIDTH - 18;
    const reach = Math.abs(CENTER_X - wallX);
    const cells = de < 0.4 ? 5 : rng.int(4, 6);
    const overshoot = opts?.reachCenter ? 0 : rng.range(10, 24);
    const angleExtended = rng.range(12, 17) * DEG;
    const barLength = (reach + overshoot) / (cells * Math.cos(angleExtended));
    const retractedReach = reach - R - 34;
    const cosRet = Math.min(0.9, retractedReach / (cells * barLength));
    const angleRetracted = Math.acos(cosRet) + rng.range(2, 8) * DEG;
    return new ScissorArm({
      side,
      wallX,
      cells,
      barLength,
      angleRetracted,
      angleExtended,
      period: opts?.period ?? lerp(2.5, 1.9, de) * rng.range(0.92, 1.08),
      phase: opts?.phase ?? rng.next(),
      strike: lerp(0.065, 0.095, de) * rng.range(0.92, 1.08),
      barWidth: 7,
    });
  }

  // ── C. Rings ────────────────────────────────────────────────────────────

  private buildRing(de: number, radiusOverride?: number): RotatingRing {
    const rng = this.rng;
    const arcs = de < 0.3 ? 1 : rng.pick([1, 2, 2, 3]);
    const spanDeg = lerp(24, 40, de) * rng.range(0.9, 1.1) / Math.sqrt(arcs);
    return new RotatingRing({
      radius: radiusOverride ?? rng.range(72, 112),
      thickness: 11,
      arcs,
      arcSpan: spanDeg * DEG,
      omega: rng.sign() * lerp(4.2, 3.0, de) * rng.range(0.92, 1.08),
      phase: rng.range(0, TAU),
    });
  }

  // ── D. Iris ─────────────────────────────────────────────────────────────

  private buildIris(de: number, periodOverride?: number): Iris {
    const rng = this.rng;
    const radius = rng.range(82, 104);
    const blades = rng.pick([4, 6, 6, 8]);
    const slot = Math.PI / blades;
    // Rotate so the sphere's axis runs through two opposite gaps (even blade count).
    const rotPhase = Math.PI / 2 - slot;
    return new Iris({
      radius,
      blades,
      innerOpen: radius - lerp(14, 20, de),
      innerClosed: Math.max(R + 14, radius * lerp(0.5, 0.36, de)),
      widthOpen: lerp(0.3, 0.42, de) * slot,
      widthClosed: 0.96 * slot,
      period: periodOverride ?? lerp(2.8, 2.0, de) * rng.range(0.94, 1.06),
      blink: lerp(0.045, 0.085, de) * rng.range(0.92, 1.08),
      turns: de > 0.6 && rng.chance(0.35) ? rng.sign() : 0,
      phase: rng.next(),
      rotPhase,
    });
  }

  // ── F. Compound mechanisms ──────────────────────────────────────────────

  private buildCompound(de: number): Obstacle {
    const rng = this.rng;
    const template = rng.int(0, 4);
    switch (template) {
      case 0: {
        const period = lerp(2.4, 1.7, de) * rng.range(0.95, 1.05);
        const a = new SlidingGate(this.gateParams(de * 0.85, period));
        const bp = this.gateParams(de * 0.85, period);
        bp.phase = fract(a.p.phase + rng.range(0.25, 0.5));
        const b = new SlidingGate(bp);
        b.translate(-rng.range(70, 110));
        return new CompoundObstacle('twin-gates', [a, b]);
      }
      case 1: {
        const period = lerp(2.6, 1.9, de) * rng.range(0.95, 1.05);
        const phase = rng.next();
        const left = this.buildScissor(de * 0.8, { side: -1, period, reachCenter: true, phase });
        const right = this.buildScissor(de * 0.8, { side: 1, period, reachCenter: true, phase: fract(phase + rng.range(0.08, 0.2)) });
        return new CompoundObstacle('pincer', [left, right]);
      }
      case 2: {
        const length = rng.range(230, 300);
        const period = pendulumPeriod(length);
        const a = this.buildPendulum(de * 0.85, period);
        const b = this.buildPendulum(de * 0.85, period);
        b.p.phase = fract(a.p.phase + rng.pick([0.25, 0.5, 0.75]));
        b.translate(-rng.range(70, 100));
        return new CompoundObstacle('pendulum-pair', [a, b]);
      }
      case 3: {
        const ring = this.buildRing(de * 0.8, rng.range(74, 92));
        const multiple = Math.max(1, Math.ceil(1.6 / ring.period));
        const gate = new SlidingGate(this.gateParams(de * 0.7, ring.period * multiple));
        gate.translate(-(ring.p.radius + 58));
        return new CompoundObstacle('ring-gate', [ring, gate]);
      }
      default: {
        const iris = this.buildIris(de * 0.8);
        const pendulum = this.buildPendulum(de * 0.7, iris.period);
        pendulum.translate(-(iris.p.radius + pendulum.p.bobRadius + 46));
        return new CompoundObstacle('iris-pendulum', [iris, pendulum]);
      }
    }
  }
}

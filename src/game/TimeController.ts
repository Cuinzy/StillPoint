import { CONFIG } from './GameConfig';

export type TimeEvent = 'freeze' | 'release' | 'depleted' | null;

export interface TimeSettings {
  worldTimeScaleFrozen: number;
  playerTimeScaleFrozen: number;
  maxFreezeSeconds: number;
  nearMissEnergy: number;
  passiveRegenPerSecond: number;
  passiveRegenDelay: number;
}

/**
 * Separates world time from player time.
 *
 *   worldTimeScale  = isFrozen ? worldTimeScaleFrozen  (0)    : 1
 *   playerTimeScale = isFrozen ? playerTimeScaleFrozen (0.15) : 1
 *
 * Freezing is immediate: the step in which the control is detected already runs
 * with the frozen scales. Energy is a fraction of the ring (1 = full).
 */
export class TimeController {
  energy = 1;
  frozen = false;
  /** Set when energy ran out: the control must be released before freezing again. */
  locked = false;
  private sinceFreeze = Infinity;

  constructor(private readonly settings: TimeSettings = CONFIG.time) {}

  get worldTimeScale(): number {
    return this.frozen ? this.settings.worldTimeScaleFrozen : 1;
  }

  get playerTimeScale(): number {
    return this.frozen ? this.settings.playerTimeScaleFrozen : 1;
  }

  reset(): void {
    this.energy = 1;
    this.frozen = false;
    this.locked = false;
    this.sinceFreeze = Infinity;
  }

  /** Advances one fixed step of real time. Returns the transition that happened, if any. */
  update(held: boolean, dt: number): TimeEvent {
    let event: TimeEvent = null;
    if (!held) this.locked = false;

    if (this.frozen && !held) {
      this.frozen = false;
      event = 'release';
    } else if (!this.frozen && held && !this.locked && this.energy > 0) {
      this.frozen = true;
      event = 'freeze';
    }

    if (this.frozen) {
      this.sinceFreeze = 0;
      this.energy -= dt / this.settings.maxFreezeSeconds;
      if (this.energy <= 0) {
        this.energy = 0;
        this.frozen = false;
        this.locked = true;
        event = 'depleted';
      }
    } else {
      this.sinceFreeze += dt;
      if (this.sinceFreeze >= this.settings.passiveRegenDelay && this.energy < 1) {
        this.energy = Math.min(1, this.energy + this.settings.passiveRegenPerSecond * dt);
      }
    }
    return event;
  }

  /** Adds energy (fraction of the ring), capped at 100 %. */
  addEnergy(amount: number): void {
    this.energy = Math.min(1, this.energy + amount);
  }
}

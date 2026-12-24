import { CONFIG } from './GameConfig';

export interface ScoreSettings {
  perObstacle: number;
  perNearMiss: number;
  distanceUnit: number;
  maxMultiplier: number;
}

export function multiplierFor(streak: number, max: number = CONFIG.score.maxMultiplier): number {
  return Math.max(1, Math.min(max, streak));
}

/**
 * Score = distance points + mechanisms cleared + near-misses × precision streak.
 * The streak grows with consecutive near-misses and resets on a clean but
 * distant pass.
 */
export class ScoreSystem {
  score = 0;
  streak = 0;
  bestStreak = 0;
  cleared = 0;
  nearMisses = 0;
  private distancePoints = 0;
  private eventPoints = 0;

  constructor(private readonly settings: ScoreSettings = CONFIG.score) {}

  reset(): void {
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.cleared = 0;
    this.nearMisses = 0;
    this.distancePoints = 0;
    this.eventPoints = 0;
  }

  get multiplier(): number {
    return multiplierFor(this.streak, this.settings.maxMultiplier);
  }

  updateDistance(distance: number): void {
    this.distancePoints = Math.floor(Math.max(0, distance) / this.settings.distanceUnit);
    this.score = this.distancePoints + this.eventPoints;
  }

  /** Registers a cleared mechanism. Returns the points awarded and the multiplier applied. */
  registerObstacle(nearMiss: boolean): { points: number; multiplier: number } {
    this.cleared++;
    let points = this.settings.perObstacle;
    let multiplier = 1;
    if (nearMiss) {
      this.streak++;
      this.nearMisses++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      multiplier = multiplierFor(this.streak, this.settings.maxMultiplier);
      points += this.settings.perNearMiss * multiplier;
    } else {
      this.streak = 0;
    }
    this.eventPoints += points;
    this.score = this.distancePoints + this.eventPoints;
    return { points, multiplier };
  }
}

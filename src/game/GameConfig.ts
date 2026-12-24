/**
 * STILLPOINT — central tuning file.
 *
 * Every value a playtester may want to adjust lives here. Nothing else in the
 * code base hard-codes balance numbers.
 */

export const GAME_VERSION = '1.0.0';

/** Logical play area. Identical on every device: no advantage from a bigger screen. */
export const WORLD_WIDTH = 540;
export const WORLD_HEIGHT = 960;
/** The sphere's single, immutable vertical axis. */
export const CENTER_X = WORLD_WIDTH / 2;

export const CONFIG = {
  /** Fixed simulation step (seconds). 120 Hz keeps tunnelling far below any solid's thickness. */
  simStep: 1 / 120,
  /** Longest frame we try to catch up on (prevents the spiral of death after a hitch). */
  maxFrameTime: 0.1,

  time: {
    /** worldTimeScale while frozen. 0 = every mechanism fully stopped. */
    worldTimeScaleFrozen: 0,
    /** playerTimeScale while frozen. The sphere keeps crawling at 15 % speed. */
    playerTimeScaleFrozen: 0.15,
    /** Seconds of accumulated freeze provided by a full energy ring. */
    maxFreezeSeconds: 4,
    /** Fraction of the ring restored by a near-miss performed while time is flowing. */
    nearMissEnergy: 0.2,
    /**
     * Gentle trickle while time flows, so a run can never fall into a dead state.
     * Set to 0 for the strict rule set (energy only from near-misses).
     */
    passiveRegenPerSecond: 0.02,
    /** Seconds after releasing before the trickle starts. */
    passiveRegenDelay: 1.2,
  },

  player: {
    radius: 11,
    baseSpeed: 230,
    maxSpeed: 330,
    /** Distance (world units) over which speed eases from base to max. */
    speedRampDistance: 45000,
    /** Sphere's vertical position on screen (0 = top, 1 = bottom). */
    screenAnchor: 0.7,
  },

  nearMiss: {
    /** Max clearance (world units) between sphere edge and solid geometry to count as a near-miss. */
    threshold: 14,
  },

  score: {
    perObstacle: 10,
    perNearMiss: 25,
    /** One point every N world units travelled. */
    distanceUnit: 100,
    maxMultiplier: 8,
  },

  generation: {
    /** Empty runway before the first mechanism. */
    leadIn: 680,
    spacingEasy: 520,
    spacingHard: 330,
    restEveryMin: 7,
    restEveryMax: 10,
    restExtraMin: 260,
    restExtraMax: 420,
    /** Obstacles needed to reach full difficulty. */
    difficultyRamp: 52,
    /**
     * Worst-case freeze (seconds) the validator allows a mechanism to demand,
     * whatever the arrival phase. Eased early, tighter later.
     */
    budgetEasy: 1.8,
    budgetHard: 2.6,
    maxAttempts: 10,
    /** Keep mechanisms generated this far above the camera. */
    lookAhead: 1500,
    /** Remove mechanisms once they are this far below the screen. */
    cleanupBehind: 220,
  },

  validation: {
    /** Spatial resolution of the passage search (world units). */
    ds: 5,
    /** Extra clearance demanded by the validator so generated windows are never razor-thin. */
    safety: 1.5,
    bandSamples: 48,
    bandStep: 3,
  },

  visuals: {
    /** Palette interpolation time when entering / leaving STILLPOINT (seconds). */
    transitionTime: 0.16,
    waveDuration: 0.6,
    maxParticles: 200,
    trailLength: 240,
  },

  death: {
    /** Minimum time between impact and the next run (only once the control is released). */
    restartDelay: 0.3,
    /** Frozen frame right after the impact. */
    hitStop: 0.12,
  },
};

export type GameConfig = typeof CONFIG;

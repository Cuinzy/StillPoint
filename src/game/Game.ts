import { CENTER_X, CONFIG, WORLD_HEIGHT } from './GameConfig';
import type { GameMode, GameStateName, RunSummary } from './GameState';
import { TimeController, type TimeEvent } from './TimeController';
import { Player } from './Player';
import { Camera } from './Camera';
import { ScoreSystem } from './ScoreSystem';
import { NearMissSystem, type EncounterResult } from './NearMissSystem';
import { findCollision } from './CollisionSystem';
import { ObstacleGenerator } from './ObstacleGenerator';
import { computeBands } from './PassValidator';
import type { InputManager } from './InputManager';
import type { Obstacle } from '../obstacles/Obstacle';
import { RotatingRing } from '../obstacles/RotatingRing';
import { Iris } from '../obstacles/Iris';
import { Renderer, createRenderFrame } from '../rendering/Renderer';
import { ParticleSystem, ParticleClock, ParticleColor } from '../rendering/ParticleSystem';
import { VisualEffects } from '../rendering/VisualEffects';
import type { AudioEngine } from '../audio/AudioEngine';
import type { UIManager } from '../ui/UIManager';
import type { SaveStore } from '../utils/Storage';
import type { PlatformAdapter } from '../platform/PlatformAdapter';
import { clamp01, formatScore, lerp, TAU } from '../utils/MathUtils';
import { dailySeed, randomSeed, utcDateString } from '../utils/SeededRandom';

export interface GameDeps {
  canvas: HTMLCanvasElement;
  ui: UIManager;
  audio: AudioEngine;
  store: SaveStore;
  input: InputManager;
  platform: PlatformAdapter;
}

const SHOWCASE_Y = 432;
const BANNER_TIME = 2.8;

/**
 * Orchestrates the run: fixed-step simulation, state machine, rendering hand-off.
 *
 * Each fixed step: input → time controller → world clock → sphere → pose nearby
 * mechanisms → collision → near-miss → score. Rendering happens once per
 * display frame, interpolating the world clock and the sphere between steps.
 */
export class Game {
  state: GameStateName = 'title';
  mode: GameMode = 'endless';

  private readonly time = new TimeController();
  private readonly player = new Player();
  private readonly camera = new Camera();
  private readonly score = new ScoreSystem();
  private readonly nearMiss = new NearMissSystem();
  private readonly particles = new ParticleSystem(CONFIG.visuals.maxParticles);
  private readonly fx = new VisualEffects();
  private readonly renderer: Renderer;
  private readonly frame = createRenderFrame();
  private readonly encounters: EncounterResult[] = [];
  private readonly showcase: Obstacle[];
  private readonly ui: UIManager;
  private readonly audio: AudioEngine;
  private readonly store: SaveStore;
  private readonly input: InputManager;
  private readonly platform: PlatformAdapter;

  private generator: ObstacleGenerator | null = null;
  private obstacles: Obstacle[] = [];
  private worldTime = 0;
  private prevWorldTime = 0;
  private accumulator = 0;
  private lastTs = 0;
  private realTime = 0;
  private dyingTime = 0;
  private tickAcc = 0;
  private tickCount = 0;
  private pulseTimer = 0;
  private dropletTimer = 0;
  private recordTarget = 0;
  private recordBeaten = false;
  private banner: string | null = null;
  private bannerTime = 0;
  private hintAlpha = 0;
  private lastRun: RunSummary | null = null;
  private dateKey = utcDateString();
  private reducedMotion: boolean;

  constructor(deps: GameDeps) {
    this.ui = deps.ui;
    this.audio = deps.audio;
    this.store = deps.store;
    this.input = deps.input;
    this.platform = deps.platform;
    this.renderer = new Renderer(deps.canvas);

    const saved = this.store.data.reducedMotion;
    this.reducedMotion = saved ?? (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    this.applyReducedMotion();

    const ring = new RotatingRing({ radius: 136, thickness: 11, arcs: 3, arcSpan: 0.62, omega: 0.42, phase: 0.4 });
    const iris = new Iris({
      radius: 96, blades: 6, innerOpen: 78, innerClosed: 30, widthOpen: 0.17, widthClosed: 0.5,
      period: 4.2, blink: 0.16, turns: 1, phase: 0.1, rotPhase: Math.PI / 2 - Math.PI / 6,
    });
    this.showcase = [ring, iris];
    for (const ob of this.showcase) {
      ob.y = SHOWCASE_Y;
      computeBands(ob);
    }

    this.input.onPauseToggle = () => {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    };
    this.refreshMenu();
  }

  // ── Public controls ─────────────────────────────────────────────────────

  start(): void {
    requestAnimationFrame(this.loop);
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.renderer.resize(cssWidth, cssHeight, Math.min(globalThis.devicePixelRatio || 1, 2));
    this.draw();
  }

  startRun(mode: GameMode, afterCrash = false): void {
    this.mode = mode;
    this.dateKey = utcDateString();
    const seed = mode === 'daily' ? dailySeed(this.dateKey) : randomSeed();
    this.generator = new ObstacleGenerator(seed);
    this.obstacles = [];
    this.time.reset();
    this.player.reset();
    this.score.reset();
    this.fx.reset();
    this.particles.clear();
    this.worldTime = 0;
    this.prevWorldTime = 0;
    this.accumulator = 0;
    this.tickAcc = 0;
    this.pulseTimer = 0;
    this.recordBeaten = false;
    this.recordTarget = mode === 'daily' ? this.store.dailyBest(this.dateKey) : this.store.data.best;
    this.hintAlpha = 0;
    this.camera.follow(0);
    this.ensureObstacles(12);

    if (afterCrash && this.lastRun) {
      this.banner = `ANTERIOR ${formatScore(this.lastRun.score)}   ·   RÉCORD ${formatScore(this.lastRun.best)}`;
      this.bannerTime = BANNER_TIME;
    } else {
      this.banner = null;
      this.bannerTime = 0;
    }

    this.state = 'playing';
    this.input.captureKeys = true;
    this.ui.show('playing');
    this.ui.setFrozen(false);
    this.audio.setAmbient(true);
    this.platform.gameplayStart();
    if (!afterCrash) this.ui.announce(mode === 'daily' ? `Reto diario ${this.dateKey}` : 'Partida iniciada');
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.releaseAll();
    this.input.captureKeys = false;
    this.ui.setPauseInfo(this.score.score);
    this.ui.show('paused');
    this.audio.setAmbient(false);
    this.platform.gameplayStop();
  }

  /** Called when the tab or window loses focus. */
  autoPause(): void {
    this.input.releaseAll();
    if (this.state === 'playing') this.pause();
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.accumulator = 0;
    this.input.captureKeys = true;
    this.ui.show('playing');
    this.audio.setAmbient(true);
    this.platform.gameplayStart();
  }

  restart(): void {
    this.startRun(this.mode);
  }

  toMenu(): void {
    this.state = 'title';
    this.generator = null;
    this.obstacles = [];
    this.time.reset();
    this.fx.reset();
    this.particles.clear();
    this.input.releaseAll();
    this.input.captureKeys = false;
    this.ui.setFrozen(false);
    this.audio.setAmbient(false);
    this.platform.gameplayStop();
    this.refreshMenu();
    this.ui.show('title');
  }

  toggleReducedMotion(): void {
    this.reducedMotion = !this.reducedMotion;
    this.store.data.reducedMotion = this.reducedMotion;
    this.store.save();
    this.applyReducedMotion();
  }

  refreshMenu(): void {
    const [y, m, d] = utcDateString().split('-');
    this.ui.setRecords(this.store.data.best, this.store.data.bestStreak, `${d}.${m}.${y}`, this.store.dailyBest(utcDateString()));
  }

  private applyReducedMotion(): void {
    this.fx.reducedMotion = this.reducedMotion;
    this.frame.reducedMotion = this.reducedMotion;
    this.ui.setReducedMotion(this.reducedMotion);
  }

  // ── Loop ────────────────────────────────────────────────────────────────

  private readonly loop = (ts: number): void => {
    requestAnimationFrame(this.loop);
    const dt = this.lastTs ? Math.min((ts - this.lastTs) / 1000, CONFIG.maxFrameTime) : 0;
    this.lastTs = ts;
    this.realTime += dt;
    switch (this.state) {
      case 'playing': this.updatePlaying(dt); break;
      case 'dying': this.updateDying(dt); break;
      case 'title': this.fx.update(dt, false); break;
      case 'paused': break;
    }
    this.draw();
  };

  private updatePlaying(dt: number): void {
    const step = CONFIG.simStep;
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= step && steps < 16) {
      this.accumulator -= step;
      steps++;
      this.stepSim(step);
      if (this.state !== 'playing') {
        this.accumulator = 0;
        break;
      }
    }
    if (this.state !== 'playing') return;
    this.fx.update(dt, this.time.frozen);
    this.particles.update(dt, this.time.worldTimeScale, this.time.playerTimeScale);
    this.ensureObstacles(1);
    this.cleanupObstacles();
    this.ui.setFrozen(this.fx.freezeVisual > 0.5);
    if (this.bannerTime > 0) this.bannerTime -= dt;
    this.updateHint(dt);
  }

  private stepSim(dt: number): void {
    const p = this.player;
    const event = this.time.update(this.input.held, dt);
    if (event) this.onTimeEvent(event);

    this.prevWorldTime = this.worldTime;
    this.worldTime += dt * this.time.worldTimeScale;
    p.step(dt, this.time.playerTimeScale);
    this.camera.follow(p.y);

    const obstacles = this.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (p.y > ob.nearBottom + 40 || p.y < ob.nearTop - 40) continue;
      ob.setTime(this.worldTime);
    }

    if (findCollision(obstacles, p.x, p.y, p.radius)) {
      this.crash();
      return;
    }

    this.encounters.length = 0;
    this.nearMiss.update(obstacles, p.x, p.y, p.radius, this.time.frozen, this.encounters);
    for (const e of this.encounters) this.onEncounter(e);
    this.score.updateDistance(p.distance);

    // The running world ticks like an escapement; STILLPOINT silences it.
    this.tickAcc += dt * this.time.worldTimeScale;
    if (this.tickAcc >= 0.5) {
      this.tickAcc -= 0.5;
      this.audio.tick(this.tickCount++ % 2 === 0);
    }
    if (this.time.frozen) {
      this.pulseTimer -= dt;
      if (this.pulseTimer <= 0) {
        this.audio.pulse(this.time.energy);
        this.pulseTimer = lerp(0.2, 0.62, this.time.energy);
      }
    }

    if (!this.recordBeaten && this.recordTarget > 0 && this.score.score > this.recordTarget) {
      this.recordBeaten = true;
      this.fx.celebrateRecord();
      this.audio.record();
      this.platform.happyTime();
    }

    if (!this.time.frozen && !this.reducedMotion) {
      this.dropletTimer -= dt;
      if (this.dropletTimer <= 0) {
        this.dropletTimer = 0.18 + Math.random() * 0.4;
        this.particles.spawn(p.x + (Math.random() - 0.5) * 6, p.y + p.radius + 4, (Math.random() - 0.5) * 14, 30 + Math.random() * 30, 0.7, 1.6 + Math.random() * 1.4, ParticleColor.Ink, ParticleClock.Player, 3);
      }
    }
  }

  private onTimeEvent(event: TimeEvent): void {
    const p = this.player;
    if (event === 'freeze') {
      this.audio.freeze();
      this.fx.wave(p.x, p.y);
      p.beginFreeze();
      this.pulseTimer = 0.14;
    } else if (event === 'release') {
      this.audio.release();
      p.endFreeze();
    } else if (event === 'depleted') {
      this.audio.release();
      p.endFreeze();
      this.fx.wave(p.x, p.y, true);
    }
  }

  private onEncounter(e: EncounterResult): void {
    const p = this.player;
    const result = this.score.registerObstacle(e.nearMiss);
    if (e.nearMiss) {
      this.audio.nearMiss(this.score.streak);
      this.fx.flash(p.x, p.y);
      this.fx.popup(p.x + 34, p.y - 2, `×${result.multiplier}`);
      if (e.flowing) this.time.addEnergy(CONFIG.time.nearMissEnergy);
      const count = this.reducedMotion ? 4 : 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + Math.random() * 0.4;
        const sp = 60 + Math.random() * 90;
        this.particles.spawn(p.x + Math.cos(a) * 12, p.y + Math.sin(a) * 12, Math.cos(a) * sp, Math.sin(a) * sp + 20, 0.5 + Math.random() * 0.3, 2 + Math.random() * 2, i % 3 === 0 ? ParticleColor.BrassLight : ParticleColor.Brass, ParticleClock.Real, 4);
      }
    }
    // Clearing the teaching gate (or any freeze through a mechanism) means the control is learnt.
    if ((e.usedFreeze || e.obstacle.teaching) && !this.store.data.hintDone) {
      this.store.data.hintDone = true;
      this.store.save();
    }
  }

  private crash(): void {
    const p = this.player;
    this.state = 'dying';
    this.dyingTime = 0;
    this.prevWorldTime = this.worldTime;
    p.prevY = p.y;
    p.endFreeze();
    this.audio.collision();
    this.audio.setAmbient(false);
    const count = this.reducedMotion ? 6 : 16;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = 50 + Math.random() * 160;
      const color = i % 4 === 0 ? ParticleColor.Accent : i % 2 === 0 ? ParticleColor.Brass : ParticleColor.Ink;
      this.particles.spawn(p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp, 0.6 + Math.random() * 0.4, 2.5 + Math.random() * 3, color, ParticleClock.Real, 3.5);
    }
    const result = this.store.recordRun(this.score.score, this.score.bestStreak, this.mode === 'daily' ? this.dateKey : null);
    this.lastRun = {
      score: this.score.score,
      best: this.mode === 'daily' ? this.store.dailyBest(this.dateKey) : this.store.data.best,
      newBest: this.mode === 'daily' ? result.daily : result.best,
      streak: this.score.bestStreak,
    };
    this.platform.gameplayStop();
    this.ui.announce(`Impacto. ${this.score.score} puntos.`);
  }

  private updateDying(dt: number): void {
    this.dyingTime += dt;
    if (this.dyingTime > CONFIG.death.hitStop) {
      this.fx.update(dt, false);
      this.particles.update(dt, 1, 1);
      this.ui.setFrozen(this.fx.freezeVisual > 0.5);
    }
    if (this.dyingTime >= CONFIG.death.restartDelay && !this.input.held) {
      this.startRun(this.mode, true);
    }
  }

  private updateHint(dt: number): void {
    let target = 0;
    if (!this.store.data.hintDone && !this.time.frozen) {
      for (const ob of this.obstacles) {
        if (!ob.teaching || ob.resolved) continue;
        const dist = this.player.y - ob.hitBottom;
        if (dist < 340 && dist > -30) target = 1;
      }
    }
    const rate = dt / 0.2;
    this.hintAlpha = target > this.hintAlpha ? Math.min(target, this.hintAlpha + rate) : Math.max(target, this.hintAlpha - rate * 2);
  }

  private ensureObstacles(maxNew: number): void {
    if (!this.generator) return;
    const needTop = this.camera.top - CONFIG.generation.lookAhead;
    for (let n = 0; n < maxNew; n++) {
      const last = this.obstacles[this.obstacles.length - 1];
      if (last && last.nearTop < needTop) break;
      this.obstacles.push(this.generator.next());
    }
  }

  private cleanupObstacles(): void {
    const limit = this.camera.bottom + CONFIG.generation.cleanupBehind;
    let remove = 0;
    while (remove < this.obstacles.length && this.obstacles[remove].nearTop > limit && this.obstacles[remove].resolved) remove++;
    if (remove > 0) this.obstacles.splice(0, remove);
    const milestones = this.generator?.milestones;
    if (milestones) while (milestones.length && milestones[0].y > limit) milestones.shift();
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  private draw(): void {
    const f = this.frame;
    f.realTime = this.realTime;
    if (this.state === 'title') {
      const camTop = -this.realTime * (this.reducedMotion ? 4 : 14);
      const targetY = camTop + SHOWCASE_Y;
      for (const ob of this.showcase) ob.translate(targetY - ob.y);
      f.scene = 'title';
      f.camTop = camTop;
      f.worldTime = this.realTime * (this.reducedMotion ? 0.3 : 0.8);
      f.playerX = CENTER_X;
      f.playerY = targetY;
      f.energy = 1;
      f.locked = false;
      f.frozen = false;
      f.alive = true;
      f.obstacles = this.showcase;
      f.milestones = [];
      f.spans = [];
      f.hint = null;
      f.banner = null;
      f.modeLabel = null;
    } else {
      const alpha = this.state === 'playing' ? this.accumulator / CONFIG.simStep : 0;
      const p = this.player;
      const py = p.prevY + (p.y - p.prevY) * alpha;
      f.scene = 'play';
      f.worldTime = this.prevWorldTime + (this.worldTime - this.prevWorldTime) * alpha;
      f.playerX = p.x;
      f.playerY = py;
      f.camTop = py - WORLD_HEIGHT * CONFIG.player.screenAnchor;
      f.energy = this.time.energy;
      f.locked = this.time.locked;
      f.frozen = this.time.frozen;
      f.alive = this.state !== 'dying' || this.dyingTime < CONFIG.death.hitStop;
      f.trailAlpha = this.state === 'dying' ? 1 - clamp01((this.dyingTime - CONFIG.death.hitStop) / 0.2) : 1;
      f.obstacles = this.obstacles;
      f.milestones = this.generator?.milestones ?? [];
      f.spans = p.spans;
      f.score = this.score.score;
      f.streak = this.score.streak;
      f.multiplier = this.score.multiplier;
      f.modeLabel = this.mode === 'daily' ? `RETO ${this.dateKey}` : null;
      f.banner = this.banner;
      f.bannerAlpha = this.bannerTime > 0 ? clamp01(this.bannerTime / 0.6) * clamp01((BANNER_TIME - this.bannerTime) / 0.25) : 0;
      f.hint = this.hintAlpha > 0 ? 'MANTÉN PULSADO' : null;
      f.hintAlpha = this.hintAlpha;
    }
    this.renderer.render(f, this.fx, this.particles);
  }
}

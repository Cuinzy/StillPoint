import { CENTER_X, CONFIG, WORLD_HEIGHT, WORLD_WIDTH } from '../game/GameConfig';
import type { FreezeSpan } from '../game/Player';
import type { Milestone } from '../game/ObstacleGenerator';
import type { Obstacle } from '../obstacles/Obstacle';
import { isBlocked } from '../game/CollisionSystem';
import { TAU, clamp01, formatScore, fract } from '../utils/MathUtils';
import { ObstacleRenderer } from './ObstacleRenderer';
import { paletteAt, type Palette } from './Palette';
import type { ParticleSystem } from './ParticleSystem';
import type { VisualEffects } from './VisualEffects';

export const FONT_MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", "Roboto Mono", Menlo, Consolas, monospace';

/** Everything the renderer needs for one frame. One instance is reused (no per-frame allocation). */
export interface RenderFrame {
  scene: 'title' | 'play';
  camTop: number;
  worldTime: number;
  realTime: number;
  playerX: number;
  playerY: number;
  radius: number;
  energy: number;
  locked: boolean;
  frozen: boolean;
  alive: boolean;
  trailAlpha: number;
  obstacles: Obstacle[];
  milestones: Milestone[];
  spans: FreezeSpan[];
  score: number;
  streak: number;
  multiplier: number;
  modeLabel: string | null;
  banner: string | null;
  bannerAlpha: number;
  hint: string | null;
  hintAlpha: number;
  reducedMotion: boolean;
}

export function createRenderFrame(): RenderFrame {
  return {
    scene: 'title', camTop: 0, worldTime: 0, realTime: 0, playerX: CENTER_X, playerY: 0,
    radius: CONFIG.player.radius, energy: 1, locked: false, frozen: false, alive: true, trailAlpha: 1,
    obstacles: [], milestones: [], spans: [], score: 0, streak: 0, multiplier: 1, modeLabel: null,
    banner: null, bannerAlpha: 0, hint: null, hintAlpha: 0, reducedMotion: false,
  };
}

const DIAL_TICKS = 48;
const DIAL_COS = new Float32Array(DIAL_TICKS);
const DIAL_SIN = new Float32Array(DIAL_TICKS);
for (let i = 0; i < DIAL_TICKS; i++) {
  const a = -Math.PI / 2 + (i / DIAL_TICKS) * TAU;
  DIAL_COS[i] = Math.cos(a);
  DIAL_SIN[i] = Math.sin(a);
}

const DUST = 26;
const DUST_X = new Float32Array(DUST);
const DUST_Y = new Float32Array(DUST);
const DUST_S = new Float32Array(DUST);
for (let i = 0; i < DUST; i++) {
  DUST_X[i] = fract(Math.sin(i * 12.9898) * 43758.5453) * WORLD_WIDTH;
  DUST_Y[i] = fract(Math.sin(i * 78.233) * 12345.678) * WORLD_HEIGHT;
  DUST_S[i] = 1 + fract(Math.sin(i * 3.7) * 999.1) * 1.4;
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in c) c.letterSpacing = `${px}px`;
}

/** Procedural paper grain, generated once per tone. */
function makeGrain(light: boolean): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  const img = g.createImageData(size, size);
  let seed = light ? 7 : 3;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tone = light ? 255 : 30;
  for (let i = 0; i < size * size; i++) {
    const v = rand();
    img.data[i * 4] = tone;
    img.data[i * 4 + 1] = tone;
    img.data[i * 4 + 2] = tone;
    img.data[i * 4 + 3] = v > 0.985 ? 60 : v > 0.9 ? 22 : Math.floor(v * 10);
  }
  g.putImageData(img, 0, 0);
  // A few paper fibres.
  g.strokeStyle = light ? 'rgba(255,255,255,0.10)' : 'rgba(30,30,30,0.07)';
  g.lineWidth = 0.6;
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * TAU;
    const l = 4 + rand() * 10;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  private readonly obstacleRenderer = new ObstacleRenderer();
  private grainDark: HTMLCanvasElement | null = null;
  private grainLight: HTMLCanvasElement | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.grainDark = makeGrain(false);
    this.grainLight = makeGrain(true);
  }

  /** cssWidth/cssHeight: on-screen size of the play area. */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
  }

  get scale(): number {
    return this.canvas.width / WORLD_WIDTH;
  }

  render(frame: RenderFrame, fx: VisualEffects, particles: ParticleSystem): void {
    const ctx = this.ctx;
    const pal = paletteAt(fx.freezeVisual);
    const s = this.canvas.width / WORLD_WIDTH;
    ctx.setTransform(s, 0, 0, this.canvas.height / WORLD_HEIGHT, 0, 0);
    ctx.imageSmoothingEnabled = true;

    this.drawBackground(ctx, pal, frame, fx.freezeVisual);

    ctx.save();
    ctx.translate(0, -frame.camTop);
    this.drawMilestones(ctx, pal, frame);
    for (const ob of frame.obstacles) {
      if (ob.nearBottom + 260 < frame.camTop || ob.nearTop - 420 > frame.camTop + WORLD_HEIGHT) continue;
      ob.setTime(frame.worldTime);
      this.obstacleRenderer.draw(ctx, ob, pal);
    }
    if (frame.scene === 'play') {
      this.drawTrail(ctx, pal, frame);
      if (fx.freezeVisual > 0.01) this.drawTrajectory(ctx, pal, frame, fx.freezeVisual);
    }
    if (frame.alive) this.drawPlayer(ctx, pal, frame, fx.freezeVisual);
    particles.draw(ctx, pal);
    fx.drawWorld(ctx, pal, FONT_MONO);
    ctx.restore();

    this.drawFrameMarks(ctx, pal);
    if (frame.scene === 'play') this.drawHud(ctx, pal, frame, fx);
  }

  // ── Background ───────────────────────────────────────────────────────────

  private drawBackground(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame, f: number): void {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Paper grain (world-anchored, scrolls with the mechanisms).
    const offset = -((frame.camTop % 256) + 256) % 256;
    if (this.grainDark && f < 0.99) this.tile(ctx, this.grainDark, offset, 1 - f);
    if (this.grainLight && f > 0.01) this.tile(ctx, this.grainLight, offset, f * 0.8);

    const top = frame.camTop;
    // Architectural grid aligned on the sphere's axis.
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.grid;
    ctx.beginPath();
    for (let x = CENTER_X % 40; x <= WORLD_WIDTH; x += 40) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, WORLD_HEIGHT);
    }
    const first = Math.floor(top / 40) * 40;
    for (let y = first; y < top + WORLD_HEIGHT + 40; y += 40) {
      const sy = y - top;
      ctx.moveTo(0, sy + 0.5);
      ctx.lineTo(WORLD_WIDTH, sy + 0.5);
    }
    ctx.stroke();

    ctx.strokeStyle = pal.gridMajor;
    ctx.beginPath();
    for (let x = CENTER_X % 200; x <= WORLD_WIDTH; x += 200) {
      if (Math.abs(x - CENTER_X) < 1) continue;
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, WORLD_HEIGHT);
    }
    const firstMajor = Math.floor(top / 200) * 200;
    for (let y = firstMajor; y < top + WORLD_HEIGHT + 200; y += 200) {
      const sy = y - top;
      ctx.moveTo(0, sy + 0.5);
      ctx.lineTo(WORLD_WIDTH, sy + 0.5);
    }
    ctx.stroke();

    // The axis itself: a fine dash-dot line, as on an engineering drawing.
    ctx.setLineDash([14, 4, 2, 4]);
    ctx.lineDashOffset = top % 24;
    ctx.beginPath();
    ctx.moveTo(CENTER_X + 0.5, 0);
    ctx.lineTo(CENTER_X + 0.5, WORLD_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    // Rulers in both margins: a tick every 20 units, a figure every 1000.
    ctx.strokeStyle = pal.detail;
    ctx.beginPath();
    const firstTick = Math.floor(top / 20) * 20;
    for (let y = firstTick; y < top + WORLD_HEIGHT + 20; y += 20) {
      const sy = y - top + 0.5;
      const len = y % 200 === 0 ? 10 : y % 100 === 0 ? 7 : 3;
      ctx.moveTo(0, sy);
      ctx.lineTo(len, sy);
      ctx.moveTo(WORLD_WIDTH, sy);
      ctx.lineTo(WORLD_WIDTH - len, sy);
    }
    ctx.stroke();
    ctx.fillStyle = pal.textDim;
    ctx.font = `9px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const firstLabel = Math.floor(top / 1000) * 1000;
    for (let y = firstLabel; y < top + WORLD_HEIGHT + 1000; y += 1000) {
      if (y > 0) continue;
      ctx.fillText(String(Math.round(-y / 100)).padStart(3, '0'), 14, y - top);
    }

    // Dust motes drift on the world clock and hang still in STILLPOINT.
    ctx.fillStyle = pal.detail;
    const wt = frame.worldTime;
    for (let i = 0; i < DUST; i++) {
      const wy = DUST_Y[i] + Math.cos(wt * 0.27 + i * 1.7) * 9;
      const sy = ((((wy - top * 0.6) % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT);
      const sx = DUST_X[i] + Math.sin(wt * 0.4 + i) * 12;
      ctx.globalAlpha = 0.28 + 0.2 * Math.sin(i * 2.1);
      ctx.fillRect(sx, sy, DUST_S[i], DUST_S[i]);
    }
    ctx.globalAlpha = 1;
  }

  private tile(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, offset: number, alpha: number): void {
    ctx.globalAlpha = alpha;
    for (let y = offset; y < WORLD_HEIGHT; y += 256) {
      for (let x = 0; x < WORLD_WIDTH; x += 256) ctx.drawImage(img, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawMilestones(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame): void {
    ctx.font = `10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setSpacing(ctx, 2);
    for (const m of frame.milestones) {
      if (m.y < frame.camTop - 20 || m.y > frame.camTop + WORLD_HEIGHT + 20) continue;
      ctx.strokeStyle = pal.detailSoft;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(30, m.y + 0.5);
      ctx.lineTo(CENTER_X - 46, m.y + 0.5);
      ctx.moveTo(CENTER_X + 46, m.y + 0.5);
      ctx.lineTo(WORLD_WIDTH - 30, m.y + 0.5);
      ctx.stroke();
      ctx.fillStyle = pal.textDim;
      ctx.fillText(String(Math.round(m.distance / 100)).padStart(3, '0'), CENTER_X, m.y);
    }
    setSpacing(ctx, 0);
  }

  // ── Sphere ───────────────────────────────────────────────────────────────

  private drawTrail(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame): void {
    if (frame.trailAlpha <= 0) return;
    const segs = 24;
    const seg = CONFIG.visuals.trailLength / segs;
    const x = frame.playerX;
    const y0 = frame.playerY + frame.radius * 0.4;
    const spans = frame.spans;
    for (let k = 0; k < segs; k++) {
      const a = y0 + k * seg;
      const t = k / segs;
      const alpha = (1 - t) * (1 - t) * 0.8 * frame.trailAlpha;
      if (alpha < 0.02) break;
      const mid = a + seg / 2;
      let frozen = false;
      for (let i = spans.length - 1; i >= 0; i--) {
        if (mid <= spans[i].start && mid >= spans[i].end) { frozen = true; break; }
      }
      ctx.globalAlpha = alpha;
      if (frozen) {
        // Frozen stretches leave a dotted brass record instead of ink.
        ctx.fillStyle = pal.brass;
        for (let d = 0; d < seg; d += 5) ctx.fillRect(x - 1, a + d, 2, 2);
      } else {
        const w = frame.radius * 1.15 * (1 - t) + 0.8;
        ctx.fillStyle = pal.ink;
        ctx.fillRect(x - w / 2, a, w, seg + 0.6);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawTrajectory(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame, f: number): void {
    const x = frame.playerX;
    const r = frame.radius;
    const start = frame.playerY - r - 18;
    const end = frame.camTop + 12;
    let blockedSeen = false;
    ctx.lineWidth = 1.5;
    for (let y = start, k = 0; y > end; y -= 16, k++) {
      const fade = 1 - (start - y) / (start - end);
      const blocked = isBlocked(frame.obstacles, x, y, r);
      const alpha = f * fade * (blockedSeen ? 0.35 : 0.9);
      ctx.globalAlpha = alpha;
      if (blocked) {
        // A cross, not just a colour change.
        ctx.strokeStyle = pal.accent;
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 4);
        ctx.lineTo(x + 4, y + 4);
        ctx.moveTo(x + 4, y - 4);
        ctx.lineTo(x - 4, y + 4);
        ctx.stroke();
        blockedSeen = true;
      } else {
        ctx.fillStyle = pal.brassLight;
        const size = k % 4 === 0 ? 3 : 2;
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame, f: number): void {
    const x = frame.playerX;
    const y = frame.playerY;
    const r = frame.radius;

    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 5, r, r * 0.92, 0, 0, TAU);
    ctx.fill();

    const grad = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.1, x, y, r);
    grad.addColorStop(0, pal.brassLight);
    grad.addColorStop(0.55, pal.brass);
    grad.addColorStop(1, pal.brassDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = pal.brassDark;
    ctx.lineWidth = 1;
    ctx.stroke();
    // Engraved equator.
    ctx.strokeStyle = pal.brassDark;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.98, r * 0.32, 0, 0, Math.PI);
    ctx.stroke();
    ctx.globalAlpha = 1;

    this.drawDial(ctx, pal, x, y, frame.energy, frame.locked, f, frame.realTime);
  }

  /** Energy reserve as a watch dial: 48 ticks, read clockwise from twelve o'clock. */
  drawDial(ctx: CanvasRenderingContext2D, pal: Palette, x: number, y: number, energy: number, locked: boolean, f: number, time: number): void {
    const lit = Math.round(clamp01(energy) * DIAL_TICKS);
    const r0 = 19;
    const extra = f * 2;
    ctx.lineWidth = 1.4 + f * 0.6;
    ctx.lineCap = 'butt';

    ctx.strokeStyle = locked ? pal.accent : pal.dialOff;
    if (locked) ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 10);
    ctx.beginPath();
    for (let i = lit; i < DIAL_TICKS; i++) {
      const len = i % 12 === 0 ? 6 : i % 4 === 0 ? 4 : 2.5;
      ctx.moveTo(x + DIAL_COS[i] * r0, y + DIAL_SIN[i] * r0);
      ctx.lineTo(x + DIAL_COS[i] * (r0 + len), y + DIAL_SIN[i] * (r0 + len));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = f > 0.5 ? pal.brassLight : pal.ink;
    ctx.beginPath();
    for (let i = 0; i < lit; i++) {
      const len = (i % 12 === 0 ? 6 : i % 4 === 0 ? 4 : 2.5) + extra;
      ctx.moveTo(x + DIAL_COS[i] * r0, y + DIAL_SIN[i] * r0);
      ctx.lineTo(x + DIAL_COS[i] * (r0 + len), y + DIAL_SIN[i] * (r0 + len));
    }
    ctx.stroke();

    if (lit > 0 && lit < DIAL_TICKS) {
      // Small terracotta index at the current reserve.
      const i = lit - 1;
      const c = DIAL_COS[i];
      const s = DIAL_SIN[i];
      const tip = r0 + 9 + extra;
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(x + c * (r0 + 6.5 + extra), y + s * (r0 + 6.5 + extra));
      ctx.lineTo(x + c * tip - s * 2.6, y + s * tip + c * 2.6);
      ctx.lineTo(x + c * tip + s * 2.6, y + s * tip - c * 2.6);
      ctx.closePath();
      ctx.fill();
    }
    if (f > 0.01) {
      ctx.strokeStyle = pal.brass;
      ctx.globalAlpha = f * 0.8;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r0 + 12, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ── Screen space ─────────────────────────────────────────────────────────

  private drawFrameMarks(ctx: CanvasRenderingContext2D, pal: Palette): void {
    ctx.strokeStyle = pal.detail;
    ctx.lineWidth = 1;
    const m = 16;
    const l = 12;
    ctx.beginPath();
    ctx.moveTo(m, m + l); ctx.lineTo(m, m); ctx.lineTo(m + l, m);
    ctx.moveTo(WORLD_WIDTH - m - l, m); ctx.lineTo(WORLD_WIDTH - m, m); ctx.lineTo(WORLD_WIDTH - m, m + l);
    ctx.moveTo(m, WORLD_HEIGHT - m - l); ctx.lineTo(m, WORLD_HEIGHT - m); ctx.lineTo(m + l, WORLD_HEIGHT - m);
    ctx.moveTo(WORLD_WIDTH - m - l, WORLD_HEIGHT - m); ctx.lineTo(WORLD_WIDTH - m, WORLD_HEIGHT - m); ctx.lineTo(WORLD_WIDTH - m, WORLD_HEIGHT - m - l);
    ctx.stroke();
  }

  private drawHud(ctx: CanvasRenderingContext2D, pal: Palette, frame: RenderFrame, fx: VisualEffects): void {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = `500 30px ${FONT_MONO}`;
    ctx.fillText(formatScore(frame.score), 30, 64);

    if (frame.streak >= 2) {
      ctx.fillStyle = pal.accent;
      ctx.font = `600 15px ${FONT_MONO}`;
      ctx.fillText(`×${frame.multiplier}`, 31, 88);
    }

    if (fx.recordTime >= 0) {
      const t = fx.recordTime;
      const a = t < 0.2 ? t / 0.2 : t > 2.0 ? 1 - (t - 2.0) / 0.6 : 1;
      ctx.globalAlpha = clamp01(a);
      ctx.fillStyle = pal.brassDark;
      ctx.font = `600 10px ${FONT_MONO}`;
      setSpacing(ctx, 3);
      ctx.fillText('NUEVO RÉCORD', 31, frame.streak >= 2 ? 108 : 88);
      setSpacing(ctx, 0);
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 1;
      const w = 110 * Math.min(1, t / 0.5);
      const ly = frame.streak >= 2 ? 114 : 94;
      ctx.beginPath();
      ctx.moveTo(31, ly);
      ctx.lineTo(31 + w, ly);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = 'center';
    if (frame.modeLabel) {
      ctx.fillStyle = pal.textDim;
      ctx.font = `10px ${FONT_MONO}`;
      setSpacing(ctx, 3);
      ctx.fillText(frame.modeLabel, CENTER_X, 42);
      setSpacing(ctx, 0);
    }

    if (frame.banner && frame.bannerAlpha > 0) {
      ctx.globalAlpha = frame.bannerAlpha;
      ctx.fillStyle = pal.textDim;
      ctx.font = `11px ${FONT_MONO}`;
      setSpacing(ctx, 2);
      ctx.fillText(frame.banner, CENTER_X, 140);
      setSpacing(ctx, 0);
      ctx.globalAlpha = 1;
    }

    if (frame.hint && frame.hintAlpha > 0) {
      const y = frame.playerY - frame.camTop;
      const x = frame.playerX - 46;
      ctx.globalAlpha = frame.hintAlpha;
      ctx.strokeStyle = pal.detail;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 22, y);
      ctx.stroke();
      const pulseR = frame.reducedMotion ? 5 : 4 + 2 * (0.5 + 0.5 * Math.sin(frame.realTime * 5));
      ctx.beginPath();
      ctx.arc(x - 34, y, pulseR + 3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x - 34, y, 3, 0, TAU);
      ctx.fill();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.text;
      ctx.font = `600 11px ${FONT_MONO}`;
      setSpacing(ctx, 2.5);
      ctx.fillText(frame.hint, x - 50, y);
      setSpacing(ctx, 0);
      ctx.globalAlpha = 1;
      ctx.textBaseline = 'alphabetic';
    }
  }
}

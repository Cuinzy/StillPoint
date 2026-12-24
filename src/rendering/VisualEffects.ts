import { CONFIG } from '../game/GameConfig';
import { clamp01, easeOutCubic } from '../utils/MathUtils';
import type { Palette } from './Palette';

interface Wave {
  active: boolean;
  x: number;
  y: number;
  t: number;
  inward: boolean;
}

interface Flash {
  active: boolean;
  x: number;
  y: number;
  t: number;
}

interface Popup {
  active: boolean;
  x: number;
  y: number;
  t: number;
  text: string;
}

const WAVES = 3;
const FLASHES = 4;
const POPUPS = 4;
const FLASH_TIME = 0.32;
const POPUP_TIME = 0.85;

/**
 * Short-lived, purely aesthetic effects. They never touch gameplay state:
 * the freeze wave neither destroys nor changes any collision.
 * Pools are allocated once.
 */
export class VisualEffects {
  /** Interpolated STILLPOINT amount for the palette (0..1). */
  freezeVisual = 0;
  reducedMotion = false;
  recordTime = -1;
  private readonly waves: Wave[] = [];
  private readonly flashes: Flash[] = [];
  private readonly popups: Popup[] = [];

  constructor() {
    for (let i = 0; i < WAVES; i++) this.waves.push({ active: false, x: 0, y: 0, t: 0, inward: false });
    for (let i = 0; i < FLASHES; i++) this.flashes.push({ active: false, x: 0, y: 0, t: 0 });
    for (let i = 0; i < POPUPS; i++) this.popups.push({ active: false, x: 0, y: 0, t: 0, text: '' });
  }

  reset(): void {
    this.freezeVisual = 0;
    this.recordTime = -1;
    for (const w of this.waves) w.active = false;
    for (const f of this.flashes) f.active = false;
    for (const p of this.popups) p.active = false;
  }

  update(dt: number, frozen: boolean): void {
    const target = frozen ? 1 : 0;
    const rate = dt / (this.reducedMotion ? CONFIG.visuals.transitionTime * 0.5 : CONFIG.visuals.transitionTime);
    if (this.freezeVisual < target) this.freezeVisual = Math.min(target, this.freezeVisual + rate);
    else if (this.freezeVisual > target) this.freezeVisual = Math.max(target, this.freezeVisual - rate);

    for (const w of this.waves) if (w.active && (w.t += dt) > CONFIG.visuals.waveDuration) w.active = false;
    for (const f of this.flashes) if (f.active && (f.t += dt) > FLASH_TIME) f.active = false;
    for (const p of this.popups) if (p.active && (p.t += dt) > POPUP_TIME) p.active = false;
    if (this.recordTime >= 0) {
      this.recordTime += dt;
      if (this.recordTime > 2.6) this.recordTime = -1;
    }
  }

  wave(x: number, y: number, inward = false): void {
    if (this.reducedMotion) return;
    const w = this.waves.find((v) => !v.active) ?? this.waves[0];
    w.active = true;
    w.x = x;
    w.y = y;
    w.t = 0;
    w.inward = inward;
  }

  flash(x: number, y: number): void {
    const f = this.flashes.find((v) => !v.active) ?? this.flashes[0];
    f.active = true;
    f.x = x;
    f.y = y;
    f.t = 0;
  }

  popup(x: number, y: number, text: string): void {
    const p = this.popups.find((v) => !v.active) ?? this.popups[0];
    p.active = true;
    p.x = x;
    p.y = y;
    p.t = 0;
    p.text = text;
  }

  celebrateRecord(): void {
    this.recordTime = 0;
  }

  /** World-space effects (call with the camera transform applied). */
  drawWorld(ctx: CanvasRenderingContext2D, pal: Palette, monoFont: string): void {
    ctx.lineWidth = 1.5;
    for (const w of this.waves) {
      if (!w.active) continue;
      const t = w.t / CONFIG.visuals.waveDuration;
      const e = easeOutCubic(t);
      const r = w.inward ? 300 * (1 - e) + 14 : 14 + 300 * e;
      ctx.strokeStyle = w.inward ? pal.detail : pal.brassLight;
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
      ctx.stroke();
      if (!w.inward && t > 0.1) {
        ctx.globalAlpha = (1 - t) * 0.25;
        ctx.beginPath();
        ctx.arc(w.x, w.y, Math.max(14, r - 26), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    for (const f of this.flashes) {
      if (!f.active) continue;
      const t = f.t / FLASH_TIME;
      const r = 14 + 22 * easeOutCubic(t);
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = pal.brass;
      ctx.lineWidth = 2 * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.stroke();
      // Four short calibration rays.
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(f.x + c * (r + 3), f.y + s * (r + 3));
        ctx.lineTo(f.x + c * (r + 9), f.y + s * (r + 9));
      }
      ctx.stroke();
    }

    ctx.font = `600 13px ${monoFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const p of this.popups) {
      if (!p.active) continue;
      const t = p.t / POPUP_TIME;
      ctx.globalAlpha = t < 0.15 ? t / 0.15 : 1 - clamp01((t - 0.55) / 0.45);
      ctx.fillStyle = pal.accent;
      ctx.fillText(p.text, p.x, p.y - (this.reducedMotion ? 0 : 12 * easeOutCubic(t)));
    }
    ctx.globalAlpha = 1;
  }
}

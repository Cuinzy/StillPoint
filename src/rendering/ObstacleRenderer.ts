import { CENTER_X, WORLD_WIDTH } from '../game/GameConfig';
import { TAU } from '../utils/MathUtils';
import type { Obstacle } from '../obstacles/Obstacle';
import { SlidingGate } from '../obstacles/SlidingGate';
import type { Pendulum } from '../obstacles/Pendulum';
import type { RotatingRing } from '../obstacles/RotatingRing';
import type { Iris } from '../obstacles/Iris';
import type { ScissorArm } from '../obstacles/ScissorArm';
import type { CompoundObstacle } from '../obstacles/CompoundObstacle';
import type { Palette } from './Palette';

/**
 * Draws mechanisms in world space (camera transform already applied).
 *
 * Visual language, kept strict so the screen reads at a glance:
 *   - slate (ink) fill  = solid, collides;
 *   - terracotta        = moving edge or joint of a solid part;
 *   - hairlines / dashes in the structural tone = background structure, never collides.
 * Every solid is drawn with exactly the geometry used by its distance function.
 */

const SHADOW_X = 3;
const SHADOW_Y = 5;

type PathBuilder = (ctx: CanvasRenderingContext2D) => void;

function solid(ctx: CanvasRenderingContext2D, pal: Palette, build: PathBuilder): void {
  ctx.save();
  ctx.translate(SHADOW_X, SHADOW_Y);
  ctx.fillStyle = pal.shadow;
  ctx.beginPath();
  build(ctx);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  build(ctx);
  ctx.fill();
}

function capsulePath(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, r: number): void {
  const a = Math.atan2(by - ay, bx - ax);
  ctx.moveTo(ax + Math.cos(a + Math.PI / 2) * r, ay + Math.sin(a + Math.PI / 2) * r);
  ctx.arc(ax, ay, r, a + Math.PI / 2, a + (3 * Math.PI) / 2);
  ctx.arc(bx, by, r, a - Math.PI / 2, a + Math.PI / 2);
  ctx.closePath();
}

function screw(ctx: CanvasRenderingContext2D, pal: Palette, x: number, y: number, r: number, angle: number): void {
  ctx.fillStyle = pal.inkEdge;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const c = Math.cos(angle) * r * 0.75;
  const s = Math.sin(angle) * r * 0.75;
  ctx.moveTo(x - c, y - s);
  ctx.lineTo(x + c, y + s);
  ctx.stroke();
}

export class ObstacleRenderer {
  draw(ctx: CanvasRenderingContext2D, ob: Obstacle, pal: Palette): void {
    switch (ob.kind) {
      case 'gate': this.drawGate(ctx, ob as SlidingGate, pal); break;
      case 'pendulum': this.drawPendulum(ctx, ob as Pendulum, pal); break;
      case 'ring': this.drawRing(ctx, ob as RotatingRing, pal); break;
      case 'iris': this.drawIris(ctx, ob as Iris, pal); break;
      case 'scissor': this.drawScissor(ctx, ob as ScissorArm, pal); break;
      case 'compound':
        for (const child of (ob as CompoundObstacle).children) this.draw(ctx, child, pal);
        break;
    }
  }

  // ── A. Sliding gate ──────────────────────────────────────────────────────

  private drawGate(ctx: CanvasRenderingContext2D, g: SlidingGate, pal: Palette): void {
    const th = g.p.thickness;
    const top = g.y - th / 2;
    const railA = top - 7;
    const railB = top + th + 7;
    const l0 = -SlidingGate.OUTER;
    const r1 = WORLD_WIDTH + SlidingGate.OUTER;
    const left = g.leftEdge;
    const right = g.rightEdge;

    // Guide rails (structure).
    ctx.strokeStyle = pal.detailSoft;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(0, railA);
    ctx.lineTo(WORLD_WIDTH, railA);
    ctx.moveTo(0, railB);
    ctx.lineTo(WORLD_WIDTH, railB);
    ctx.stroke();
    ctx.setLineDash([]);

    // Aperture calibration on the lower rail: full-open marks and centre.
    const c = g.p.cx;
    const open = g.p.hMax;
    ctx.strokeStyle = pal.detail;
    ctx.beginPath();
    for (const x of [c - open, c + open]) {
      ctx.moveTo(x, railB - 3);
      ctx.lineTo(x, railB + 4);
    }
    ctx.moveTo(c - 4, railB + 6);
    ctx.lineTo(c, railB + 2);
    ctx.lineTo(c + 4, railB + 6);
    ctx.stroke();

    // Leaves.
    solid(ctx, pal, (k) => {
      k.rect(l0, top, left - l0, th);
      k.rect(right, top, r1 - right, th);
    });

    // Surface engraving travelling with each leaf.
    ctx.strokeStyle = pal.inkEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = left - 14; x > 0; x -= 14) {
      ctx.moveTo(x, top + 4);
      ctx.lineTo(x, top + (Math.round((left - x) / 14) % 4 === 0 ? th - 4 : th * 0.45));
    }
    for (let x = right + 14; x < WORLD_WIDTH; x += 14) {
      ctx.moveTo(x, top + 4);
      ctx.lineTo(x, top + (Math.round((x - right) / 14) % 4 === 0 ? th - 4 : th * 0.45));
    }
    ctx.stroke();

    // Moving edges in terracotta.
    ctx.fillStyle = pal.accent;
    ctx.fillRect(left - 4, top, 4, th);
    ctx.fillRect(right, top, 4, th);

    screw(ctx, pal, left - 38, g.y, 3, 0.6);
    screw(ctx, pal, right + 38, g.y, 3, -0.6);
  }

  // ── B. Pendulum ──────────────────────────────────────────────────────────

  private drawPendulum(ctx: CanvasRenderingContext2D, p: Pendulum, pal: Palette): void {
    const px = p.p.pivotX;
    const py = p.pivotY;
    const L = p.p.length;
    const A = p.p.amplitude;

    // Swing arc guide with end ticks (structure).
    ctx.strokeStyle = pal.detailSoft;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.arc(px, py, L, Math.PI / 2 - A, Math.PI / 2 + A);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const a of [-A, 0, A]) {
      const sx = Math.sin(a);
      const cy = Math.cos(a);
      const r0 = L + p.p.bobRadius + 4;
      const r1 = r0 + (a === 0 ? 9 : 6);
      ctx.moveTo(px + sx * r0, py + cy * r0);
      ctx.lineTo(px + sx * r1, py + cy * r1);
    }
    ctx.stroke();

    // Rod: a double hairline on the background layer.
    const nx = Math.cos(p.angle) * 1.6;
    const ny = -Math.sin(p.angle) * 1.6;
    ctx.strokeStyle = pal.detail;
    ctx.beginPath();
    ctx.moveTo(px + nx, py + ny);
    ctx.lineTo(p.bobX + nx, p.bobY + ny);
    ctx.moveTo(px - nx, py - ny);
    ctx.lineTo(p.bobX - nx, p.bobY - ny);
    ctx.stroke();

    // Pivot (structure): open ring with crosshair.
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, TAU);
    ctx.moveTo(px - 11, py);
    ctx.lineTo(px + 11, py);
    ctx.moveTo(px, py - 11);
    ctx.lineTo(px, py + 11);
    ctx.stroke();

    // Bob (solid).
    const r = p.p.bobRadius;
    solid(ctx, pal, (k) => k.arc(p.bobX, p.bobY, r, 0, TAU));
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.bobX, p.bobY, r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = pal.inkEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.bobX, p.bobY, r * 0.3, 0, TAU);
    ctx.stroke();
  }

  // ── C. Rotating ring ─────────────────────────────────────────────────────

  private drawRing(ctx: CanvasRenderingContext2D, ring: RotatingRing, pal: Palette): void {
    const cx = CENTER_X;
    const cy = ring.y;
    const rIn = ring.innerRadius;
    const rOut = ring.outerRadius;
    const R = ring.p.radius;

    // Track (structure): an engraved groove the solid shoes ride in.
    ctx.strokeStyle = pal.detailSoft;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rOut + 1.5, 0, TAU);
    ctx.moveTo(cx + rIn - 1.5, cy);
    ctx.arc(cx, cy, rIn - 1.5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = pal.detail;
    ctx.beginPath();
    for (let k = 0; k < 24; k++) {
      const a = (k * TAU) / 24;
      const len = k % 6 === 0 ? 8 : 4;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.moveTo(cx + c * (rOut + 6), cy + s * (rOut + 6));
      ctx.lineTo(cx + c * (rOut + 6 + len), cy + s * (rOut + 6 + len));
    }
    ctx.moveTo(cx - 6, cy);
    ctx.lineTo(cx + 6, cy);
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx, cy + 6);
    ctx.stroke();

    // Solid arcs.
    const span = ring.p.arcSpan;
    solid(ctx, pal, (k) => {
      for (let i = 0; i < ring.p.arcs; i++) {
        const a0 = ring.arcStart(i);
        k.moveTo(cx + Math.cos(a0) * rOut, cy + Math.sin(a0) * rOut);
        k.arc(cx, cy, rOut, a0, a0 + span);
        k.arc(cx, cy, rIn, a0 + span, a0, true);
        k.closePath();
      }
    });

    // Terracotta end faces.
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < ring.p.arcs; i++) {
      const a0 = ring.arcStart(i);
      for (const a of [a0 + 0.03, a0 + span - 0.03]) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(cx + c * (rIn + 1), cy + s * (rIn + 1));
        ctx.lineTo(cx + c * (rOut - 1), cy + s * (rOut - 1));
      }
    }
    ctx.stroke();

    // Fine engraving along the arcs.
    ctx.strokeStyle = pal.inkEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < ring.p.arcs; i++) {
      const a0 = ring.arcStart(i) + 0.08;
      const a1 = ring.arcStart(i) + span - 0.08;
      if (a1 > a0) {
        ctx.moveTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
        ctx.arc(cx, cy, R, a0, a1);
      }
    }
    ctx.stroke();
  }

  // ── D. Iris ──────────────────────────────────────────────────────────────

  private drawIris(ctx: CanvasRenderingContext2D, iris: Iris, pal: Palette): void {
    const cx = CENTER_X;
    const cy = iris.y;
    const R = iris.p.radius;

    // Housing (structure).
    ctx.strokeStyle = pal.detailSoft;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, R + 7, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let k = 0; k < 36; k++) {
      const a = (k * TAU) / 36;
      const len = k % 9 === 0 ? 7 : 3;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.moveTo(cx + c * (R + 10), cy + s * (R + 10));
      ctx.lineTo(cx + c * (R + 10 + len), cy + s * (R + 10 + len));
    }
    ctx.stroke();

    // Aperture outline (structure): shows how far the blades can reach.
    ctx.strokeStyle = pal.detail;
    ctx.setLineDash([1, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, iris.p.innerClosed, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    const xs = iris.xs;
    const ys = iris.ys;
    const n = iris.p.blades;
    solid(ctx, pal, (k) => {
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        k.moveTo(xs[o], ys[o]);
        k.lineTo(xs[o + 1], ys[o + 1]);
        k.lineTo(xs[o + 2], ys[o + 2]);
        k.lineTo(xs[o + 3], ys[o + 3]);
        k.closePath();
      }
    });

    // Blade edges and pivots.
    ctx.strokeStyle = pal.inkEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      ctx.moveTo(xs[o + 1], ys[o + 1]);
      ctx.lineTo(xs[o + 2], ys[o + 2]);
    }
    ctx.stroke();
    // Leading inner edge in terracotta: the part that closes on the axis.
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      ctx.moveTo(xs[o], ys[o]);
      ctx.lineTo(xs[o + 1], ys[o + 1]);
    }
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const a = iris.rotation + (i * TAU) / n;
      screw(ctx, pal, cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6), 2.2, a);
    }
  }

  // ── E. Articulated bars ──────────────────────────────────────────────────

  private drawScissor(ctx: CanvasRenderingContext2D, s: ScissorArm, pal: Palette): void {
    const top = s.y - s.halfH;
    const bot = s.y + s.halfH;
    const r = s.p.barWidth / 2;
    const wall = s.p.wallX;
    const maxH = (s.p.barLength * Math.sin(s.p.angleRetracted)) / 2 + 10;

    // Wall mount and slide (structure).
    ctx.strokeStyle = pal.detail;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wall, s.y - maxH);
    ctx.lineTo(wall, s.y + maxH);
    const plate = s.p.side < 0 ? -10 : 10;
    ctx.moveTo(wall + plate, s.y - maxH);
    ctx.lineTo(wall + plate, s.y + maxH);
    for (let y = s.y - maxH + 6; y < s.y + maxH; y += 8) {
      ctx.moveTo(wall, y);
      ctx.lineTo(wall + plate, y + 4);
    }
    ctx.stroke();

    // Reach mark on the axis (structure).
    ctx.strokeStyle = pal.detailSoft;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(wall, s.y);
    ctx.lineTo(s.p.wallX + s.dir * s.p.cells * s.p.barLength * Math.cos(s.p.angleExtended), s.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const cells = s.p.cells;
    const pins = s.pinsX;
    solid(ctx, pal, (k) => {
      for (let i = 0; i < cells; i++) capsulePath(k, pins[i], top, pins[i + 1], bot, r);
    });
    ctx.strokeStyle = pal.inkEdge;
    ctx.lineWidth = 1;
    ctx.save();
    ctx.translate(SHADOW_X * 0.4, SHADOW_Y * 0.4);
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    for (let i = 0; i < cells; i++) capsulePath(ctx, pins[i], bot, pins[i + 1], top, r);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = pal.ink;
    ctx.beginPath();
    for (let i = 0; i < cells; i++) capsulePath(ctx, pins[i], bot, pins[i + 1], top, r);
    ctx.fill();
    ctx.stroke();

    // Jaw.
    solid(ctx, pal, (k) => capsulePath(k, s.tipX, top, s.tipX, bot, r + 1));
    ctx.fillStyle = pal.accent;
    ctx.fillRect(s.tipX - 1.5, top, 3, bot - top);

    // Pins: ends and crossings.
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    for (let i = 0; i <= cells; i++) {
      ctx.moveTo(pins[i] + 2.2, top);
      ctx.arc(pins[i], top, 2.2, 0, TAU);
      ctx.moveTo(pins[i] + 2.2, bot);
      ctx.arc(pins[i], bot, 2.2, 0, TAU);
      if (i < cells) {
        const mx = (pins[i] + pins[i + 1]) / 2;
        ctx.moveTo(mx + 2, s.y);
        ctx.arc(mx, s.y, 2, 0, TAU);
      }
    }
    ctx.fill();
  }
}

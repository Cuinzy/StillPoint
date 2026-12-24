/**
 * Pure math helpers and signed distance functions (SDF).
 *
 * Every solid in the game exposes a signed distance: negative inside, positive
 * outside. Collision is `distance < radius`, and the very same number feeds the
 * near-miss system, so hitboxes and rewards always agree with what is drawn.
 */

export const TAU = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function invLerp(a: number, b: number, v: number): number {
  return a === b ? 0 : (v - a) / (b - a);
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export function fract(x: number): number {
  return x - Math.floor(x);
}

/** Wraps an angle to [0, TAU). */
export function wrapAngle(a: number): number {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
}

/** Euclidean distance from point P to segment AB. */
export function distPointSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + abx * t - px;
  const cy = ay + aby * t - py;
  return Math.sqrt(cx * cx + cy * cy);
}

/** Circle of radius r centred at (cx, cy). */
export function sdCircle(px: number, py: number, cx: number, cy: number, r: number): number {
  const dx = px - cx;
  const dy = py - cy;
  return Math.sqrt(dx * dx + dy * dy) - r;
}

/** Axis-aligned box centred at (cx, cy) with half extents (hw, hh). */
export function sdBox(px: number, py: number, cx: number, cy: number, hw: number, hh: number): number {
  const dx = Math.abs(px - cx) - hw;
  const dy = Math.abs(py - cy) - hh;
  const ox = dx > 0 ? dx : 0;
  const oy = dy > 0 ? dy : 0;
  const inside = Math.min(Math.max(dx, dy), 0);
  return Math.sqrt(ox * ox + oy * oy) + inside;
}

/** Segment AB thickened by `radius` (a stadium / capsule). */
export function sdCapsule(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
  radius: number,
): number {
  return distPointSegment(px, py, ax, ay, bx, by) - radius;
}

/**
 * Simple polygon (convex or not) stored as parallel coordinate arrays.
 * Uses the crossing-number rule for the sign, so a slightly concave blade can
 * never silently become "hollow".
 */
export function sdPolygon(
  px: number, py: number,
  xs: ArrayLike<number>, ys: ArrayLike<number>,
  offset: number, count: number,
): number {
  let minD = Infinity;
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const ax = xs[offset + j];
    const ay = ys[offset + j];
    const bx = xs[offset + i];
    const by = ys[offset + i];
    const d = distPointSegment(px, py, ax, ay, bx, by);
    if (d < minD) minD = d;
    if ((by > py) !== (ay > py)) {
      const xCross = ((ax - bx) * (py - by)) / (ay - by) + bx;
      if (px < xCross) inside = !inside;
    }
  }
  return inside ? -minD : minD;
}

/**
 * Annular sector: the ring between radii rIn and rOut, restricted to the angular
 * range [start, start + span] (radians, canvas orientation, span in (0, TAU)).
 */
export function sdAnnularSector(
  px: number, py: number,
  cx: number, cy: number,
  rIn: number, rOut: number,
  start: number, span: number,
): number {
  const dx = px - cx;
  const dy = py - cy;
  const rho = Math.sqrt(dx * dx + dy * dy);
  const theta = Math.atan2(dy, dx);
  const rel = wrapAngle(theta - start);

  const a0 = start;
  const a1 = start + span;
  const c0 = Math.cos(a0), s0 = Math.sin(a0);
  const c1 = Math.cos(a1), s1 = Math.sin(a1);
  const cap0 = distPointSegment(px, py, cx + c0 * rIn, cy + s0 * rIn, cx + c0 * rOut, cy + s0 * rOut);
  const cap1 = distPointSegment(px, py, cx + c1 * rIn, cy + s1 * rIn, cx + c1 * rOut, cy + s1 * rOut);

  if (rel <= span) {
    const radial = Math.max(rIn - rho, rho - rOut);
    if (radial > 0) return radial;
    return -Math.min(-radial, cap0, cap1);
  }
  return Math.min(cap0, cap1);
}

/** Formats a score with thin separators: 12 480. */
export function formatScore(n: number): string {
  const s = Math.max(0, Math.floor(n)).toString();
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += '\u2009';
    out += s[i];
  }
  return out;
}

/**
 * Smooth periodic bump: 0 most of the cycle, rising to 1 at phase 0.5.
 * `width` is the half-width of the bump as a fraction of the period.
 */
export function pulse(phase: number, width: number): number {
  const u = 1 - Math.abs(phase - 0.5) / width;
  if (u <= 0) return 0;
  return u * u * (3 - 2 * u);
}

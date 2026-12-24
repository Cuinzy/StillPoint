import { clamp01 } from '../utils/MathUtils';

/**
 * Two material states: ivory paper & slate (time flowing) and smoked blue &
 * ceramic (STILLPOINT). The renderer interpolates between them; every step is
 * precomputed once so the frame loop never builds colour strings.
 */
interface PaletteDef {
  bg: string;
  grid: string;
  gridMajor: string;
  ink: string;
  inkEdge: string;
  accent: string;
  brass: string;
  brassLight: string;
  brassDark: string;
  detail: string;
  detailSoft: string;
  text: string;
  textDim: string;
  dialOff: string;
  shadow: string;
  shadowAlpha: number;
}

const NORMAL: PaletteDef = {
  bg: '#F4F1EA',
  grid: '#DDD8CE',
  gridMajor: '#CDC6B8',
  ink: '#262930',
  inkEdge: '#50555F',
  accent: '#C85A32',
  brass: '#D49A2A',
  brassLight: '#F3D997',
  brassDark: '#8A5E12',
  detail: '#9A9285',
  detailSoft: '#CBC4B6',
  text: '#262930',
  textDim: '#8C857A',
  dialOff: '#D9D3C7',
  shadow: '#262930',
  shadowAlpha: 0.15,
};

const FROZEN: PaletteDef = {
  bg: '#1E2631',
  grid: '#283240',
  gridMajor: '#334050',
  ink: '#F4F1EA',
  inkEdge: '#B9C0CA',
  accent: '#E07A4F',
  brass: '#F2C66D',
  brassLight: '#FFF2CF',
  brassDark: '#A8822F',
  detail: '#8593A3',
  detailSoft: '#4A5769',
  text: '#F4F1EA',
  textDim: '#8593A3',
  dialOff: '#3A4657',
  shadow: '#05080C',
  shadowAlpha: 0.4,
};

export interface Palette {
  /** Freeze amount this palette was built for (0 = flowing, 1 = STILLPOINT). */
  f: number;
  bg: string;
  grid: string;
  gridMajor: string;
  ink: string;
  inkEdge: string;
  accent: string;
  brass: string;
  brassLight: string;
  brassDark: string;
  detail: string;
  detailSoft: string;
  text: string;
  textDim: string;
  dialOff: string;
  shadow: string;
}

type RGB = [number, number, number];

function parse(hex: string): RGB {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mix(a: string, b: string, t: number): RGB {
  const ca = parse(a);
  const cb = parse(b);
  return [
    Math.round(ca[0] + (cb[0] - ca[0]) * t),
    Math.round(ca[1] + (cb[1] - ca[1]) * t),
    Math.round(ca[2] + (cb[2] - ca[2]) * t),
  ];
}

function css(c: RGB): string {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const KEYS = [
  'bg', 'grid', 'gridMajor', 'ink', 'inkEdge', 'accent', 'brass', 'brassLight', 'brassDark',
  'detail', 'detailSoft', 'text', 'textDim', 'dialOff',
] as const;

const STEPS = 32;
const CACHE: Palette[] = [];

for (let i = 0; i <= STEPS; i++) {
  const t = i / STEPS;
  const out = { f: t } as Palette;
  for (const k of KEYS) out[k] = css(mix(NORMAL[k], FROZEN[k], t));
  const s = mix(NORMAL.shadow, FROZEN.shadow, t);
  const alpha = NORMAL.shadowAlpha + (FROZEN.shadowAlpha - NORMAL.shadowAlpha) * t;
  out.shadow = `rgba(${s[0]},${s[1]},${s[2]},${alpha.toFixed(3)})`;
  CACHE.push(out);
}

export function paletteAt(f: number): Palette {
  return CACHE[Math.round(clamp01(f) * STEPS)];
}

export const OUTER_BG = { normal: '#E9E4D8', frozen: '#151B24' };

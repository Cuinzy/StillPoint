/**
 * LocalStorage persistence. Written only on discrete events (end of a run,
 * preference change), never per frame. Falls back to memory when storage is
 * unavailable (private mode, sandboxed iframes).
 */

export interface SaveData {
  version: 1;
  best: number;
  bestStreak: number;
  /** Daily record keyed by UTC date (YYYY-MM-DD). */
  daily: Record<string, number>;
  muted: boolean;
  /** null = follow the system preference. */
  reducedMotion: boolean | null;
  /** The control hint is shown until the player completes a first freeze. */
  hintDone: boolean;
}

const KEY = 'stillpoint.save.v1';
const MAX_DAILY_ENTRIES = 14;

function defaults(): SaveData {
  return {
    version: 1,
    best: 0,
    bestStreak: 0,
    daily: {},
    muted: false,
    reducedMotion: null,
    hintDone: false,
  };
}

function storageAvailable(): Storage | null {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    const probe = '__stillpoint_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export class SaveStore {
  readonly data: SaveData;
  private readonly backend: Storage | null;

  constructor(backend: Storage | null = storageAvailable()) {
    this.backend = backend;
    this.data = this.load();
  }

  private load(): SaveData {
    const base = defaults();
    if (!this.backend) return base;
    try {
      const raw = this.backend.getItem(KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        version: 1,
        best: num(parsed.best),
        bestStreak: num(parsed.bestStreak),
        daily: sanitizeDaily(parsed.daily),
        muted: parsed.muted === true,
        reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : null,
        hintDone: parsed.hintDone === true,
      };
    } catch {
      return base;
    }
  }

  save(): void {
    if (!this.backend) return;
    try {
      this.backend.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* quota or privacy restrictions: keep playing from memory */
    }
  }

  dailyBest(dateKey: string): number {
    return this.data.daily[dateKey] ?? 0;
  }

  /** Records a finished run. Returns which records were beaten. */
  recordRun(score: number, streak: number, dateKey: string | null): { best: boolean; daily: boolean } {
    const result = { best: false, daily: false };
    if (score > this.data.best) {
      this.data.best = score;
      result.best = true;
    }
    if (streak > this.data.bestStreak) this.data.bestStreak = streak;
    if (dateKey) {
      if (score > this.dailyBest(dateKey)) {
        this.data.daily[dateKey] = score;
        result.daily = true;
      }
      this.pruneDaily();
    }
    this.save();
    return result;
  }

  private pruneDaily(): void {
    const keys = Object.keys(this.data.daily).sort();
    while (keys.length > MAX_DAILY_ENTRIES) {
      const k = keys.shift();
      if (k) delete this.data.daily[k];
    }
  }
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function sanitizeDaily(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) out[k] = num(val);
  }
  return out;
}

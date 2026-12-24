import { describe, expect, it } from 'vitest';
import { SaveStore } from '../src/utils/Storage';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.get(k) ?? null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, v); }
}

describe('SaveStore', () => {
  it('persists records and preferences across reloads', () => {
    const backend = new MemoryStorage();
    const a = new SaveStore(backend);
    expect(a.recordRun(420, 5, '2026-12-23')).toEqual({ best: true, daily: true });
    a.data.muted = true;
    a.data.reducedMotion = true;
    a.save();
    const b = new SaveStore(backend);
    expect(b.data.best).toBe(420);
    expect(b.data.bestStreak).toBe(5);
    expect(b.dailyBest('2026-12-23')).toBe(420);
    expect(b.data.muted).toBe(true);
    expect(b.data.reducedMotion).toBe(true);
    expect(b.recordRun(100, 1, '2026-12-23')).toEqual({ best: false, daily: false });
  });

  it('survives corrupted data and missing storage', () => {
    const backend = new MemoryStorage();
    backend.setItem('stillpoint.save.v1', '{not json');
    expect(new SaveStore(backend).data.best).toBe(0);
    const none = new SaveStore(null);
    none.recordRun(10, 1, null);
    expect(none.data.best).toBe(10);
  });
});

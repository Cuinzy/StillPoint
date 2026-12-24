import { GAME_VERSION } from '../game/GameConfig';
import { formatScore } from '../utils/MathUtils';

export interface UICallbacks {
  play(): void;
  daily(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  menu(): void;
  toggleSound(): void;
  toggleMotion(): void;
  /** Any button press (used to unlock audio and play the click). */
  gesture(): void;
}

export type Screen = 'title' | 'playing' | 'paused';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta el elemento #${id}`);
  return node as T;
}

/**
 * DOM layer: accessible HTML buttons for menus, a single pause control in game.
 * Only touched on state changes, never inside the frame loop.
 */
export class UIManager {
  readonly frame = el<HTMLDivElement>('frame');
  readonly canvas = el<HTMLCanvasElement>('game');
  private readonly hud = el<HTMLDivElement>('hud');
  private readonly title = el<HTMLElement>('screen-title');
  private readonly pauseScreen = el<HTMLElement>('screen-pause');
  private readonly records = el<HTMLParagraphElement>('records');
  private readonly dailyMeta = el<HTMLSpanElement>('daily-meta');
  private readonly pauseScore = el<HTMLParagraphElement>('pause-score');
  private readonly status = el<HTMLParagraphElement>('sr-status');
  private readonly playButton = el<HTMLButtonElement>('btn-play');
  private readonly resumeButton = el<HTMLButtonElement>('btn-resume');
  private frozenClass = false;

  constructor(cb: UICallbacks) {
    el('version').textContent = `v${GAME_VERSION}`;
    const bind = (id: string, fn: () => void) => {
      el<HTMLButtonElement>(id).addEventListener('click', () => {
        cb.gesture();
        fn();
      });
    };
    bind('btn-play', () => cb.play());
    bind('btn-daily', () => cb.daily());
    bind('btn-pause', () => cb.pause());
    bind('btn-resume', () => cb.resume());
    bind('btn-restart', () => cb.restart());
    bind('btn-menu', () => cb.menu());
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-action="sound"]')) {
      b.addEventListener('click', () => {
        cb.gesture();
        cb.toggleSound();
      });
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-action="motion"]')) {
      b.addEventListener('click', () => {
        cb.gesture();
        cb.toggleMotion();
      });
    }
    // Buttons must never start a freeze on the canvas underneath.
    for (const b of document.querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
  }

  show(screen: Screen): void {
    this.title.hidden = screen !== 'title';
    this.pauseScreen.hidden = screen !== 'paused';
    this.hud.hidden = screen !== 'playing';
    if (screen === 'title') this.playButton.focus({ preventScroll: true });
    else if (screen === 'paused') this.resumeButton.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  setRecords(best: number, bestStreak: number, dateLabel: string, dailyBest: number): void {
    this.records.innerHTML = `<span>Récord <b>${formatScore(best)}</b></span><span>Racha <b>${bestStreak}</b></span>`;
    this.dailyMeta.textContent = dailyBest > 0 ? `${dateLabel} · ${formatScore(dailyBest)}` : dateLabel;
  }

  setPauseInfo(score: number): void {
    this.pauseScore.textContent = `Puntos ${formatScore(score)}`;
  }

  setSound(on: boolean): void {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-action="sound"]')) {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Sonido activado' : 'Sonido desactivado');
    }
  }

  setReducedMotion(on: boolean): void {
    document.documentElement.classList.toggle('reduce-motion', on);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-action="motion"]')) {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Movimiento reducido activado' : 'Movimiento reducido desactivado');
    }
  }

  setFrozen(frozen: boolean): void {
    if (frozen === this.frozenClass) return;
    this.frozenClass = frozen;
    document.documentElement.classList.toggle('is-frozen', frozen);
  }

  announce(text: string): void {
    this.status.textContent = text;
  }

  /** Lays out the play area: the largest 9:16 rectangle inside the safe area. */
  layout(onSize: (cssWidth: number, cssHeight: number) => void): void {
    const app = this.frame.parentElement as HTMLElement;
    const style = getComputedStyle(app);
    const w = app.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const h = app.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const margin = w > h ? 24 : 0;
    const scale = Math.max(0.1, Math.min((w - margin) / 540, (h - margin) / 960));
    const cssW = Math.floor(540 * scale);
    const cssH = Math.floor(960 * scale);
    this.frame.style.width = `${cssW}px`;
    this.frame.style.height = `${cssH}px`;
    document.documentElement.style.setProperty('--u', (cssW / 540).toFixed(4));
    onSize(cssW, cssH);
  }
}

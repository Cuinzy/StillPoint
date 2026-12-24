/**
 * Hold-to-freeze input: mouse, touch, pen (Pointer Events) and the space bar.
 *
 * Every pointer is tracked by id and released on pointerup, pointercancel and
 * lostpointercapture, so a finger leaving the screen or a system gesture never
 * leaves the world frozen. Losing focus releases everything.
 */
export class InputManager {
  private readonly pointers = new Set<number>();
  private spaceHeld = false;
  /** When true the space bar is captured (prevents page scroll and button activation). */
  captureKeys = false;
  onPauseToggle: (() => void) | null = null;
  onGesture: (() => void) | null = null;

  constructor(private readonly surface: HTMLElement) {
    surface.addEventListener('pointerdown', this.handleDown, { passive: false });
    surface.addEventListener('pointerup', this.handleUp);
    surface.addEventListener('pointercancel', this.handleUp);
    surface.addEventListener('lostpointercapture', this.handleUp);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', () => this.releaseAll());
  }

  /** True while any pointer or the space bar is held. */
  get held(): boolean {
    return this.pointers.size > 0 || this.spaceHeld;
  }

  releaseAll(): void {
    for (const id of this.pointers) {
      if (this.surface.hasPointerCapture?.(id)) this.surface.releasePointerCapture(id);
    }
    this.pointers.clear();
    this.spaceHeld = false;
  }

  private readonly handleDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.onGesture?.();
    this.pointers.add(e.pointerId);
    try {
      this.surface.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a convenience; tracking still works without it */
    }
  };

  private readonly handleUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      if (!this.captureKeys) return;
      e.preventDefault();
      if (!e.repeat) {
        this.onGesture?.();
        this.spaceHeld = true;
      }
      return;
    }
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      this.onPauseToggle?.();
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code !== 'Space') return;
    if (this.captureKeys || this.spaceHeld) e.preventDefault();
    this.spaceHeld = false;
  };
}

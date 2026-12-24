/**
 * Seam for future web-portal SDKs (CrazyGames, Poki, itch.io…).
 *
 * The game only talks to this interface. A portal build adds an adapter that
 * forwards these calls to the portal SDK; this prototype ships the no-op one.
 * No ads, analytics or monetisation are implemented.
 */
export interface PlatformAdapter {
  readonly name: string;
  /** Assets ready, first frame drawn. */
  loadingFinished(): void;
  /** A run starts or resumes. */
  gameplayStart(): void;
  /** A run ends, pauses or the menu opens. */
  gameplayStop(): void;
  /** A celebratory moment (new record). */
  happyTime(): void;
}

class StandalonePlatform implements PlatformAdapter {
  readonly name = 'standalone';
  loadingFinished(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happyTime(): void {}
}

export function createPlatform(): PlatformAdapter {
  return new StandalonePlatform();
}

/** True when the game runs inside an iframe (portal embed). */
export function isEmbedded(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

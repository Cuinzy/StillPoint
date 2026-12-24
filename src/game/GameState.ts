export type GameMode = 'endless' | 'daily';

/**
 * title   → main menu, the showcase mechanism turns behind the logo
 * playing → a run is live
 * paused  → manual or automatic pause (focus / visibility lost)
 * dying   → brief freeze-frame after an impact, then an automatic restart
 */
export type GameStateName = 'title' | 'playing' | 'paused' | 'dying';

export interface RunSummary {
  score: number;
  best: number;
  newBest: boolean;
  streak: number;
}

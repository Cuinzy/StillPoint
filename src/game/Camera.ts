import { CONFIG, WORLD_HEIGHT } from './GameConfig';

/**
 * Vertical-only camera. It keeps the sphere at a fixed screen anchor (70 % of the
 * height), so mechanisms scroll down while the sphere seems to hold still.
 * No smoothing is needed: the sphere moves on a single axis and the camera
 * never jerks when the world freezes.
 */
export class Camera {
  top = 0;

  follow(playerY: number): void {
    this.top = playerY - WORLD_HEIGHT * CONFIG.player.screenAnchor;
  }

  get bottom(): number {
    return this.top + WORLD_HEIGHT;
  }
}

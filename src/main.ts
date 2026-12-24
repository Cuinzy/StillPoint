import './styles.css';
import { Game } from './game/Game';
import { InputManager } from './game/InputManager';
import { AudioEngine } from './audio/AudioEngine';
import { UIManager } from './ui/UIManager';
import { SaveStore } from './utils/Storage';
import { createPlatform } from './platform/PlatformAdapter';

const store = new SaveStore();
const audio = new AudioEngine(store.data.muted);
const platform = createPlatform();

let game: Game | null = null;

const ui = new UIManager({
  play: () => game?.startRun('endless'),
  daily: () => game?.startRun('daily'),
  pause: () => game?.pause(),
  resume: () => game?.resume(),
  restart: () => game?.restart(),
  menu: () => game?.toMenu(),
  toggleSound: () => {
    store.data.muted = !store.data.muted;
    store.save();
    audio.setMuted(store.data.muted);
    ui.setSound(!store.data.muted);
  },
  toggleMotion: () => game?.toggleReducedMotion(),
  gesture: () => {
    audio.unlock();
    audio.ui();
  },
});
ui.setSound(!store.data.muted);

const input = new InputManager(ui.canvas);
input.onGesture = () => audio.unlock();

game = new Game({ canvas: ui.canvas, ui, audio, store, input, platform });

const layout = () => ui.layout((w, h) => game?.resize(w, h));
layout();
window.addEventListener('resize', layout);
window.visualViewport?.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 120));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    game?.autoPause();
    audio.setHidden(true);
  } else {
    audio.setHidden(false);
  }
});
window.addEventListener('blur', () => game?.autoPause());

// Prevent pinch-zoom and double-tap zoom while playing (iOS Safari ignores user-scalable).
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

ui.show('title');
game.start();

if (import.meta.env.DEV) {
  // Inspection hook for development only; stripped from production builds.
  (globalThis as unknown as { __stillpoint: unknown }).__stillpoint = { game, store, audio };
}
platform.loadingFinished();

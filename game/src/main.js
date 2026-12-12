/**
 * Browser entry point for The Lantern Archive.
 * Initializes the 1280x720 high-DPI canvas, parses ?seed= and ?shot= query
 * parameters, binds keyboard/mouse input and Web Audio, and starts the loop.
 */

import { createArchiveAudio } from './audio.js';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';
import { createLanternArchiveGame } from './game.js';
import { createInputController } from './input.js';
import { parseLaunchParams } from './random.js';
import { applyScreenshotScene } from './shots.js';

function initLanternArchive() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // High-DPI crisp canvas scaling at logical 1280x720 resolution
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = CANVAS_WIDTH * dpr;
  canvas.height = CANVAS_HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { seed, shot, floor } = parseLaunchParams(window.location.search);
  const audio = createArchiveAudio();
  const game = createLanternArchiveGame({ seed, startFloor: floor, audio });

  const input = createInputController(canvas, {
    onUserGesture: () => audio.unlock(),
    onCompassPulse: () => game.triggerPulseAction(),
    onDropChalk: () => game.dropChalkAction(),
    onTogglePause: () => game.togglePauseAction(),
    onToggleMute: () => game.toggleMuteAction(),
    onRestart: () => game.restartAction(),
    onConfirm: () => game.startOrAdvanceAction(),
    onPointerMove: (x, y) => {
      game.handlePointerMove(x, y);
      canvas.style.cursor = game.state.hoveredButtonId ? 'pointer' : game.state.mode === 'playing' ? 'crosshair' : 'default';
    },
    onPointerClick: (x, y) => game.handlePointerClick(x, y),
  });

  // If ?shot=cover|play|map|win is present, stage that deterministic gameplay frame
  if (shot) {
    applyScreenshotScene(game, shot, seed);
    game.render(ctx);
    window.__LANTERN_ARCHIVE_READY__ = { shot, seed, floor: game.state.floor, mode: game.state.mode };
    // Still run the loop gently (frozen water/oil in shot mode only? No, keep interactive if clicked,
    // wait: for deterministic screenshot capture, freeze simulation tick until user input arrives!)
    let frozenForShot = true;
    const unfreeze = () => {
      frozenForShot = false;
    };
    window.addEventListener('keydown', unfreeze, { once: true });
    canvas.addEventListener('mousedown', unfreeze, { once: true });

    let lastTime = performance.now();
    const tickShot = (now) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (!frozenForShot) {
        game.update(dt, input.getMoveAxis());
      }
      game.render(ctx);
      requestAnimationFrame(tickShot);
    };
    requestAnimationFrame(tickShot);
    return;
  }

  let lastTime = performance.now();
  function frame(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    game.update(dt, input.getMoveAxis());
    game.render(ctx);
    requestAnimationFrame(frame);
  }

  game.render(ctx);
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLanternArchive);
} else {
  initLanternArchive();
}

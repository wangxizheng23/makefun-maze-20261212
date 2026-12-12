/**
 * Keyboard & mouse input controller for The Lantern Archive.
 * Supports smooth 8-direction WASD/Arrow movement, Space (compass pulse),
 * C (chalk mark), P/Esc (pause), M (mute), R (restart), Enter (confirm),
 * plus mouse click on corridors for waypoints and mouse clicks on HUD buttons.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';

export function createInputController(canvas, callbacks) {
  const heldKeys = new Set();
  const pointer = { x: -1, y: -1 };

  function toCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function onKeyDown(event) {
    const code = event.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    callbacks.onUserGesture?.();

    if (!event.repeat) {
      if (code === 'Space') callbacks.onCompassPulse?.();
      else if (code === 'KeyC') callbacks.onDropChalk?.();
      else if (code === 'KeyP' || code === 'Escape') callbacks.onTogglePause?.();
      else if (code === 'KeyM') callbacks.onToggleMute?.();
      else if (code === 'KeyR') callbacks.onRestart?.();
      else if (code === 'Enter') callbacks.onConfirm?.();
    }

    heldKeys.add(code);
  }

  function onKeyUp(event) {
    heldKeys.delete(event.code);
  }

  function onBlur() {
    heldKeys.clear();
  }

  function onMouseMove(event) {
    const pt = toCanvasCoords(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    callbacks.onPointerMove?.(pt.x, pt.y);
  }

  function onMouseDown(event) {
    if (event.button !== 0) return;
    callbacks.onUserGesture?.();
    const pt = toCanvasCoords(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    callbacks.onPointerClick?.(pt.x, pt.y);
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  return {
    getMoveAxis() {
      let x = 0;
      let y = 0;
      if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) x -= 1;
      if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) x += 1;
      if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) y -= 1;
      if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) y += 1;
      return { x, y };
    },
    getPointer() {
      return { x: pointer.x, y: pointer.y };
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
    },
  };
}

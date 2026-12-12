/**
 * Rising floodwater timer and tide state for each sinking archive floor.
 */

export function createWaterState(durationSeconds) {
  return {
    duration: durationSeconds,
    elapsed: 0,
    waveTime: 0,
    flooded: false,
  };
}

export function updateWater(water, dt) {
  water.waveTime += dt;
  if (water.flooded) return;
  water.elapsed = Math.min(water.duration, water.elapsed + dt);
  if (water.elapsed >= water.duration) {
    water.flooded = true;
  }
}

export function getWaterFraction(water) {
  if (water.duration <= 0) return 1;
  return Math.max(0, Math.min(1, water.elapsed / water.duration));
}

export function getRemainingSeconds(water) {
  return Math.max(0, water.duration - water.elapsed);
}

export function getWaterUrgency(water) {
  const frac = getWaterFraction(water);
  if (frac >= 0.78) return 'CRITICAL';
  if (frac >= 0.52) return 'RISING';
  return 'CALM';
}

export function formatFloodTimer(seconds) {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

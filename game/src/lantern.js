/**
 * Lantern oil reservoir, light radius dynamics, subtle flame flicker,
 * compass pulse state, and low-oil penalties (slower movement + paused mapping).
 */

import { LANTERN_CONFIG } from './config.js';

export function createLanternState(oilBurnRate, pulseCharges) {
  return {
    oil: LANTERN_CONFIG.maxOil,
    maxOil: LANTERN_CONFIG.maxOil,
    burnRate: oilBurnRate,
    flickerTime: 0,
    pulseCharges,
    pulseTimer: 0,
    pulseOrigin: null,
  };
}

export function updateLantern(lantern, dt, isMoving) {
  lantern.flickerTime += dt;
  // Moving through damp drafts burns oil slightly faster than standing still
  const moveFactor = isMoving ? 1.0 : 0.55;
  lantern.oil = Math.max(0, lantern.oil - lantern.burnRate * moveFactor * dt);
  if (lantern.pulseTimer > 0) {
    lantern.pulseTimer = Math.max(0, lantern.pulseTimer - dt);
  }
}

export function refuelLantern(lantern, amount = LANTERN_CONFIG.refillAmount) {
  const before = lantern.oil;
  lantern.oil = Math.min(lantern.maxOil, lantern.oil + amount);
  return Math.round(lantern.oil - before);
}

export function triggerCompassPulse(lantern, playerX, playerY) {
  if (lantern.pulseCharges <= 0 || lantern.pulseTimer > 0.6) return false;
  lantern.pulseCharges -= 1;
  lantern.pulseTimer = LANTERN_CONFIG.pulseDurationSec;
  lantern.pulseOrigin = { x: playerX, y: playerY };
  return true;
}

export function isLanternLow(lantern) {
  return lantern.oil <= LANTERN_CONFIG.lowOilThreshold;
}

export function isLanternCritical(lantern) {
  return lantern.oil <= LANTERN_CONFIG.criticalOilThreshold;
}

/**
 * In the dark (oil <= criticalOilThreshold), the Archive Map stops filling
 * until the keeper refuels with an oil flask.
 */
export function canRecordMap(lantern) {
  return lantern.oil > LANTERN_CONFIG.criticalOilThreshold;
}

/**
 * Computes current lantern illumination radius in world pixels with organic flicker.
 */
export function getLanternRadiusPx(lantern) {
  const ratio = Math.max(0, Math.min(1, lantern.oil / lantern.maxOil));
  // Smooth curve so low oil visibly contracts the warm pool of light
  const curved = Math.pow(ratio, 0.72);
  const base = LANTERN_CONFIG.minRadiusPx + (LANTERN_CONFIG.maxRadiusPx - LANTERN_CONFIG.minRadiusPx) * curved;
  const flickerAmp = isLanternLow(lantern) ? 9.5 : 3.5;
  const flicker =
    Math.sin(lantern.flickerTime * 7.3) * flickerAmp * 0.55 +
    Math.sin(lantern.flickerTime * 17.1) * flickerAmp * 0.45;
  return Math.max(76, base + flicker);
}

export function getLanternStatusLabel(lantern) {
  if (lantern.oil <= 0) return 'EXTINGUISHED';
  if (isLanternCritical(lantern)) return 'DARK · MAP PAUSED';
  if (isLanternLow(lantern)) return 'LOW OIL · SLOWED';
  return 'BRIGHT';
}

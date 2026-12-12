/**
 * Core configuration, visual palette, layout geometry, and floor difficulty
 * curves for The Lantern Archive.
 */

export const GAME_TITLE = 'The Lantern Archive';
export const STORAGE_BEST_SCORE_KEY = 'lantern_archive_best_score_v1';

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const LAYOUT = {
  topBar: { x: 0, y: 0, w: 1280, h: 66 },
  viewport: { x: 0, y: 66, w: 936, h: 654 },
  sidebar: { x: 936, y: 66, w: 344, h: 654 },
  mapBox: { x: 954, y: 80, w: 308, h: 300 },
  statusBox: { x: 954, y: 392, w: 308, h: 142 },
  legendBox: { x: 954, y: 546, w: 308, h: 162 },
};

export const TILE_SIZE = 48;

export const TILE = {
  WALL: 1,
  FLOOR: 0,
  WATER_CHANNEL: 2,
};

export const PLAYER_CONFIG = {
  radius: 13.5,
  baseMaxSpeed: 196,
  lowOilSpeedFactor: 0.62,
  acceleration: 1420,
  friction: 11.5,
  stepDistancePx: 34,
  pickupRadius: 24,
  gateUnlockRadius: 46,
};

export const LANTERN_CONFIG = {
  maxOil: 100,
  refillAmount: 36,
  lowOilThreshold: 28,
  criticalOilThreshold: 12,
  maxRadiusPx: 235,
  minRadiusPx: 92,
  revealRadiusTiles: 2.35,
  pulseDurationSec: 3.4,
};

export const SCORING = {
  timeRemainingMultiplier: 14,
  keyBonus: 180,
  oilPercentMultiplier: 4,
  floorBonusBase: 400,
  exploredPercentMultiplier: 3,
  stepEfficiencyParPenalty: 1,
};

export const PALETTE = {
  bgDeep: '#09141d',
  panelBg: '#111b27',
  panelBorder: '#2a3f54',
  panelAccent: '#e2b45a',
  textPrimary: '#f3ebd8',
  textMuted: '#99aec2',
  textWarn: '#ff9f43',
  textDanger: '#ff5d67',

  waterDeep: '#0b2232',
  waterMid: '#13384f',
  waterRipple: '#3b9dbf',
  waterFoam: '#8be0f5',

  floorStoneA: '#6c5e4d',
  floorStoneB: '#605343',
  floorGrout: '#3c3329',
  floorWarmGlow: '#e5c68b',

  shelfTop: '#1b120c',
  shelfTrim: '#573923',
  shelfFace: '#352114',
  shelfShadow: '#0d0907',
  bookSpines: ['#8f3a34', '#2e6361', '#ad8338', '#445a75', '#58693b'],

  keyGold: '#ffd859',
  keyHighlight: '#fff6c8',
  gateSteel: '#8fa3b8',
  gateDark: '#364352',
  gateLock: '#f5b841',
  gateGlow: '#ff6b57',

  oilAmber: '#ff9636',
  oilCore: '#ffe291',
  chalkGlow: '#8ceeff',
  chalkCore: '#eefcff',

  exitGold: '#ffe169',
  exitAmber: '#f29f38',
  exitCore: '#fffbe6',

  mapDesk: '#131c26',
  mapUnexplored: '#1a2430',
  mapCorridor: '#e3d5b8',
  mapWall: '#4d3a2c',
  mapPlayer: '#39e5ff',
  mapExit: '#ffd94a',
  mapKey: '#ffb703',
  mapGate: '#ff5d67',
  mapOil: '#ff8b3d',
  mapChalk: '#8ceeff',
};

const FLOOR_NAMES = [
  'Sunken Reading Stacks',
  'Drowned Folio Vault',
  'Abyssal Scriptorium',
  'Tidal Cartography Hall',
  'Submerged Bell-Tower',
  'Deepest Apocrypha',
];

/**
 * Returns deterministic difficulty parameters for a given 1-based archive floor.
 */
export function getFloorSpec(floorNumber) {
  const f = Math.max(1, Math.floor(floorNumber));
  const specs = [
    { cols: 17, rows: 13, gateCount: 1, oilCount: 3, loopCount: 2, floodDuration: 115, oilBurnRate: 1.45, chalkCount: 5, pulseCount: 3 },
    { cols: 21, rows: 15, gateCount: 2, oilCount: 4, loopCount: 3, floodDuration: 130, oilBurnRate: 1.75, chalkCount: 6, pulseCount: 3 },
    { cols: 25, rows: 19, gateCount: 3, oilCount: 5, loopCount: 5, floodDuration: 150, oilBurnRate: 2.05, chalkCount: 7, pulseCount: 4 },
    { cols: 29, rows: 21, gateCount: 3, oilCount: 6, loopCount: 6, floodDuration: 165, oilBurnRate: 2.25, chalkCount: 8, pulseCount: 4 },
  ];
  const base = specs[Math.min(f - 1, specs.length - 1)];
  const extraFloors = Math.max(0, f - specs.length);
  return {
    floor: f,
    name: FLOOR_NAMES[(f - 1) % FLOOR_NAMES.length],
    cols: Math.min(33, base.cols + extraFloors * 2),
    rows: Math.min(25, base.rows + extraFloors * 2),
    gateCount: Math.min(4, base.gateCount + Math.floor(extraFloors / 2)),
    oilCount: base.oilCount + extraFloors,
    loopCount: base.loopCount + extraFloors,
    floodDuration: Math.max(95, base.floodDuration - extraFloors * 6),
    oilBurnRate: base.oilBurnRate + extraFloors * 0.2,
    chalkCount: base.chalkCount,
    pulseCount: base.pulseCount,
  };
}

/**
 * Computes an archive letter grade (S, A, B, C) from floor completion stats.
 */
export function computeRunGrade(waterFraction, oilPercent, exploredPercent) {
  const timeLeftRatio = Math.max(0, 1 - waterFraction);
  const composite = timeLeftRatio * 55 + (oilPercent / 100) * 25 + (exploredPercent / 100) * 20;
  if (composite >= 68) return 'S';
  if (composite >= 50) return 'A';
  if (composite >= 34) return 'B';
  return 'C';
}

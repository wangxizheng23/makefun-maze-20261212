/**
 * Core game state machine & simulation loop for The Lantern Archive.
 * Connects maze generation, player movement, lantern oil, rising floodwater,
 * Archive Map discovery, item/gate interactions, score grading, localStorage
 * best-score persistence, and rendering.
 */

import {
  LAYOUT,
  PALETTE,
  PLAYER_CONFIG,
  SCORING,
  STORAGE_BEST_SCORE_KEY,
  TILE,
  TILE_SIZE,
  computeRunGrade,
} from './config.js';
import { createLanternState, refuelLantern, triggerCompassPulse, updateLantern } from './lantern.js';
import { generateArchiveFloor } from './maze-generator.js';
import {
  createArchiveMap,
  getExploredPercent,
  revealAroundPlayer,
  revealExitOnMap,
  updateArchiveMap,
} from './minimap.js';
import { createPlayer, getPlayerCell, updatePlayer } from './player.js';
import { cellKey, findShortestPath } from './pathfinding.js';
import { getInteractiveButtons, renderHud } from './render-hud.js';
import { computeTargetCamera, renderMazeViewport } from './render-maze.js';
import { createWaterState, getRemainingSeconds, getWaterFraction, updateWater } from './water.js';

function loadBestScore() {
  try {
    const raw = window.localStorage.getItem(STORAGE_BEST_SCORE_KEY);
    const parsed = Number.parseInt(raw ?? '0', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(value) {
  try {
    window.localStorage.setItem(STORAGE_BEST_SCORE_KEY, String(Math.floor(value)));
  } catch {
    // Ignore storage restriction in private/offline browsing
  }
}

export function createLanternArchiveGame({ seed = 1, startFloor = 1, audio }) {
  const state = {
    mode: 'title', // 'title' | 'playing' | 'paused' | 'floorComplete' | 'gameOver'
    seed,
    floor: startFloor,
    score: 0,
    floorStartScore: 0,
    bestScore: loadBestScore(),
    muted: false,
    timeSec: 0,
    maze: null,
    player: null,
    lantern: null,
    water: null,
    archiveMap: null,
    camera: { x: 0, y: 0 },
    particles: [],
    toasts: [],
    summary: null,
    hoveredButtonId: null,
  };

  function spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 35 + Math.random() * 90;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.5 + Math.random() * 2.8,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function addToast(x, y, text, color) {
    state.toasts.push({
      x,
      y: y - 22,
      text,
      color,
      life: 1.5,
      maxLife: 1.5,
    });
  }

  function loadFloor(floorNumber, floorSeed = state.seed, keepScore = false) {
    state.floor = floorNumber;
    state.seed = floorSeed;
    if (!keepScore) {
      state.score = 0;
      state.floorStartScore = 0;
    } else {
      state.floorStartScore = state.score;
    }

    const maze = generateArchiveFloor(state.seed, floorNumber);
    const player = createPlayer(maze);
    const lantern = createLanternState(maze.spec.oilBurnRate, maze.spec.pulseCount);
    const water = createWaterState(maze.spec.floodDuration);
    const archiveMap = createArchiveMap(maze);

    revealAroundPlayer(archiveMap, maze, player.x, player.y, lantern, true);

    state.maze = maze;
    state.player = player;
    state.lantern = lantern;
    state.water = water;
    state.archiveMap = archiveMap;
    state.camera = computeTargetCamera(maze, player);
    state.particles = [];
    state.toasts = [];
    state.summary = null;
  }

  function completeCurrentFloor() {
    const timeLeftSec = getRemainingSeconds(state.water);
    const waterFraction = getWaterFraction(state.water);
    const oilPercent = Math.round(state.lantern.oil);
    const exploredPercent = getExploredPercent(state.archiveMap);
    const keysUsed = state.maze.gates.filter((g) => g.unlocked).length + state.player.keysHeld;

    const timeBonus = Math.round(timeLeftSec * SCORING.timeRemainingMultiplier);
    const keyBonus = keysUsed * SCORING.keyBonus;
    const oilBonus = Math.round(oilPercent * SCORING.oilPercentMultiplier);
    const exploredBonus = Math.round(exploredPercent * SCORING.exploredPercentMultiplier);
    const floorBonus = SCORING.floorBonusBase * state.floor;
    const floorTotal = timeBonus + keyBonus + oilBonus + exploredBonus + floorBonus;

    state.score += floorTotal;
    const isNewBest = state.score > state.bestScore;
    if (isNewBest) {
      state.bestScore = state.score;
      saveBestScore(state.bestScore);
    }

    const grade = computeRunGrade(waterFraction, oilPercent, exploredPercent);
    state.summary = {
      floor: state.floor,
      floorName: state.maze.name,
      grade,
      timeLeftSec,
      keysUsed,
      oilPercent,
      exploredPercent,
      steps: state.player.steps,
      timeBonus,
      keyBonus,
      oilBonus,
      exploredBonus,
      floorBonus,
      floorTotal,
      totalScore: state.score,
      bestScore: state.bestScore,
      isNewBest,
    };
    state.mode = 'floorComplete';
    audio?.playFloorWin();
  }

  function triggerPulseAction() {
    if (state.mode !== 'playing') return;
    const fired = triggerCompassPulse(state.lantern, state.player.x, state.player.y);
    if (!fired) return;
    revealExitOnMap(state.archiveMap);
    spawnParticles(state.player.x, state.player.y, PALETTE.exitGold, 18);
    addToast(state.player.x, state.player.y, 'COMPASS PULSE · EXIT ECHOED', PALETTE.exitGold);
    audio?.playCompassPulse();
  }

  function dropChalkAction() {
    if (state.mode !== 'playing') return;
    if (state.player.chalkCharges <= 0) {
      addToast(state.player.x, state.player.y, 'NO CHALK LEFT', PALETTE.textMuted);
      return;
    }
    // Avoid overlapping marks at the exact same pixel
    const duplicate = state.maze.chalkMarks.some(
      (m) => Math.hypot(m.x - state.player.x, m.y - state.player.y) < 18
    );
    if (duplicate) return;
    state.maze.chalkMarks.push({ x: state.player.x, y: state.player.y });
    state.player.chalkCharges -= 1;
    spawnParticles(state.player.x, state.player.y, PALETTE.chalkGlow, 10);
    addToast(state.player.x, state.player.y, 'CHALK MARK PLACED', PALETTE.chalkGlow);
    audio?.playChalkMark();
  }

  function togglePauseAction() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
    }
  }

  function toggleMuteAction() {
    if (!audio) return;
    state.muted = audio.toggleMute();
  }

  function startOrAdvanceAction() {
    if (state.mode === 'title') {
      state.mode = 'playing';
      audio?.playCompassPulse();
    } else if (state.mode === 'floorComplete') {
      loadFloor(state.floor + 1, state.seed, true);
      state.mode = 'playing';
      audio?.playCompassPulse();
    } else if (state.mode === 'gameOver') {
      loadFloor(1, state.seed, false);
      state.mode = 'playing';
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
    }
  }

  function restartAction() {
    if (state.mode === 'title') return;
    if (state.mode === 'gameOver' || state.mode === 'floorComplete') {
      loadFloor(1, state.seed, false);
    } else {
      state.score = state.floorStartScore;
      loadFloor(state.floor, state.seed, true);
    }
    state.mode = 'playing';
  }

  function handlePointerMove(x, y) {
    const buttons = getInteractiveButtons(state);
    let found = null;
    for (const btn of buttons) {
      if (btn.enabled && x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        found = btn.id;
        break;
      }
    }
    state.hoveredButtonId = found;
  }

  function handlePointerClick(x, y) {
    const buttons = getInteractiveButtons(state);
    for (const btn of buttons) {
      if (btn.enabled && x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        if (btn.id === 'pulse') triggerPulseAction();
        else if (btn.id === 'chalk') dropChalkAction();
        else if (btn.id === 'pause' || btn.id === 'resume') togglePauseAction();
        else if (btn.id === 'mute') toggleMuteAction();
        else if (btn.id === 'start' || btn.id === 'nextFloor') startOrAdvanceAction();
        else if (btn.id === 'restart') restartAction();
        else if (btn.id === 'restartRun') {
          loadFloor(1, state.seed, false);
          state.mode = 'playing';
        }
        return;
      }
    }

    // Clicking inside the maze viewport during play computes a corridor waypoint path
    const vp = LAYOUT.viewport;
    if (state.mode === 'playing' && x >= vp.x && x <= vp.x + vp.w && y >= vp.y && y <= vp.y + vp.h) {
      const worldX = x - vp.x + state.camera.x;
      const worldY = y - vp.y + state.camera.y;
      const cx = Math.floor(worldX / TILE_SIZE);
      const cy = Math.floor(worldY / TILE_SIZE);
      if (
        cy >= 0 &&
        cy < state.maze.rows &&
        cx >= 0 &&
        cx < state.maze.cols &&
        state.maze.grid[cy][cx] === TILE.FLOOR
      ) {
        const startCell = getPlayerCell(state.player);
        const lockedSet = new Set(
          state.maze.gates.filter((g) => !g.unlocked).map((g) => cellKey(g.x, g.y))
        );
        // Allow clicking a locked gate directly when carrying a brass key so the keeper walks up and unlocks it
        if (state.player.keysHeld > 0) {
          lockedSet.delete(cellKey(cx, cy));
        }
        const cellPath = findShortestPath(state.maze.grid, startCell, { x: cx, y: cy }, lockedSet);
        if (cellPath && cellPath.length > 1) {
          state.player.waypointPath = cellPath.slice(1).map((c) => ({
            x: (c.x + 0.5) * TILE_SIZE,
            y: (c.y + 0.5) * TILE_SIZE,
          }));
          state.player.waypointPath[state.player.waypointPath.length - 1] = { x: worldX, y: worldY };
          state.player.waypoint = { x: worldX, y: worldY };
          spawnParticles(worldX, worldY, '#7ef5dc', 7);
        } else if (startCell.x === cx && startCell.y === cy) {
          state.player.waypointPath = [{ x: worldX, y: worldY }];
          state.player.waypoint = { x: worldX, y: worldY };
          spawnParticles(worldX, worldY, '#7ef5dc', 7);
        } else {
          addToast(worldX, worldY, 'PATH BLOCKED BY GATE', PALETTE.textWarn);
        }
      }
    }
  }

  function updateInteractions() {
    const { maze, player, lantern } = state;

    // Collect Brass Keys
    for (const keyItem of maze.keys) {
      if (keyItem.collected) continue;
      const kx = (keyItem.x + 0.5) * TILE_SIZE;
      const ky = (keyItem.y + 0.5) * TILE_SIZE;
      if (Math.hypot(player.x - kx, player.y - ky) <= PLAYER_CONFIG.pickupRadius) {
        keyItem.collected = true;
        player.keysHeld += 1;
        player.keysCollectedTotal += 1;
        state.score += 100;
        spawnParticles(kx, ky, PALETTE.keyGold, 16);
        addToast(kx, ky, '+1 BRASS KEY', PALETTE.keyGold);
        audio?.playKeyPickup();
      }
    }

    // Collect Oil Flasks
    for (const oil of maze.oilFlasks) {
      if (oil.collected) continue;
      const ox = (oil.x + 0.5) * TILE_SIZE;
      const oy = (oil.y + 0.5) * TILE_SIZE;
      if (Math.hypot(player.x - ox, player.y - oy) <= PLAYER_CONFIG.pickupRadius) {
        oil.collected = true;
        const gained = refuelLantern(lantern);
        state.score += 50;
        spawnParticles(ox, oy, PALETTE.oilAmber, 16);
        addToast(ox, oy, `+${gained}% LANTERN OIL`, PALETTE.oilAmber);
        audio?.playOilPickup();
      }
    }

    // Unlock cardinally adjacent Iron Gates when holding a brass key
    const playerCell = getPlayerCell(player);
    for (const gate of maze.gates) {
      if (gate.unlocked) continue;
      const gx = (gate.x + 0.5) * TILE_SIZE;
      const gy = (gate.y + 0.5) * TILE_SIZE;
      const manhattan = Math.abs(playerCell.x - gate.x) + Math.abs(playerCell.y - gate.y);
      if (
        player.keysHeld > 0 &&
        manhattan <= 1 &&
        Math.hypot(player.x - gx, player.y - gy) <= PLAYER_CONFIG.gateUnlockRadius
      ) {
        gate.unlocked = true;
        player.keysHeld -= 1;
        state.score += 150;
        spawnParticles(gx, gy, PALETTE.exitGold, 22);
        addToast(gx, gy, 'IRON GATE UNLOCKED', PALETTE.keyGold);
        audio?.playGateUnlock();
      }
    }

    // Check Exit Stair arrival
    const ex = (maze.exit.x + 0.5) * TILE_SIZE;
    const ey = (maze.exit.y + 0.5) * TILE_SIZE;
    if (Math.hypot(player.x - ex, player.y - ey) <= 22) {
      spawnParticles(ex, ey, PALETTE.exitGold, 28);
      completeCurrentFloor();
    }
  }

  function update(dt, moveAxis) {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    state.timeSec += clampedDt;

    // Update ambient particles & toasts even on summary screen for smooth finish feel
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.vx *= Math.exp(-4.5 * clampedDt);
      p.vy *= Math.exp(-4.5 * clampedDt);
      p.life -= clampedDt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.toasts.length - 1; i >= 0; i--) {
      const t = state.toasts[i];
      t.y -= 18 * clampedDt;
      t.life -= clampedDt;
      if (t.life <= 0) state.toasts.splice(i, 1);
    }

    if (state.mode !== 'playing') return;

    const events = updatePlayer(state.player, state.maze, state.lantern, moveAxis, clampedDt);
    const isMoving = Math.hypot(state.player.vx, state.player.vy) > 12;

    updateLantern(state.lantern, clampedDt, isMoving);
    updateWater(state.water, clampedDt);
    revealAroundPlayer(state.archiveMap, state.maze, state.player.x, state.player.y, state.lantern, false);
    updateArchiveMap(state.archiveMap, clampedDt);

    if (events.stepped) {
      audio?.playStep(getWaterFraction(state.water) > 0.45);
    }
    if (events.enteredDeadEnd) {
      audio?.playDeadEndDrip();
    }
    if (events.bumpedGate && state.player.keysHeld === 0 && state.player.blockedBumpCooldown <= 0) {
      state.player.blockedBumpCooldown = 1.4;
      addToast(state.player.x, state.player.y, 'NEEDS BRASS KEY', PALETTE.textWarn);
      audio?.playGateLocked();
    }

    updateInteractions();

    // Smooth camera tracking
    const targetCam = computeTargetCamera(state.maze, state.player);
    const smooth = 1 - Math.exp(-9 * clampedDt);
    state.camera.x += (targetCam.x - state.camera.x) * smooth;
    state.camera.y += (targetCam.y - state.camera.y) * smooth;

    if (state.water.flooded && state.mode === 'playing') {
      if (state.score > state.bestScore) {
        state.bestScore = state.score;
        saveBestScore(state.bestScore);
      }
      state.mode = 'gameOver';
      audio?.playFloodLoss();
    }
  }

  function render(ctx) {
    const renderState = {
      ...state,
      waterFraction: getWaterFraction(state.water),
    };
    renderMazeViewport(ctx, renderState);
    renderHud(ctx, renderState, state.hoveredButtonId);
  }

  // Initialize Floor 1 immediately so even the title screen showcases the illuminated archive
  loadFloor(startFloor, seed, false);

  return {
    state,
    loadFloor,
    completeCurrentFloor,
    triggerPulseAction,
    dropChalkAction,
    togglePauseAction,
    toggleMuteAction,
    startOrAdvanceAction,
    restartAction,
    handlePointerMove,
    handlePointerClick,
    update,
    render,
  };
}

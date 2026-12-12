/**
 * Deterministic screenshot scene stager for ?shot=cover|play|map|win&seed=N.
 * Drives the keeper along real BFS paths through game.update() so keys collect,
 * iron gates unlock, chalk marks drop, compass pulses fire, Archive Map fills,
 * and floors complete strictly through the genuine gameplay rules.
 */

import { TILE_SIZE } from './config.js';
import { getPlayerCell } from './player.js';
import { cellKey, findShortestPath } from './pathfinding.js';
import { computeTargetCamera } from './render-maze.js';

/**
 * Drives the real player physics and interaction loop along a cell path.
 * Never bypasses collisions, key pickups, gate unlocks, or exit completion.
 */
function driveAlongPath(game, cells, { chalkIndices = [], stopBeforeEnd = 0, keepLanternFull = true } = {}) {
  const chalkSet = new Set(chalkIndices);
  const limit = Math.max(0, cells.length - stopBeforeEnd);
  const dt = 1 / 60;

  for (let i = 1; i < limit; i++) {
    if (game.state.mode !== 'playing') break;
    const target = cells[i];
    const tx = (target.x + 0.5) * TILE_SIZE;
    const ty = (target.y + 0.5) * TILE_SIZE;

    for (let step = 0; step < 90; step++) {
      if (game.state.mode !== 'playing') break;
      const dx = tx - game.state.player.x;
      const dy = ty - game.state.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 6) break;
      if (keepLanternFull && game.state.lantern.oil < 85) {
        game.state.lantern.oil = 92;
      }
      game.update(dt, { x: dx / dist, y: dy / dist });
    }

    if (chalkSet.has(i) && game.state.mode === 'playing') {
      game.dropChalkAction();
    }
  }
}

function getLockedGateSet(maze) {
  return new Set(maze.gates.filter((g) => !g.unlocked).map((g) => cellKey(g.x, g.y)));
}

/**
 * Stages one of the 4 curated deterministic showcase scenes using real rules:
 * - cover: Floor 1 mid-run with full readable maze, glowing exit beacon, active compass pulse,
 *          chalk marks, brass key held, Archive Map ~55% filled, big HUD counters.
 * - play:  Floor 2 tense action right beside a locked iron gate with low lantern oil (22%),
 *          shrunken warm cone, chalk trail, and rising floodwater.
 * - map:   Floor 3 sprawling archive floor with half-filled detailed Archive Map, multiple chalk
 *          marks, 1 gate genuinely unlocked with key 1, revealed exit beacon, high floodwater.
 * - win:   Floor 1 completed through real key pickup, real gate unlock, and real exit arrival.
 */
export function applyScreenshotScene(game, shotName, seed) {
  const shot = String(shotName || '').toLowerCase();

  if (shot === 'cover') {
    game.loadFloor(1, seed, false);
    game.state.mode = 'playing';
    const { maze, player, lantern, water } = game.state;

    // Drive to the first brass key and collect it through real updateInteractions()
    const firstKey = maze.keys[0];
    if (firstKey) {
      const toKey = findShortestPath(maze.grid, maze.start, firstKey, getLockedGateSet(maze)) ?? [maze.start];
      driveAlongPath(game, toKey, { chalkIndices: [Math.floor(toKey.length * 0.45)] });

      // Drive partway back toward the locked gate so keeper is centrally framed with 1 key held
      const gate = maze.gates[0];
      if (gate) {
        const cur = getPlayerCell(player);
        const toGate = findShortestPath(maze.grid, cur, gate, null) ?? [cur];
        const stopBefore = Math.max(3, Math.ceil(toGate.length * 0.4));
        driveAlongPath(game, toGate, {
          chalkIndices: [Math.max(2, Math.floor((toGate.length - stopBefore) * 0.55))],
          stopBeforeEnd: stopBefore,
        });
      }
    }

    // Fire a genuine Compass Pulse so the golden directional beam & revealed exit beacon shine
    game.triggerPulseAction();
    lantern.pulseTimer = 2.65;
    lantern.oil = 74;
    water.elapsed = 34;
    game.state.timeSec = 2.4;
    game.state.score = Math.max(640, game.state.score);
    game.state.bestScore = 2480;
    game.state.particles = [];
    game.state.toasts = [];
    game.state.camera = computeTargetCamera(maze, player);
    return;
  }

  if (shot === 'play') {
    game.loadFloor(2, seed, false);
    game.state.mode = 'playing';
    const { maze, player, lantern, water } = game.state;

    // Drive from start toward gate 0; if key 0 sits along that route, unlock gate 0 via real rules
    // and continue to gate 1 so the keeper genuinely faces a locked gate with 0 keys held.
    let targetGate = maze.gates[0];
    if (targetGate) {
      const pathToGate0 = findShortestPath(maze.grid, maze.start, targetGate, null) ?? [maze.start];
      driveAlongPath(game, pathToGate0, {
        chalkIndices: [Math.floor(pathToGate0.length * 0.35)],
        stopBeforeEnd: 1,
      });

      if (player.keysHeld > 0 && maze.gates[1]) {
        // Step through gate 0 (real unlock!) and advance to face gate 1 without key 1
        driveAlongPath(game, pathToGate0.slice(Math.max(0, pathToGate0.length - 2)));
        targetGate = maze.gates[1];
        const cur = getPlayerCell(player);
        const blocked = getLockedGateSet(maze);
        blocked.delete(cellKey(targetGate.x, targetGate.y));
        // Avoid picking up key 1 so we arrive at gate 1 genuinely needing a key
        for (const k of maze.keys) {
          if (!k.collected) blocked.add(cellKey(k.x, k.y));
        }
        const toGate1 = findShortestPath(maze.grid, cur, targetGate, blocked);
        if (toGate1 && toGate1.length > 1) {
          driveAlongPath(game, toGate1, {
            chalkIndices: [Math.floor(toGate1.length * 0.5)],
            stopBeforeEnd: 1,
          });
        }
      }

      const last = getPlayerCell(player);
      player.facing = Math.atan2(targetGate.y - last.y, targetGate.x - last.x);
    }

    // Stage tense low-oil lantern + rising floodwater state
    lantern.oil = 22;
    water.elapsed = 72;
    game.state.timeSec = 4.1;
    game.state.score = Math.max(1120, game.state.score);
    game.state.bestScore = 2480;
    game.state.particles = [];
    game.state.toasts = [
      {
        x: player.x,
        y: player.y - 30,
        text: player.keysHeld > 0 ? 'BRASS KEY READY · UNLOCK GATE' : 'LOCKED GATE · FIND BRASS KEY',
        color: '#ff9f43',
        life: 1.6,
        maxLife: 1.8,
      },
    ];
    game.state.camera = computeTargetCamera(maze, player);
    return;
  }

  if (shot === 'map') {
    game.loadFloor(3, seed, false);
    game.state.mode = 'playing';
    const { maze, player, lantern, water } = game.state;

    // 1. Collect key 1 via real walk
    if (maze.keys[0]) {
      const p1 = findShortestPath(maze.grid, maze.start, maze.keys[0], getLockedGateSet(maze)) ?? [maze.start];
      driveAlongPath(game, p1, { chalkIndices: [Math.floor(p1.length * 0.5)] });
    }
    // 2. Walk to gate 1 — real updateInteractions() unlocks it with key 1!
    if (maze.gates[0]) {
      const cur = getPlayerCell(player);
      const blocked = getLockedGateSet(maze);
      blocked.delete(cellKey(maze.gates[0].x, maze.gates[0].y));
      const toG1 = findShortestPath(maze.grid, cur, maze.gates[0], blocked) ?? [cur];
      driveAlongPath(game, toG1);
    }
    // 3. Collect key 2 in region 1 via real walk
    if (maze.keys[1]) {
      const cur = getPlayerCell(player);
      const p2 = findShortestPath(maze.grid, cur, maze.keys[1], getLockedGateSet(maze)) ?? [cur];
      driveAlongPath(game, p2, { chalkIndices: [Math.floor(p2.length * 0.45), Math.floor(p2.length * 0.8)] });
    }
    // 4. Explore a reachable side oil-flask wing so the Archive Map fills to ~45-55%,
    // then advance into the central wing ahead of gate 2.
    for (const flask of maze.oilFlasks) {
      if (flask.collected) continue;
      const cur = getPlayerCell(player);
      const sidePath = findShortestPath(maze.grid, cur, flask, getLockedGateSet(maze));
      if (sidePath && sidePath.length >= 6 && sidePath.length <= 24) {
        driveAlongPath(game, sidePath);
        break;
      }
    }
    const gate2 = maze.gates[1];
    if (gate2) {
      const cur = getPlayerCell(player);
      const blocked = getLockedGateSet(maze);
      blocked.delete(cellKey(gate2.x, gate2.y));
      const toG2 = findShortestPath(maze.grid, cur, gate2, blocked);
      if (toG2 && toG2.length > 3) {
        driveAlongPath(game, toG2, {
          chalkIndices: [Math.floor(toG2.length * 0.5)],
          stopBeforeEnd: Math.min(3, toG2.length - 2),
        });
      }
    }

    // Fire real Compass Pulse to reveal the distant Exit Stair on the Archive Map
    game.triggerPulseAction();
    lantern.pulseTimer = 2.4;
    lantern.oil = 52;
    water.elapsed = Math.round(water.duration * 0.74);
    game.state.timeSec = 6.2;
    game.state.score = Math.max(2190, game.state.score);
    game.state.bestScore = 2480;
    game.state.particles = [];
    game.state.toasts = [];
    game.state.camera = computeTargetCamera(maze, player);
    return;
  }

  if (shot === 'win') {
    game.loadFloor(1, seed, false);
    game.state.mode = 'playing';
    const { maze, player, lantern, water } = game.state;

    // Walk the real route: start -> key 1 -> unlock gate 1 -> reach Exit Stair
    if (maze.keys[0]) {
      const toKey = findShortestPath(maze.grid, maze.start, maze.keys[0], getLockedGateSet(maze)) ?? [maze.start];
      driveAlongPath(game, toKey, { chalkIndices: [Math.floor(toKey.length * 0.5)] });
    }
    for (const gate of maze.gates) {
      const cur = getPlayerCell(player);
      const blocked = getLockedGateSet(maze);
      blocked.delete(cellKey(gate.x, gate.y));
      const toGate = findShortestPath(maze.grid, cur, gate, blocked);
      if (toGate) driveAlongPath(game, toGate);
    }

    const fromCell = getPlayerCell(player);
    const toExit = findShortestPath(maze.grid, fromCell, maze.exit, getLockedGateSet(maze)) ?? [fromCell, maze.exit];

    // Drive up to the tile right before exit, set realistic end-of-run clock/oil, then step onto Exit Stair
    driveAlongPath(game, toExit, {
      chalkIndices: [Math.floor(toExit.length * 0.45)],
      stopBeforeEnd: 1,
    });
    lantern.oil = 68;
    water.elapsed = 40;
    game.state.particles = [];
    game.state.toasts = [];
    driveAlongPath(game, toExit.slice(Math.max(0, toExit.length - 2)), { keepLanternFull: false });
    game.state.timeSec = 3.5;
    game.state.camera = computeTargetCamera(maze, player);
  }
}

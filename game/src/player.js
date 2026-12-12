/**
 * Smooth continuous player movement, circle-vs-tile wall & locked-gate
 * collision resolution, step counting, dead-end proximity feel, and mouse waypoint steering.
 */

import { PLAYER_CONFIG, TILE, TILE_SIZE } from './config.js';
import { isLanternLow } from './lantern.js';

export function createPlayer(maze) {
  return {
    x: (maze.start.x + 0.5) * TILE_SIZE,
    y: (maze.start.y + 0.5) * TILE_SIZE,
    vx: 0,
    vy: 0,
    facing: 0,
    radius: PLAYER_CONFIG.radius,
    steps: 0,
    stepAccumulator: 0,
    stridePhase: 0,
    keysHeld: 0,
    keysCollectedTotal: 0,
    chalkCharges: maze.spec.chalkCount,
    waypoint: null,
    waypointPath: [],
    deadEndSense: 0,
    deadEndCooldown: 0,
    blockedBumpCooldown: 0,
  };
}

export function getPlayerCell(player) {
  return {
    x: Math.floor(player.x / TILE_SIZE),
    y: Math.floor(player.y / TILE_SIZE),
  };
}

function isSolidTile(maze, cx, cy) {
  if (cy < 0 || cy >= maze.rows || cx < 0 || cx >= maze.cols) return true;
  if (maze.grid[cy][cx] !== TILE.FLOOR) return true;
  for (const gate of maze.gates) {
    if (!gate.unlocked && gate.x === cx && gate.y === cy) return true;
  }
  return false;
}

/**
 * Resolves circle-vs-AABB collisions against surrounding solid walls and locked gates
 * so the player glides smoothly around bookshelf corners without snagging.
 */
function resolveWallCollisions(player, maze) {
  const r = player.radius;
  const minCx = Math.floor((player.x - r) / TILE_SIZE) - 1;
  const maxCx = Math.floor((player.x + r) / TILE_SIZE) + 1;
  const minCy = Math.floor((player.y - r) / TILE_SIZE) - 1;
  const maxCy = Math.floor((player.y + r) / TILE_SIZE) + 1;

  let bumpedLockedGate = null;

  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      if (!isSolidTile(maze, cx, cy)) continue;
      const rx = cx * TILE_SIZE;
      const ry = cy * TILE_SIZE;
      const closestX = Math.max(rx, Math.min(player.x, rx + TILE_SIZE));
      const closestY = Math.max(ry, Math.min(player.y, ry + TILE_SIZE));
      const dx = player.x - closestX;
      const dy = player.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < r * r) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = r - dist;
          player.x += (dx / dist) * push;
          player.y += (dy / dist) * push;
        } else {
          player.x += r * 0.5;
        }
        // Track whether collision touched a locked gate for instant feedback
        for (const gate of maze.gates) {
          if (!gate.unlocked && gate.x === cx && gate.y === cy) {
            bumpedLockedGate = gate;
          }
        }
      }
    }
  }

  return bumpedLockedGate;
}

/**
 * Updates player velocity, position, collisions, step tally, and dead-end sense.
 * Returns events fired during this frame (stepped, bumpedGate, enteredDeadEnd).
 */
export function updatePlayer(player, maze, lantern, moveAxis, dt) {
  const events = {
    stepped: false,
    bumpedGate: null,
    enteredDeadEnd: false,
  };

  if (player.deadEndCooldown > 0) player.deadEndCooldown = Math.max(0, player.deadEndCooldown - dt);
  if (player.blockedBumpCooldown > 0) player.blockedBumpCooldown = Math.max(0, player.blockedBumpCooldown - dt);

  let ax = moveAxis.x;
  let ay = moveAxis.y;

  // Keyboard input takes priority and cancels any active mouse waypoint route
  if (Math.abs(ax) > 0.05 || Math.abs(ay) > 0.05) {
    player.waypoint = null;
    player.waypointPath = [];
  } else if (player.waypointPath.length > 0 || player.waypoint) {
    const activeTarget = player.waypointPath.length > 0 ? player.waypointPath[0] : player.waypoint;
    const dx = activeTarget.x - player.x;
    const dy = activeTarget.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 11) {
      if (player.waypointPath.length > 0) {
        player.waypointPath.shift();
        if (player.waypointPath.length === 0) player.waypoint = null;
      } else {
        player.waypoint = null;
      }
    } else {
      ax = dx / dist;
      ay = dy / dist;
    }
  }

  const mag = Math.hypot(ax, ay);
  if (mag > 1) {
    ax /= mag;
    ay /= mag;
  }

  const speedMultiplier = isLanternLow(lantern) ? PLAYER_CONFIG.lowOilSpeedFactor : 1.0;
  const maxSpeed = PLAYER_CONFIG.baseMaxSpeed * speedMultiplier;

  if (mag > 0.01) {
    player.vx += ax * PLAYER_CONFIG.acceleration * dt;
    player.vy += ay * PLAYER_CONFIG.acceleration * dt;
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > maxSpeed) {
      player.vx = (player.vx / speed) * maxSpeed;
      player.vy = (player.vy / speed) * maxSpeed;
    }
    const targetAngle = Math.atan2(ay, ax);
    let diff = targetAngle - player.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.facing += diff * Math.min(1, dt * 14);
  } else {
    const damp = Math.exp(-PLAYER_CONFIG.friction * dt);
    player.vx *= damp;
    player.vy *= damp;
    if (Math.hypot(player.vx, player.vy) < 4) {
      player.vx = 0;
      player.vy = 0;
    }
  }

  const prevX = player.x;
  const prevY = player.y;

  // Substep movement so fast frames never tunnel through corners
  const substeps = 2;
  const subDt = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    player.x += player.vx * subDt;
    player.y += player.vy * subDt;
    const gate = resolveWallCollisions(player, maze);
    if (gate && !events.bumpedGate) events.bumpedGate = gate;
  }

  const movedDist = Math.hypot(player.x - prevX, player.y - prevY);
  if (movedDist > 0.1) {
    player.stepAccumulator += movedDist;
    player.stridePhase += movedDist * 0.14;
    if (player.stepAccumulator >= PLAYER_CONFIG.stepDistancePx) {
      player.stepAccumulator -= PLAYER_CONFIG.stepDistancePx;
      player.steps += 1;
      events.stepped = true;
    }
  }

  // Dead-end proximity feel: ramps smoothly as you walk into a dead-end alcove
  const cell = getPlayerCell(player);
  const depth = maze.deadEndDepth[cell.y]?.[cell.x] ?? -1;
  const targetSense = depth === 0 ? 1.0 : depth === 1 ? 0.6 : depth === 2 ? 0.3 : 0;
  const wasLow = player.deadEndSense < 0.35;
  player.deadEndSense += (targetSense - player.deadEndSense) * Math.min(1, dt * 6);
  if (wasLow && targetSense >= 0.6 && player.deadEndCooldown <= 0) {
    events.enteredDeadEnd = true;
    player.deadEndCooldown = 2.6;
  }

  return events;
}

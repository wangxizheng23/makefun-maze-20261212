/**
 * Grid pathfinding, BFS distance maps, dead-end proximity detection,
 * and key-gate state-space solvability verification.
 */

import { TILE } from './config.js';

export const CARDINAL_DIRS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

export function cellKey(cx, cy) {
  return `${cx},${cy}`;
}

export function isWalkableCell(grid, cx, cy, blockedSet = null) {
  if (cy < 0 || cy >= grid.length || cx < 0 || cx >= grid[0].length) return false;
  if (grid[cy][cx] !== TILE.FLOOR) return false;
  if (blockedSet && blockedSet.has(cellKey(cx, cy))) return false;
  return true;
}

/**
 * Runs BFS from start {x, y}, returning dist map and parent pointers.
 */
export function runGridBfs(grid, start, blockedSet = null) {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = Array.from({ length: rows }, () => new Int32Array(cols).fill(-1));
  const parent = new Map();
  const queue = [{ x: start.x, y: start.y }];
  dist[start.y][start.x] = 0;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const nextDist = dist[cur.y][cur.x] + 1;
    for (const dir of CARDINAL_DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (!isWalkableCell(grid, nx, ny, blockedSet)) continue;
      if (dist[ny][nx] !== -1) continue;
      dist[ny][nx] = nextDist;
      parent.set(cellKey(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }

  return { dist, parent, visitedOrder: queue };
}

/**
 * Returns shortest cell path [{x, y}, ...] from start to goal, or null if unreachable.
 */
export function findShortestPath(grid, start, goal, blockedSet = null) {
  const { dist, parent } = runGridBfs(grid, start, blockedSet);
  if (dist[goal.y]?.[goal.x] === -1 || dist[goal.y]?.[goal.x] === undefined) {
    return null;
  }
  const path = [];
  let cur = { x: goal.x, y: goal.y };
  while (cur) {
    path.push(cur);
    if (cur.x === start.x && cur.y === start.y) break;
    cur = parent.get(cellKey(cur.x, cur.y)) ?? null;
  }
  path.reverse();
  return path;
}

/**
 * Marks dead-end cells (degree <= 1 open neighbors, excluding start & exit)
 * and computes distance-to-nearest-dead-end so players can "feel" a dead end approaching.
 */
export function computeDeadEndMap(grid, start, exit) {
  const rows = grid.length;
  const cols = grid[0].length;
  const isDeadEnd = Array.from({ length: rows }, () => new Uint8Array(cols));
  const deadEndDepth = Array.from({ length: rows }, () => new Int16Array(cols).fill(-1));
  const queue = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE.FLOOR) continue;
      if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
      let neighbors = 0;
      for (const d of CARDINAL_DIRS) {
        if (grid[y + d.dy][x + d.dx] === TILE.FLOOR) neighbors++;
      }
      if (neighbors <= 1) {
        isDeadEnd[y][x] = 1;
        deadEndDepth[y][x] = 0;
        queue.push({ x, y });
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curDepth = deadEndDepth[cur.y][cur.x];
    if (curDepth >= 2) continue;
    for (const d of CARDINAL_DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (grid[ny]?.[nx] !== TILE.FLOOR) continue;
      if (deadEndDepth[ny][nx] !== -1) continue;
      // Only propagate along narrow corridor tips (degree 2), stopping at junctions
      let deg = 0;
      for (const d2 of CARDINAL_DIRS) {
        if (grid[ny + d2.dy]?.[nx + d2.dx] === TILE.FLOOR) deg++;
      }
      if (deg <= 2) {
        deadEndDepth[ny][nx] = curDepth + 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return { isDeadEnd, deadEndDepth };
}

/**
 * Simulates a real player picking up keys and unlocking gates to verify that
 * every generated floor is 100% solvable and keys are reachable before gates.
 */
export function verifyMazeSolvable(maze) {
  const remainingKeys = new Map(maze.keys.map((k) => [cellKey(k.x, k.y), k]));
  const lockedGates = new Map(maze.gates.map((g) => [cellKey(g.x, g.y), g]));
  let heldKeys = 0;
  let unlockedCount = 0;
  let progress = true;

  while (progress) {
    progress = false;
    const blocked = new Set(lockedGates.keys());
    const { dist } = runGridBfs(maze.grid, maze.start, blocked);

    // Collect every reachable key
    for (const [kStr, keyItem] of Array.from(remainingKeys.entries())) {
      if (dist[keyItem.y][keyItem.x] >= 0) {
        remainingKeys.delete(kStr);
        heldKeys++;
        progress = true;
      }
    }

    // Unlock any gate adjacent to a reachable corridor cell if we hold a key
    if (heldKeys > 0) {
      for (const [gStr, gate] of Array.from(lockedGates.entries())) {
        let adjacentReachable = false;
        for (const d of CARDINAL_DIRS) {
          const nx = gate.x + d.dx;
          const ny = gate.y + d.dy;
          if (dist[ny]?.[nx] >= 0) {
            adjacentReachable = true;
            break;
          }
        }
        if (adjacentReachable && heldKeys > 0) {
          lockedGates.delete(gStr);
          heldKeys--;
          unlockedCount++;
          progress = true;
          break;
        }
      }
    }
  }

  const finalBlocked = new Set(lockedGates.keys());
  const { dist: finalDist } = runGridBfs(maze.grid, maze.start, finalBlocked);
  const exitReachable = finalDist[maze.exit.y][maze.exit.x] >= 0;

  return {
    solvable: exitReachable && lockedGates.size === 0,
    exitReachable,
    exitDistance: finalDist[maze.exit.y][maze.exit.x],
    unlockedGates: unlockedCount,
    totalGates: maze.gates.length,
    uncollectedKeys: remainingKeys.size,
  };
}

/**
 * Procedural maze generator for The Lantern Archive.
 * Builds a spanning-tree bookshelf labyrinth, partitions the main route with
 * locked iron gates, hides brass keys on off-route branches in prior regions,
 * adds intra-region shortcut loops (never bypassing a gate), places oil flasks,
 * and decorates perimeter water channels & shelf book spines.
 */

import { TILE, getFloorSpec } from './config.js';
import { createSeededRng } from './random.js';
import { CARDINAL_DIRS, cellKey, computeDeadEndMap, findShortestPath, runGridBfs } from './pathfinding.js';

function countFloorNeighbors(grid, x, y) {
  let count = 0;
  for (const d of CARDINAL_DIRS) {
    if (grid[y + d.dy]?.[x + d.dx] === TILE.FLOOR) count++;
  }
  return count;
}

/**
 * Determines whether a corridor cell is a clean horizontal or vertical bridge
 * (two opposite walls, two opposite open corridors) ideal for an iron gate.
 */
function getGateOrientation(grid, x, y) {
  const n = grid[y - 1]?.[x] === TILE.FLOOR;
  const s = grid[y + 1]?.[x] === TILE.FLOOR;
  const w = grid[y]?.[x - 1] === TILE.FLOOR;
  const e = grid[y]?.[x + 1] === TILE.FLOOR;
  if (n && s && !w && !e) return 'horizontal';
  if (w && e && !n && !s) return 'vertical';
  return null;
}

/**
 * Generates a complete, guaranteed-solvable archive floor for (seed, floorNumber).
 */
export function generateArchiveFloor(seed, floorNumber) {
  const spec = getFloorSpec(floorNumber);
  const floorSeed = ((seed * 2654435761) ^ (floorNumber * 374761393)) >>> 0;
  const rng = createSeededRng(floorSeed);

  const cols = spec.cols;
  const rows = spec.rows;
  const grid = Array.from({ length: rows }, () => new Uint8Array(cols).fill(TILE.WALL));

  // Step 1: Carve a spanning-tree maze on odd coordinates using randomized DFS
  // with slight corridor inertia so bookshelves form crisp library aisles.
  const start = { x: 1, y: 1 };
  grid[start.y][start.x] = TILE.FLOOR;
  const stack = [{ x: start.x, y: start.y, lastDir: -1 }];

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const candidates = [];
    for (let i = 0; i < CARDINAL_DIRS.length; i++) {
      const d = CARDINAL_DIRS[i];
      const nx = top.x + d.dx * 2;
      const ny = top.y + d.dy * 2;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[ny][nx] === TILE.WALL) {
        candidates.push({ nx, ny, wx: top.x + d.dx, wy: top.y + d.dy, dirIdx: i });
      }
    }
    if (candidates.length === 0) {
      stack.pop();
      continue;
    }

    // 45% chance to continue straight for cleaner bookshelf corridors
    let chosen = null;
    if (top.lastDir !== -1 && rng.next() < 0.45) {
      chosen = candidates.find((c) => c.dirIdx === top.lastDir) ?? null;
    }
    if (!chosen) {
      chosen = rng.pick(candidates);
    }

    grid[chosen.wy][chosen.wx] = TILE.FLOOR;
    grid[chosen.ny][chosen.nx] = TILE.FLOOR;
    stack.push({ x: chosen.nx, y: chosen.ny, lastDir: chosen.dirIdx });
  }

  // Step 2: Pick the exit stair as a deep far-corner cell maximizing distance from start.
  const startBfs = runGridBfs(grid, start);
  let exit = { x: cols - 2, y: rows - 2 };
  let bestScore = -1;
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const d = startBfs.dist[y][x];
      if (d <= 0) continue;
      // Favor cells far in both graph distance and Manhattan separation
      const score = d * 1.4 + (x + y) * 0.45;
      if (score > bestScore) {
        bestScore = score;
        exit = { x, y };
      }
    }
  }

  // Step 3: Trace the unique tree path from start to exit and choose bridge tiles for gates.
  const mainPath = findShortestPath(grid, start, exit);
  const mainPathSet = new Set(mainPath.map((p) => cellKey(p.x, p.y)));
  const bridgeCandidates = [];
  for (let i = 3; i < mainPath.length - 3; i++) {
    const cell = mainPath[i];
    const orientation = getGateOrientation(grid, cell.x, cell.y);
    if (orientation) {
      bridgeCandidates.push({ index: i, x: cell.x, y: cell.y, orientation });
    }
  }

  const gates = [];
  const targetGates = Math.min(spec.gateCount, bridgeCandidates.length);
  if (targetGates > 0) {
    for (let g = 0; g < targetGates; g++) {
      const idealPathIdx = Math.floor(((g + 1) / (targetGates + 1)) * (mainPath.length - 2));
      let best = null;
      let bestDelta = Infinity;
      for (const cand of bridgeCandidates) {
        if (gates.some((existing) => Math.abs(existing.pathIndex - cand.index) < 5)) continue;
        const delta = Math.abs(cand.index - idealPathIdx);
        if (delta < bestDelta) {
          bestDelta = delta;
          best = cand;
        }
      }
      if (best) {
        gates.push({
          id: `gate-${gates.length + 1}`,
          x: best.x,
          y: best.y,
          orientation: best.orientation,
          pathIndex: best.index,
          unlocked: false,
          unlockAnim: 0,
        });
      }
    }
    gates.sort((a, b) => a.pathIndex - b.pathIndex);
  }

  // Step 4: Partition the spanning tree by removing gate cells so we know every cell's
  // progression region (0 = before gate 1, 1 = between gate 1 and gate 2, ..., K = after last gate).
  const gateSet = new Set(gates.map((g) => cellKey(g.x, g.y)));
  const regionMap = Array.from({ length: rows }, () => new Int16Array(cols).fill(-1));
  const regionCells = [];

  const seedsForRegions = [start];
  for (const gate of gates) {
    // Find the next cell along mainPath right after this gate
    const nextCell = mainPath[gate.pathIndex + 1];
    if (nextCell) seedsForRegions.push(nextCell);
  }

  for (let r = 0; r < seedsForRegions.length; r++) {
    const seedCell = seedsForRegions[r];
    const bfs = runGridBfs(grid, seedCell, gateSet);
    const list = [];
    for (const c of bfs.visitedOrder) {
      if (regionMap[c.y][c.x] === -1) {
        regionMap[c.y][c.x] = r;
        list.push(c);
      }
    }
    regionCells.push(list);
  }

  // Step 5: Place one brass key per gate inside its preceding region (or earlier),
  // prioritizing deep off-route branches so finding keys rewards real exploration.
  const occupied = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y), ...gateSet]);
  const keys = [];

  for (let i = 0; i < gates.length; i++) {
    const pool = [];
    // Prefer region i (directly preceding gate i), fall back to union of 0..i
    const primary = regionCells[i] ?? [];
    for (const c of primary) {
      if (!occupied.has(cellKey(c.x, c.y))) pool.push(c);
    }
    if (pool.length === 0) {
      for (let r = 0; r <= i; r++) {
        for (const c of regionCells[r] ?? []) {
          if (!occupied.has(cellKey(c.x, c.y))) pool.push(c);
        }
      }
    }

    // Score candidates by how far off-route they sit + dead-end bonus
    let bestCell = null;
    let bestKeyScore = -Infinity;
    for (const c of pool) {
      const onMain = mainPathSet.has(cellKey(c.x, c.y));
      const deg = countFloorNeighbors(grid, c.x, c.y);
      const dStart = startBfs.dist[c.y][c.x];
      // Compute minimum Manhattan distance to main path
      let minDistToMain = 999;
      for (const mp of mainPath) {
        const md = Math.abs(mp.x - c.x) + Math.abs(mp.y - c.y);
        if (md < minDistToMain) minDistToMain = md;
      }
      const score = (onMain ? -12 : 16) + minDistToMain * 3.5 + (deg === 1 ? 10 : 0) + dStart * 0.25 + rng.next() * 2;
      if (score > bestKeyScore) {
        bestKeyScore = score;
        bestCell = c;
      }
    }

    if (bestCell) {
      occupied.add(cellKey(bestCell.x, bestCell.y));
      keys.push({
        id: `key-${i + 1}`,
        x: bestCell.x,
        y: bestCell.y,
        region: i,
        collected: false,
      });
    } else {
      // Safety: if a region somehow had no free cell, remove its corresponding gate
      gates.splice(i, 1);
      i--;
    }
  }

  // Step 6: Carve intra-region shortcut loops ONLY between cells in the exact same region
  // so corridors gain routing choices without ever bypassing a locked gate.
  const loopCandidates = [];
  for (let y = 2; y < rows - 2; y++) {
    for (let x = 2; x < cols - 2; x++) {
      if (grid[y][x] !== TILE.WALL) continue;
      // Horizontal bridge wall separating left & right floor cells
      if (grid[y][x - 1] === TILE.FLOOR && grid[y][x + 1] === TILE.FLOOR && grid[y - 1][x] === TILE.WALL && grid[y + 1][x] === TILE.WALL) {
        const rA = regionMap[y][x - 1];
        const rB = regionMap[y][x + 1];
        if (rA >= 0 && rA === rB) loopCandidates.push({ x, y, region: rA });
      }
      // Vertical bridge wall separating top & bottom floor cells
      if (grid[y - 1][x] === TILE.FLOOR && grid[y + 1][x] === TILE.FLOOR && grid[y][x - 1] === TILE.WALL && grid[y][x + 1] === TILE.WALL) {
        const rA = regionMap[y - 1][x];
        const rB = regionMap[y + 1][x];
        if (rA >= 0 && rA === rB) loopCandidates.push({ x, y, region: rA });
      }
    }
  }

  const shuffledLoops = rng.shuffle(loopCandidates);
  let carvedLoops = 0;
  for (const cand of shuffledLoops) {
    if (carvedLoops >= spec.loopCount) break;
    // Keep gates clearly bordered by walls
    let nearGate = false;
    for (const g of gates) {
      if (Math.abs(g.x - cand.x) + Math.abs(g.y - cand.y) <= 2) {
        nearGate = true;
        break;
      }
    }
    if (nearGate) continue;
    grid[cand.y][cand.x] = TILE.FLOOR;
    regionMap[cand.y][cand.x] = cand.region;
    carvedLoops++;
  }

  // Step 7: Place oil flasks spaced across reachable archive branches.
  const oilFlasks = [];
  const allFree = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] === TILE.FLOOR && !occupied.has(cellKey(x, y))) {
        allFree.push({ x, y, dist: startBfs.dist[y][x] });
      }
    }
  }
  const shuffledFree = rng.shuffle(allFree);
  for (const cand of shuffledFree) {
    if (oilFlasks.length >= spec.oilCount) break;
    const tooCloseToStart = Math.abs(cand.x - start.x) + Math.abs(cand.y - start.y) < 3;
    const tooCloseToOther = oilFlasks.some((o) => Math.abs(o.x - cand.x) + Math.abs(o.y - cand.y) < 4);
    if (tooCloseToStart || tooCloseToOther) continue;
    occupied.add(cellKey(cand.x, cand.y));
    oilFlasks.push({
      id: `oil-${oilFlasks.length + 1}`,
      x: cand.x,
      y: cand.y,
      collected: false,
    });
  }

  // Step 8: Mark decorative flooded drainage channels on outer corners and build
  // deterministic per-wall book-spine seeds so shelves render richly without jitter.
  const wallStyle = Array.from({ length: rows }, () => new Uint32Array(cols));
  const waterGrates = [];
  let totalFloorCells = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      wallStyle[y][x] = Math.floor(rng.next() * 0xffffff);
      if (grid[y][x] === TILE.FLOOR) {
        totalFloorCells++;
        if (rng.next() < 0.14 && !(x === start.x && y === start.y) && !(x === exit.x && y === exit.y)) {
          waterGrates.push({ x, y });
        }
      }
    }
  }

  const { isDeadEnd, deadEndDepth } = computeDeadEndMap(grid, start, exit);

  return {
    seed,
    floorSeed,
    floor: spec.floor,
    name: spec.name,
    spec,
    cols,
    rows,
    grid,
    wallStyle,
    waterGrates,
    start,
    exit,
    gates,
    keys,
    oilFlasks,
    chalkMarks: [],
    mainPath,
    regionMap,
    isDeadEnd,
    deadEndDepth,
    totalFloorCells,
  };
}

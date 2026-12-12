/**
 * Fog-of-war Archive Map state & parchment blueprint minimap renderer.
 * Only reveals corridors and adjacent bookshelf walls visited while the lantern
 * has enough oil; shows explored %, player position, chalk marks, keys, gates,
 * oil flasks, waypoint pin, and the exit beacon once discovered or compass-pulsed.
 */

import { PALETTE, TILE, TILE_SIZE } from './config.js';
import { canRecordMap, isLanternLow } from './lantern.js';
import { CARDINAL_DIRS } from './pathfinding.js';

export function createArchiveMap(maze) {
  const visited = Array.from({ length: maze.rows }, () => new Uint8Array(maze.cols));
  const seenWall = Array.from({ length: maze.rows }, () => new Uint8Array(maze.cols));
  return {
    cols: maze.cols,
    rows: maze.rows,
    visited,
    seenWall,
    visitedFloorCount: 0,
    totalFloorCells: maze.totalFloorCells,
    exitRevealed: false,
    exitPulseFlash: 0,
  };
}

/**
 * Reveals corridor cells reachable within lantern sight via corridor-connected BFS
 * (never leaking through solid bookshelf walls or locked iron gates) and inks
 * their bordering shelf walls onto the Archive Map.
 */
export function revealAroundPlayer(archiveMap, maze, worldX, worldY, lantern, forceRecord = false) {
  if (!forceRecord && !canRecordMap(lantern)) return;

  const startX = Math.max(0, Math.min(maze.cols - 1, Math.floor(worldX / TILE_SIZE)));
  const startY = Math.max(0, Math.min(maze.rows - 1, Math.floor(worldY / TILE_SIZE)));
  if (maze.grid[startY][startX] !== TILE.FLOOR) return;

  const maxDepth = isLanternLow(lantern) ? 1 : lantern.oil >= 60 ? 3 : 2;
  const lockedSet = new Set();
  for (const g of maze.gates) {
    if (!g.unlocked) lockedSet.add(`${g.x},${g.y}`);
  }

  const seen = new Set([`${startX},${startY}`]);
  const queue = [{ x: startX, y: startY, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const { x, y, depth } = cur;

    if (!archiveMap.visited[y][x]) {
      archiveMap.visited[y][x] = 1;
      archiveMap.visitedFloorCount += 1;
    }
    if (x === maze.exit.x && y === maze.exit.y) {
      archiveMap.exitRevealed = true;
    }

    // Ink surrounding shelf walls bordering this revealed corridor tile
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx >= 0 && nx < maze.cols && ny >= 0 && ny < maze.rows && maze.grid[ny][nx] !== TILE.FLOOR) {
          archiveMap.seenWall[ny][nx] = 1;
        }
      }
    }

    if (depth >= maxDepth) continue;
    for (const d of CARDINAL_DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) continue;
      if (maze.grid[ny][nx] !== TILE.FLOOR) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key) || lockedSet.has(key)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny, depth: depth + 1 });
    }
  }
}

export function revealExitOnMap(archiveMap) {
  archiveMap.exitRevealed = true;
  archiveMap.exitPulseFlash = 3.2;
}

export function updateArchiveMap(archiveMap, dt) {
  if (archiveMap.exitPulseFlash > 0) {
    archiveMap.exitPulseFlash = Math.max(0, archiveMap.exitPulseFlash - dt);
  }
}

export function getExploredPercent(archiveMap) {
  if (archiveMap.totalFloorCells <= 0) return 0;
  return Math.min(100, Math.round((archiveMap.visitedFloorCount / archiveMap.totalFloorCells) * 100));
}

/**
 * Draws the live-filling Archive Map inside the given panel rectangle.
 */
export function drawArchiveMap(ctx, rect, maze, archiveMap, player, lantern, waterFraction, timeSec) {
  const { x, y, w, h } = rect;

  // Frame panel
  ctx.save();
  ctx.fillStyle = PALETTE.mapDesk;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();

  // Header strip
  ctx.fillStyle = '#182433';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, 34, [9, 9, 0, 0]);
  ctx.fill();

  ctx.fillStyle = PALETTE.panelAccent;
  ctx.font = '700 13px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ARCHIVE MAP', x + 12, y + 18);

  const exploredPct = getExploredPercent(archiveMap);
  const paused = !canRecordMap(lantern);
  ctx.textAlign = 'right';
  ctx.fillStyle = paused ? PALETTE.textDanger : PALETTE.textPrimary;
  ctx.font = '700 13px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText(paused ? `PAUSED · ${exploredPct}%` : `${exploredPct}% EXPLORED`, x + w - 12, y + 18);

  // Inner parchment drafting canvas
  const pad = 12;
  const innerX = x + pad;
  const innerY = y + 42;
  const innerW = w - pad * 2;
  const innerH = h - 54;

  ctx.fillStyle = PALETTE.mapUnexplored;
  ctx.fillRect(innerX, innerY, innerW, innerH);

  // Subtle cartography grid lines in unexplored region
  ctx.strokeStyle = 'rgba(130, 165, 195, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = innerX + 18; gx < innerX + innerW; gx += 18) {
    ctx.beginPath();
    ctx.moveTo(gx, innerY);
    ctx.lineTo(gx, innerY + innerH);
    ctx.stroke();
  }
  for (let gy = innerY + 18; gy < innerY + innerH; gy += 18) {
    ctx.beginPath();
    ctx.moveTo(innerX, gy);
    ctx.lineTo(innerX + innerW, gy);
    ctx.stroke();
  }

  // Fit maze cells cleanly inside innerW x innerH
  const cellPx = Math.floor(Math.min(innerW / maze.cols, innerH / maze.rows));
  const mapW = cellPx * maze.cols;
  const mapH = cellPx * maze.rows;
  const ox = innerX + Math.floor((innerW - mapW) * 0.5);
  const oy = innerY + Math.floor((innerH - mapH) * 0.5);

  // Subtle rising-water rim tint inside map border
  if (waterFraction > 0.1) {
    const waterBand = Math.round(innerH * waterFraction * 0.16);
    ctx.fillStyle = `rgba(38, 134, 173, ${0.14 + waterFraction * 0.16})`;
    ctx.fillRect(innerX, innerY + innerH - waterBand, innerW, waterBand);
  }

  // Draw inked bookshelf walls & explored parchment corridors
  for (let r = 0; r < maze.rows; r++) {
    for (let c = 0; c < maze.cols; c++) {
      const px = ox + c * cellPx;
      const py = oy + r * cellPx;
      if (archiveMap.visited[r][c]) {
        ctx.fillStyle = PALETTE.mapCorridor;
        ctx.fillRect(px, py, cellPx, cellPx);
      } else if (archiveMap.seenWall[r][c]) {
        ctx.fillStyle = PALETTE.mapWall;
        ctx.fillRect(px, py, cellPx, cellPx);
      }
    }
  }

  // Draw chalk marks (always shown on map once dropped)
  for (const chalk of maze.chalkMarks) {
    const px = ox + (chalk.x / TILE_SIZE) * cellPx;
    const py = oy + (chalk.y / TILE_SIZE) * cellPx;
    ctx.strokeStyle = PALETTE.mapChalk;
    ctx.lineWidth = 1.8;
    const s = Math.max(2.5, cellPx * 0.28);
    ctx.beginPath();
    ctx.moveTo(px - s, py - s);
    ctx.lineTo(px + s, py + s);
    ctx.moveTo(px + s, py - s);
    ctx.lineTo(px - s, py + s);
    ctx.stroke();
  }

  // Draw discovered oil flasks
  for (const oil of maze.oilFlasks) {
    if (oil.collected || !archiveMap.visited[oil.y][oil.x]) continue;
    const px = ox + (oil.x + 0.5) * cellPx;
    const py = oy + (oil.y + 0.5) * cellPx;
    ctx.fillStyle = PALETTE.mapOil;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2.6, cellPx * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw discovered uncollected brass keys
  for (const key of maze.keys) {
    if (key.collected || !archiveMap.visited[key.y][key.x]) continue;
    const px = ox + (key.x + 0.5) * cellPx;
    const py = oy + (key.y + 0.5) * cellPx;
    ctx.fillStyle = PALETTE.mapKey;
    ctx.strokeStyle = '#3b2400';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3.4, cellPx * 0.34), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Draw discovered locked gates
  for (const gate of maze.gates) {
    if (gate.unlocked) continue;
    const seen =
      archiveMap.visited[gate.y][gate.x] ||
      archiveMap.visited[gate.y - 1]?.[gate.x] ||
      archiveMap.visited[gate.y + 1]?.[gate.x] ||
      archiveMap.visited[gate.y]?.[gate.x - 1] ||
      archiveMap.visited[gate.y]?.[gate.x + 1];
    if (!seen) continue;
    const px = ox + gate.x * cellPx;
    const py = oy + gate.y * cellPx;
    ctx.fillStyle = PALETTE.mapGate;
    ctx.fillRect(px + 1, py + 1, Math.max(3, cellPx - 2), Math.max(3, cellPx - 2));
  }

  // Draw mouse waypoint marker
  if (player.waypoint) {
    const wx = ox + (player.waypoint.x / TILE_SIZE) * cellPx;
    const wy = oy + (player.waypoint.y / TILE_SIZE) * cellPx;
    ctx.strokeStyle = '#6cf0d6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(3.5, cellPx * 0.36), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Draw exit stair beacon once discovered or compass-pulsed
  if (archiveMap.exitRevealed) {
    const ex = ox + (maze.exit.x + 0.5) * cellPx;
    const ey = oy + (maze.exit.y + 0.5) * cellPx;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    ctx.strokeStyle = `rgba(255, 224, 102, ${0.45 + pulse * 0.5})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(5, cellPx * (0.48 + pulse * 0.25)), 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = PALETTE.mapExit;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(3.6, cellPx * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw player position & facing arrow
  const plX = ox + (player.x / TILE_SIZE) * cellPx;
  const plY = oy + (player.y / TILE_SIZE) * cellPx;
  ctx.fillStyle = 'rgba(57, 229, 255, 0.28)';
  ctx.beginPath();
  ctx.arc(plX, plY, Math.max(6, cellPx * 0.58), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.mapPlayer;
  ctx.strokeStyle = '#07222d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(plX, plY, Math.max(3.6, cellPx * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle compass rose N indicator in top-right corner of drafting area
  ctx.fillStyle = 'rgba(226, 180, 90, 0.72)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', innerX + innerW - 11, innerY + 12);

  ctx.strokeStyle = 'rgba(226, 180, 90, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(innerX + 0.5, innerY + 0.5, innerW - 1, innerH - 1);
  ctx.restore();
}

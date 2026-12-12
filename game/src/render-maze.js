/**
 * Main 2.5D top-down archive world renderer:
 * walnut bookshelves with aged book spines, stone corridors, animated floodwater
 * channels & drainage seepage, glowing brass keys, locked iron gates, oil flasks,
 * chalk runes, exit stair beacon, radial lantern illumination, and compass pulse.
 */

import { LANTERN_CONFIG, LAYOUT, PALETTE, TILE, TILE_SIZE } from './config.js';
import { getLanternRadiusPx, isLanternCritical, isLanternLow } from './lantern.js';

let lightCanvas = null;
let lightCtx = null;

function ensureLightLayer(width, height) {
  if (!lightCanvas || lightCanvas.width !== width || lightCanvas.height !== height) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = width;
    lightCanvas.height = height;
    lightCtx = lightCanvas.getContext('2d');
  }
  return lightCtx;
}

/**
 * Computes smoothly clamped camera top-left coordinates in world space.
 * Centers the entire maze cleanly on Floor 1 when it fits inside the viewport.
 */
export function computeTargetCamera(maze, player, viewport = LAYOUT.viewport) {
  const worldW = maze.cols * TILE_SIZE;
  const worldH = maze.rows * TILE_SIZE;
  let tx;
  let ty;
  if (worldW <= viewport.w - 24) {
    tx = (worldW - viewport.w) * 0.5;
  } else {
    const pad = 28;
    tx = Math.max(-pad, Math.min(worldW - viewport.w + pad, player.x - viewport.w * 0.5));
  }
  if (worldH <= viewport.h - 24) {
    ty = (worldH - viewport.h) * 0.5;
  } else {
    const pad = 28;
    ty = Math.max(-pad, Math.min(worldH - viewport.h + pad, player.y - viewport.h * 0.5));
  }
  return { x: tx, y: ty };
}

function drawWaterBackdrop(ctx, vp, timeSec, waterFraction) {
  const grad = ctx.createLinearGradient(vp.x, vp.y, vp.x, vp.y + vp.h);
  grad.addColorStop(0, PALETTE.waterDeep);
  grad.addColorStop(1, PALETTE.waterMid);
  ctx.fillStyle = grad;
  ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

  // Animated water current lines across the sunken perimeter moat
  ctx.strokeStyle = `rgba(73, 180, 212, ${0.14 + waterFraction * 0.14})`;
  ctx.lineWidth = 1.5;
  const spacing = 30;
  for (let row = 0; row < vp.h / spacing + 1; row++) {
    const baseY = vp.y + row * spacing;
    ctx.beginPath();
    for (let x = vp.x; x <= vp.x + vp.w; x += 28) {
      const wave = Math.sin(x * 0.025 + timeSec * 1.9 + row * 1.3) * 3.5;
      if (x === vp.x) ctx.moveTo(x, baseY + wave);
      else ctx.lineTo(x, baseY + wave);
    }
    ctx.stroke();
  }
}

function drawBookshelfWall(ctx, wx, wy, styleSeed, hasFloorSouth, hasFloorNorth) {
  // Deep dark walnut top mass so corridors read instantly as bright carved paths
  ctx.fillStyle = PALETTE.shelfTop;
  ctx.fillRect(wx, wy, TILE_SIZE, TILE_SIZE);

  // Subtle recessed inner panel
  ctx.fillStyle = '#251911';
  ctx.fillRect(wx + 3, wy + 3, TILE_SIZE - 6, hasFloorSouth ? TILE_SIZE - 15 : TILE_SIZE - 6);

  // Crisp 1px top-edge highlight + dark bottom/right silhouette bevel
  ctx.fillStyle = hasFloorNorth ? 'rgba(232, 194, 140, 0.42)' : 'rgba(218, 180, 128, 0.22)';
  ctx.fillRect(wx + 1, wy, TILE_SIZE - 2, 1.5);
  ctx.fillStyle = 'rgba(5, 7, 11, 0.8)';
  ctx.fillRect(wx, wy + TILE_SIZE - 1.5, TILE_SIZE, 1.5);
  ctx.fillRect(wx + TILE_SIZE - 1.5, wy, 1.5, TILE_SIZE);

  // Quiet south-facing bookshelf trim with muted vintage spines for clean 2.5D depth
  if (hasFloorSouth) {
    const faceY = wy + TILE_SIZE - 11;
    ctx.fillStyle = PALETTE.shelfFace;
    ctx.fillRect(wx + 1, faceY, TILE_SIZE - 2, 10);
    ctx.fillStyle = PALETTE.shelfTrim;
    ctx.fillRect(wx + 1, faceY, TILE_SIZE - 2, 1.5);

    const bookCount = 4;
    const bookW = (TILE_SIZE - 10) / bookCount;
    for (let b = 0; b < bookCount; b++) {
      const hash = (styleSeed + b * 73) % 997;
      const color = PALETTE.bookSpines[hash % PALETTE.bookSpines.length];
      const bx = wx + 5 + b * bookW;
      const bh = 6 + (hash % 2);
      ctx.fillStyle = color;
      ctx.fillRect(bx + 1, faceY + 9 - bh, bookW - 2.2, bh);
    }

    // Compact, low-alpha cast shadow so corridor brightness stays crisp
    ctx.fillStyle = 'rgba(8, 10, 14, 0.22)';
    ctx.fillRect(wx, wy + TILE_SIZE, TILE_SIZE, 4);
  }
}

function drawCorridorTile(ctx, maze, cx, cy, wx, wy, timeSec, waterFraction) {
  const checker = (cx + cy) % 2 === 0;
  ctx.fillStyle = checker ? PALETTE.floorStoneA : PALETTE.floorStoneB;
  ctx.fillRect(wx, wy, TILE_SIZE, TILE_SIZE);

  // Subtle flagstone mortar seams
  ctx.strokeStyle = PALETTE.floorGrout;
  ctx.lineWidth = 1;
  ctx.strokeRect(wx + 0.5, wy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  // Subtle center stone slab bevel
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.045)';
  ctx.strokeRect(wx + 4.5, wy + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);

  // Dead-end damp seepage indicator (helps player feel a dead end approaching!)
  const deadDepth = maze.deadEndDepth[cy][cx];
  if (deadDepth === 0 || deadDepth === 1) {
    const seepAlpha = (deadDepth === 0 ? 0.36 : 0.18) + waterFraction * 0.25;
    const ripple = 0.85 + 0.15 * Math.sin(timeSec * 3.1 + cx * 2 + cy);
    ctx.fillStyle = `rgba(26, 118, 152, ${seepAlpha})`;
    ctx.beginPath();
    ctx.ellipse(
      wx + TILE_SIZE * 0.5,
      wy + TILE_SIZE * 0.54,
      TILE_SIZE * (deadDepth === 0 ? 0.36 : 0.22) * ripple,
      TILE_SIZE * (deadDepth === 0 ? 0.28 : 0.16) * ripple,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Rising floodwater wash across all corridors as water climbs above 45%
  if (waterFraction > 0.38) {
    const floodAlpha = Math.min(0.46, (waterFraction - 0.38) * 0.72);
    ctx.fillStyle = `rgba(21, 95, 130, ${floodAlpha})`;
    ctx.fillRect(wx, wy, TILE_SIZE, TILE_SIZE);
  }
}

function drawWaterGrate(ctx, gx, gy, timeSec, waterFraction) {
  const cx = (gx + 0.5) * TILE_SIZE;
  const cy = (gy + 0.5) * TILE_SIZE;
  ctx.save();
  ctx.fillStyle = '#0e2838';
  ctx.strokeStyle = '#395261';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cx - 10, cy - 10, 20, 20, 3);
  ctx.fill();
  ctx.stroke();

  // Grate bars
  ctx.strokeStyle = '#536c7d';
  ctx.lineWidth = 1.4;
  for (let i = -6; i <= 6; i += 4) {
    ctx.beginPath();
    ctx.moveTo(cx + i, cy - 8);
    ctx.lineTo(cx + i, cy + 8);
    ctx.stroke();
  }

  // Expanding water ripple when flood rises
  const phase = (timeSec * (0.7 + waterFraction * 1.1) + gx * 0.37 + gy * 0.51) % 1;
  ctx.strokeStyle = `rgba(115, 212, 238, ${(1 - phase) * (0.3 + waterFraction * 0.5)})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 4 + phase * 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawExitStair(ctx, exit, timeSec) {
  const wx = exit.x * TILE_SIZE;
  const wy = exit.y * TILE_SIZE;
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);

  ctx.save();
  // Vertical golden skylight shaft descending onto the exit stairway
  const shaft = ctx.createLinearGradient(cx, wy - 44, cx, cy + 12);
  shaft.addColorStop(0, 'rgba(255, 240, 165, 0)');
  shaft.addColorStop(0.55, 'rgba(255, 228, 120, 0.28)');
  shaft.addColorStop(1, 'rgba(255, 244, 185, 0.52)');
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(cx - 12, wy - 44);
  ctx.lineTo(cx + 12, wy - 44);
  ctx.lineTo(cx + 25, cy + 16);
  ctx.lineTo(cx - 25, cy + 16);
  ctx.closePath();
  ctx.fill();

  // Outer golden beacon glow
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, TILE_SIZE * 1.4);
  glow.addColorStop(0, 'rgba(255, 248, 196, 0.85)');
  glow.addColorStop(0.45, 'rgba(246, 184, 64, 0.45)');
  glow.addColorStop(1, 'rgba(246, 180, 62, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, TILE_SIZE * 1.4, 0, Math.PI * 2);
  ctx.fill();

  // High-contrast gold border framing the entire exit tile
  ctx.fillStyle = '#4f3817';
  ctx.strokeStyle = PALETTE.exitGold;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.roundRect(wx + 2, wy + 2, TILE_SIZE - 4, TILE_SIZE - 4, 6);
  ctx.fill();
  ctx.stroke();

  // Ascending golden stair steps
  for (let step = 0; step < 5; step++) {
    const sy = wy + 8 + step * 6.5;
    const inset = 8 + step * 1.3;
    const shade = 216 + step * 9;
    ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.84)}, ${Math.round(shade * 0.36)})`;
    ctx.fillRect(wx + inset, sy, TILE_SIZE - inset * 2, 4.8);
  }

  // Pulsing beacon ring
  ctx.strokeStyle = `rgba(255, 248, 198, ${0.55 + pulse * 0.45})`;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 20 + pulse * 8, 0, Math.PI * 2);
  ctx.stroke();

  // Large, downscale-proof EXIT plaque above stair
  const tagW = 56;
  const tagH = 20;
  const tagY = wy < 24 ? wy + TILE_SIZE + 3 : wy - tagH - 3;
  ctx.fillStyle = 'rgba(18, 12, 5, 0.94)';
  ctx.strokeStyle = PALETTE.exitGold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - tagW * 0.5, tagY, tagW, tagH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.exitCore;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', cx, tagY + tagH * 0.5 + 0.5);
  ctx.restore();
}

function drawLockedGate(ctx, gate, playerHasKey, timeSec) {
  if (gate.unlocked) return;
  const wx = gate.x * TILE_SIZE;
  const wy = gate.y * TILE_SIZE;
  const cx = wx + TILE_SIZE * 0.5;
  const cy = wy + TILE_SIZE * 0.5;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5);

  ctx.save();
  // High-contrast gate tile border & aura (crimson when missing key, gold when ready to unlock)
  const borderColor = playerHasKey ? PALETTE.keyGold : '#ff5a66';
  const auraColor = playerHasKey
    ? `rgba(255, 216, 89, ${0.26 + pulse * 0.22})`
    : `rgba(255, 90, 102, ${0.26 + pulse * 0.18})`;
  ctx.fillStyle = auraColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.roundRect(wx + 2, wy + 2, TILE_SIZE - 4, TILE_SIZE - 4, 4);
  ctx.fill();
  ctx.stroke();

  // Heavy iron bars spanning across the corridor
  ctx.strokeStyle = PALETTE.gateDark;
  ctx.lineWidth = 6;
  if (gate.orientation === 'horizontal') {
    ctx.beginPath();
    ctx.moveTo(wx + 3, cy);
    ctx.lineTo(wx + TILE_SIZE - 3, cy);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.gateSteel;
    ctx.lineWidth = 2.6;
    for (let bx = wx + 8; bx <= wx + TILE_SIZE - 8; bx += 8) {
      ctx.beginPath();
      ctx.moveTo(bx, cy - 11);
      ctx.lineTo(bx, cy + 11);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, wy + 3);
    ctx.lineTo(cx, wy + TILE_SIZE - 3);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.gateSteel;
    ctx.lineWidth = 2.6;
    for (let by = wy + 8; by <= wy + TILE_SIZE - 8; by += 8) {
      ctx.beginPath();
      ctx.moveTo(cx - 11, by);
      ctx.lineTo(cx + 11, by);
      ctx.stroke();
    }
  }

  // Brass padlock emblem in center
  ctx.fillStyle = playerHasKey ? PALETTE.keyGold : PALETTE.gateLock;
  ctx.strokeStyle = '#241605';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(cx - 7, cy - 5, 14, 12, 3);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = PALETTE.keyHighlight;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - 5, 4.5, Math.PI, 0);
  ctx.stroke();

  // Keyhole dot
  ctx.fillStyle = '#1b1105';
  ctx.beginPath();
  ctx.arc(cx, cy + 1, 2, 0, Math.PI * 2);
  ctx.fill();

  // Compact high-contrast LOCKED / UNLOCK tag so gates read cleanly when shrunk
  const label = playerHasKey ? 'UNLOCK' : 'LOCKED';
  const tagW = 48;
  const tagH = 14;
  const tagY = wy - tagH - 2;
  ctx.fillStyle = playerHasKey ? 'rgba(34, 24, 5, 0.92)' : 'rgba(42, 10, 14, 0.92)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - tagW * 0.5, tagY, tagW, tagH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = playerHasKey ? PALETTE.keyHighlight : '#ffd3d7';
  ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, tagY + tagH * 0.5 + 0.5);
  ctx.restore();
}

function drawBrassKey(ctx, keyItem, timeSec) {
  if (keyItem.collected) return;
  const cx = (keyItem.x + 0.5) * TILE_SIZE;
  const bob = Math.sin(timeSec * 3.8 + keyItem.x) * 2.8;
  const cy = (keyItem.y + 0.5) * TILE_SIZE + bob;

  ctx.save();
  // Warm golden aura
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  glow.addColorStop(0, 'rgba(255, 224, 102, 0.65)');
  glow.addColorStop(1, 'rgba(255, 210, 60, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(cx, cy);
  ctx.rotate(-0.45);
  // Key bow (ring)
  ctx.strokeStyle = '#3f2804';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(-7, 0, 5.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.keyGold;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(-7, 0, 5.5, 0, Math.PI * 2);
  ctx.stroke();

  // Key shaft & teeth
  ctx.strokeStyle = PALETTE.keyGold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-1, 0);
  ctx.lineTo(11, 0);
  ctx.moveTo(6, 0);
  ctx.lineTo(6, 5);
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 4.5);
  ctx.stroke();

  // Specular glint
  ctx.fillStyle = PALETTE.keyHighlight;
  ctx.beginPath();
  ctx.arc(-8.5, -2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOilFlask(ctx, oil, timeSec) {
  if (oil.collected) return;
  const cx = (oil.x + 0.5) * TILE_SIZE;
  const bob = Math.sin(timeSec * 3.1 + oil.y * 1.7) * 2.2;
  const cy = (oil.y + 0.5) * TILE_SIZE + bob;

  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 20);
  glow.addColorStop(0, 'rgba(255, 155, 58, 0.58)');
  glow.addColorStop(1, 'rgba(255, 155, 58, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 20, 0, Math.PI * 2);
  ctx.fill();

  // Amber glass bulb
  ctx.fillStyle = PALETTE.oilAmber;
  ctx.strokeStyle = '#402006';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy + 3, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Neck & stopper
  ctx.fillStyle = '#c4864b';
  ctx.fillRect(cx - 2.5, cy - 8, 5, 5);
  ctx.fillStyle = PALETTE.oilCore;
  ctx.beginPath();
  ctx.arc(cx - 2, cy + 1, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawChalkMarks(ctx, chalkMarks, timeSec) {
  for (const mark of chalkMarks) {
    const pulse = 0.78 + 0.22 * Math.sin(timeSec * 2.8 + mark.x * 0.1);
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.strokeStyle = `rgba(140, 238, 255, ${0.85 * pulse})`;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, -7);
    ctx.lineTo(7, 7);
    ctx.moveTo(7, -7);
    ctx.lineTo(-7, 7);
    ctx.stroke();

    // Small glowing ring
    ctx.strokeStyle = `rgba(140, 238, 255, ${0.32 * pulse})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawWaypoint(ctx, player, timeSec) {
  if (!player.waypoint) return;
  const wx = player.waypoint.x;
  const wy = player.waypoint.y;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);

  ctx.save();
  ctx.strokeStyle = 'rgba(108, 240, 214, 0.52)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  if (player.waypointPath && player.waypointPath.length > 0) {
    for (const pt of player.waypointPath) {
      ctx.lineTo(pt.x, pt.y);
    }
  } else {
    ctx.lineTo(wx, wy);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = `rgba(108, 240, 214, ${0.6 + pulse * 0.4})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(wx, wy, 7 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#9efce8';
  ctx.beginPath();
  ctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKeeper(ctx, player, lantern, timeSec) {
  ctx.save();
  ctx.translate(player.x, player.y);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 5, 13, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  const bob = Math.sin(player.stridePhase) * 1.4;
  ctx.rotate(player.facing);

  // Keeper cloak
  ctx.fillStyle = '#254a68';
  ctx.strokeStyle = '#9ac8e8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, bob * 0.3, 12.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hood & brass mantle clasp
  ctx.fillStyle = '#183247';
  ctx.beginPath();
  ctx.arc(-2, bob * 0.3, 7.2, 0, Math.PI * 2);
  ctx.fill();

  // Extended brass lantern in right hand
  const lx = 11.5;
  const ly = 5.5 + bob * 0.4;
  const oilRatio = lantern.oil / lantern.maxOil;
  const glowR = 11 + oilRatio * 9 + Math.sin(timeSec * 12) * 1.2;

  const orb = ctx.createRadialGradient(lx, ly, 1, lx, ly, glowR);
  orb.addColorStop(0, '#fffce0');
  orb.addColorStop(0.45, 'rgba(255, 198, 92, 0.85)');
  orb.addColorStop(1, 'rgba(255, 165, 50, 0)');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffdf78';
  ctx.strokeStyle = '#472c08';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLanternLighting(ctx, vp, camera, maze, archiveMap, player, lantern, timeSec) {
  const lctx = ensureLightLayer(vp.w, vp.h);
  lctx.clearRect(0, 0, vp.w, vp.h);

  // Base twilight gloom — atmospheric lantern mood while keeping walls vs corridors
  // instantly distinguishable at full size and thumbnail contact-sheet scale.
  const critical = isLanternCritical(lantern);
  const low = isLanternLow(lantern);
  const baseDarkAlpha = critical ? 0.68 : low ? 0.55 : 0.42;
  lctx.fillStyle = `rgba(7, 15, 25, ${baseDarkAlpha})`;
  lctx.fillRect(0, 0, vp.w, vp.h);

  // Strongly lift fog on visited corridors so explored routes read as bright light paths
  lctx.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!archiveMap.visited[y][x]) continue;
      const sx = x * TILE_SIZE - camera.x;
      const sy = y * TILE_SIZE - camera.y;
      if (sx + TILE_SIZE < -TILE_SIZE || sx > vp.w + TILE_SIZE || sy + TILE_SIZE < -TILE_SIZE || sy > vp.h + TILE_SIZE) {
        continue;
      }
      lctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      lctx.fillRect(sx - 5, sy - 5, TILE_SIZE + 10, TILE_SIZE + 10);
    }
  }

  // Main warm radial lantern pool around the keeper
  const px = player.x - camera.x;
  const py = player.y - camera.y;
  const radius = getLanternRadiusPx(lantern);
  const lanternCut = lctx.createRadialGradient(px, py, radius * 0.18, px, py, radius);
  lanternCut.addColorStop(0, 'rgba(0, 0, 0, 1)');
  lanternCut.addColorStop(0.66, 'rgba(0, 0, 0, 0.82)');
  lanternCut.addColorStop(1, 'rgba(0, 0, 0, 0)');
  lctx.fillStyle = lanternCut;
  lctx.beginPath();
  lctx.arc(px, py, radius, 0, Math.PI * 2);
  lctx.fill();

  // Exit stair golden beacon cuts clearly through twilight so the goal stays unmistakable
  const ex = (maze.exit.x + 0.5) * TILE_SIZE - camera.x;
  const ey = (maze.exit.y + 0.5) * TILE_SIZE - camera.y;
  const exitGlowR = archiveMap.exitRevealed ? 132 : 104;
  const exitCut = lctx.createRadialGradient(ex, ey, 12, ex, ey, exitGlowR);
  exitCut.addColorStop(0, 'rgba(0, 0, 0, 1)');
  exitCut.addColorStop(0.55, 'rgba(0, 0, 0, 0.58)');
  exitCut.addColorStop(1, 'rgba(0, 0, 0, 0)');
  lctx.fillStyle = exitCut;
  lctx.beginPath();
  lctx.arc(ex, ey, exitGlowR, 0, Math.PI * 2);
  lctx.fill();

  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, vp.x, vp.y);

  // Warm additive amber glow inside lantern cone
  ctx.save();
  const warm = ctx.createRadialGradient(vp.x + px, vp.y + py, 6, vp.x + px, vp.y + py, radius * 0.85);
  warm.addColorStop(0, low ? 'rgba(255, 148, 56, 0.20)' : 'rgba(255, 206, 118, 0.16)');
  warm.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = warm;
  ctx.beginPath();
  ctx.arc(vp.x + px, vp.y + py, radius * 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Subtle damp vignette when player walks into a dead end
  if (player.deadEndSense > 0.08) {
    const edgeAlpha = player.deadEndSense * (0.28 + 0.08 * Math.sin(timeSec * 6));
    const vig = ctx.createRadialGradient(
      vp.x + vp.w * 0.5,
      vp.y + vp.h * 0.5,
      vp.h * 0.25,
      vp.x + vp.w * 0.5,
      vp.y + vp.h * 0.5,
      vp.w * 0.62
    );
    vig.addColorStop(0, 'rgba(10, 44, 62, 0)');
    vig.addColorStop(1, `rgba(18, 92, 126, ${edgeAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
  }
  ctx.restore();
}

function drawCompassPulse(ctx, vp, camera, maze, player, lantern) {
  if (lantern.pulseTimer <= 0) return;
  const progress = 1 - lantern.pulseTimer / LANTERN_CONFIG.pulseDurationSec;
  const fade = Math.min(1, lantern.pulseTimer * 1.1);
  const px = vp.x + player.x - camera.x;
  const py = vp.y + player.y - camera.y;
  const ex = vp.x + (maze.exit.x + 0.5) * TILE_SIZE - camera.x;
  const ey = vp.y + (maze.exit.y + 0.5) * TILE_SIZE - camera.y;
  const angle = Math.atan2(ey - py, ex - px);

  ctx.save();
  // Expanding acoustic sonar ring
  const waveRadius = 26 + progress * 340;
  ctx.strokeStyle = `rgba(255, 224, 102, ${Math.max(0, (1 - progress) * 0.72)})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(px, py, waveRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle directional beam toward the exit stair through walls
  const beamDist = Math.min(Math.hypot(ex - px, ey - py), 240);
  const beamGrad = ctx.createLinearGradient(
    px,
    py,
    px + Math.cos(angle) * beamDist,
    py + Math.sin(angle) * beamDist
  );
  beamGrad.addColorStop(0, `rgba(255, 228, 120, ${0.65 * fade})`);
  beamGrad.addColorStop(1, 'rgba(255, 228, 120, 0)');
  ctx.strokeStyle = beamGrad;
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.moveTo(px + Math.cos(angle) * 24, py + Math.sin(angle) * 24);
  ctx.lineTo(px + Math.cos(angle) * beamDist, py + Math.sin(angle) * beamDist);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp glowing compass pointer arc around the keeper
  const arcR = 38;
  ctx.strokeStyle = `rgba(255, 224, 102, ${0.95 * fade})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(px, py, arcR, angle - 0.38, angle + 0.38);
  ctx.stroke();

  const tipX = px + Math.cos(angle) * (arcR + 12);
  const tipY = py + Math.sin(angle) * (arcR + 12);
  ctx.fillStyle = `rgba(255, 244, 180, ${0.98 * fade})`;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(px + Math.cos(angle - 0.22) * (arcR + 1), py + Math.sin(angle - 0.22) * (arcR + 1));
  ctx.lineTo(px + Math.cos(angle + 0.22) * (arcR + 1), py + Math.sin(angle + 0.22) * (arcR + 1));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawOffscreenExitChevron(ctx, vp, camera, maze, timeSec) {
  const ex = vp.x + (maze.exit.x + 0.5) * TILE_SIZE - camera.x;
  const ey = vp.y + (maze.exit.y + 0.5) * TILE_SIZE - camera.y;
  const margin = 10;
  const isOnScreen =
    ex >= vp.x + margin &&
    ex <= vp.x + vp.w - margin &&
    ey >= vp.y + margin &&
    ey <= vp.y + vp.h - margin;
  if (isOnScreen) return;

  const vcx = vp.x + vp.w * 0.5;
  const vcy = vp.y + vp.h * 0.5;
  const dx = ex - vcx;
  const dy = ey - vcy;
  const angle = Math.atan2(dy, dx);

  // Intersect ray from viewport center with an inset edge rectangle
  const padX = 44;
  const padY = 30;
  const halfW = vp.w * 0.5 - padX;
  const halfH = vp.h * 0.5 - padY;
  const scaleX = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);
  const ix = vcx + dx * t;
  const iy = vcy + dy * t;
  const pulse = 0.72 + 0.28 * Math.sin(timeSec * 5.0);

  ctx.save();
  // Golden pill backing
  ctx.fillStyle = 'rgba(20, 14, 6, 0.9)';
  ctx.strokeStyle = `rgba(255, 225, 105, ${pulse})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ix - 27, iy - 13, 54, 26, 7);
  ctx.fill();
  ctx.stroke();

  // Directional gold chevron protruding toward exit
  const tipX = ix + Math.cos(angle) * 28;
  const tipY = iy + Math.sin(angle) * 24;
  const baseX = ix + Math.cos(angle) * 16;
  const baseY = iy + Math.sin(angle) * 14;
  const perpX = -Math.sin(angle) * 7;
  const perpY = Math.cos(angle) * 7;

  ctx.fillStyle = PALETTE.exitGold;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(baseX + perpX, baseY + perpY);
  ctx.lineTo(baseX - perpX, baseY - perpY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = PALETTE.exitCore;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', ix, iy + 0.5);
  ctx.restore();
}

function drawParticlesAndToasts(ctx, particles, toasts) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const t of toasts) {
    const alpha = Math.min(1, (t.life / t.maxLife) * 1.8);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 13px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(t.text).width + 16;
    ctx.fillStyle = 'rgba(11, 20, 30, 0.86)';
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(t.x - tw * 0.5, t.y - 11, tw, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
    ctx.restore();
  }
}

/**
 * Renders the complete maze viewport: sunken water channels, bookshelves, items,
 * player, radial lantern lighting, compass pulse, and viewport status callouts.
 */
export function renderMazeViewport(ctx, state) {
  const vp = LAYOUT.viewport;
  const { maze, player, lantern, archiveMap, camera, waterFraction, timeSec, particles, toasts } = state;

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.w, vp.h);
  ctx.clip();

  drawWaterBackdrop(ctx, vp, timeSec, waterFraction);

  // World-space transform
  ctx.save();
  ctx.translate(vp.x - camera.x, vp.y - camera.y);

  // Stone foundation shadow beneath the archive island
  const worldW = maze.cols * TILE_SIZE;
  const worldH = maze.rows * TILE_SIZE;
  ctx.fillStyle = 'rgba(4, 10, 16, 0.55)';
  ctx.fillRect(-8, -6, worldW + 16, worldH + 18);
  ctx.strokeStyle = '#385c70';
  ctx.lineWidth = 2;
  ctx.strokeRect(-3, -3, worldW + 6, worldH + 6);

  // Visible tile bounds
  const minCol = Math.max(0, Math.floor(camera.x / TILE_SIZE) - 1);
  const maxCol = Math.min(maze.cols - 1, Math.ceil((camera.x + vp.w) / TILE_SIZE) + 1);
  const minRow = Math.max(0, Math.floor(camera.y / TILE_SIZE) - 1);
  const maxRow = Math.min(maze.rows - 1, Math.ceil((camera.y + vp.h) / TILE_SIZE) + 1);

  // Pass 1: Floor tiles
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (maze.grid[r][c] === TILE.FLOOR) {
        drawCorridorTile(ctx, maze, c, r, c * TILE_SIZE, r * TILE_SIZE, timeSec, waterFraction);
      }
    }
  }

  // Drainage grates
  for (const grate of maze.waterGrates) {
    if (grate.x >= minCol && grate.x <= maxCol && grate.y >= minRow && grate.y <= maxRow) {
      drawWaterGrate(ctx, grate.x, grate.y, timeSec, waterFraction);
    }
  }

  // Chalk marks on stone floor
  drawChalkMarks(ctx, maze.chalkMarks, timeSec);

  // Pass 2: 2.5D Bookshelf walls (drawn after floor so south shadow casts cleanly)
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (maze.grid[r][c] !== TILE.FLOOR) {
        const hasFloorSouth = r + 1 < maze.rows && maze.grid[r + 1][c] === TILE.FLOOR;
        const hasFloorNorth = r - 1 >= 0 && maze.grid[r - 1][c] === TILE.FLOOR;
        drawBookshelfWall(ctx, c * TILE_SIZE, r * TILE_SIZE, maze.wallStyle[r][c], hasFloorSouth, hasFloorNorth);
      }
    }
  }

  // Interactive objects & architecture
  drawExitStair(ctx, maze.exit, timeSec);
  for (const gate of maze.gates) {
    drawLockedGate(ctx, gate, player.keysHeld > 0, timeSec);
  }
  for (const oil of maze.oilFlasks) {
    drawOilFlask(ctx, oil, timeSec);
  }
  for (const keyItem of maze.keys) {
    drawBrassKey(ctx, keyItem, timeSec);
  }
  drawWaypoint(ctx, player, timeSec);
  drawKeeper(ctx, player, lantern, timeSec);
  drawParticlesAndToasts(ctx, particles, toasts);

  ctx.restore();

  // Pass 3: Lantern lighting & fog-of-war gloom
  drawLanternLighting(ctx, vp, camera, maze, archiveMap, player, lantern, timeSec);

  // Pass 4: Compass pulse & off-camera EXIT edge chevron (visible cleanly above lighting!)
  drawCompassPulse(ctx, vp, camera, maze, player, lantern);
  drawOffscreenExitChevron(ctx, vp, camera, maze, timeSec);

  // Viewport bottom-left contextual warning pills (low oil / high water / dead-end sense)
  const badges = [];
  if (isLanternCritical(lantern)) {
    badges.push({ text: 'LANTERN DARK · MAP PAUSED & SLOWED', color: '#ff5d67', bg: 'rgba(54, 14, 19, 0.9)' });
  } else if (isLanternLow(lantern)) {
    badges.push({ text: 'LANTERN OIL LOW · MOVEMENT SLOWED', color: '#ffb347', bg: 'rgba(52, 31, 10, 0.88)' });
  }
  if (waterFraction >= 0.72) {
    badges.push({ text: 'FLOODWATER RISING FAST · REACH EXIT STAIR', color: '#7be3ff', bg: 'rgba(11, 44, 62, 0.9)' });
  } else if (player.deadEndSense >= 0.55) {
    badges.push({ text: 'DAMP ALCOVE AHEAD · DEAD END', color: '#8ad8f0', bg: 'rgba(12, 34, 48, 0.84)' });
  }

  let badgeY = vp.y + vp.h - 22;
  for (const b of badges) {
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    const bw = ctx.measureText(b.text).width + 24;
    const bx = vp.x + 16;
    ctx.fillStyle = b.bg;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, badgeY - 13, bw, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, bx + 12, badgeY);
    badgeY -= 32;
  }

  // Viewport divider border
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 2;
  ctx.strokeRect(vp.x + 1, vp.y + 1, vp.w - 2, vp.h - 2);
  ctx.restore();
}

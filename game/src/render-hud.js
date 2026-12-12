/**
 * HUD renderer for The Lantern Archive:
 * top status bar (Floor, big Flood Timer, Steps, Keys, Oil, Score),
 * right sidebar (Archive Map, Water/Lantern gauges, interactive tool buttons,
 * icon legend), and Title / Pause / Floor-Complete / Flooded overlays.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, GAME_TITLE, LAYOUT, PALETTE } from './config.js';
import { getLanternStatusLabel, isLanternCritical, isLanternLow } from './lantern.js';
import { drawArchiveMap, getExploredPercent } from './minimap.js';
import { formatFloodTimer, getRemainingSeconds, getWaterFraction, getWaterUrgency } from './water.js';

/**
 * Returns clickable HUD & overlay button rectangles for the current screen mode,
 * keeping hit-testing and rendering 100% synchronized.
 */
export function getInteractiveButtons(state) {
  const buttons = [];
  const sb = LAYOUT.statusBox;
  const btnY = sb.y + 92;
  const btnH = 38;

  // Sidebar live action buttons (always available during play)
  buttons.push({
    id: 'pulse',
    label: `PULSE (${state.lantern.pulseCharges})`,
    hotkey: 'SPACE',
    x: sb.x + 10,
    y: btnY,
    w: 112,
    h: btnH,
    enabled: state.mode === 'playing' && state.lantern.pulseCharges > 0,
    accent: PALETTE.exitGold,
  });
  buttons.push({
    id: 'chalk',
    label: `CHALK (${state.player.chalkCharges})`,
    hotkey: 'C',
    x: sb.x + 128,
    y: btnY,
    w: 96,
    h: btnH,
    enabled: state.mode === 'playing' && state.player.chalkCharges > 0,
    accent: PALETTE.chalkGlow,
  });
  buttons.push({
    id: 'pause',
    label: state.mode === 'paused' ? 'GO' : 'PAUSE',
    hotkey: 'P',
    x: sb.x + 230,
    y: btnY,
    w: 34,
    h: btnH,
    enabled: state.mode === 'playing' || state.mode === 'paused',
    accent: PALETTE.textMuted,
    compact: true,
  });
  buttons.push({
    id: 'mute',
    label: state.muted ? 'OFF' : 'SFX',
    hotkey: 'M',
    x: sb.x + 268,
    y: btnY,
    w: 32,
    h: btnH,
    enabled: true,
    accent: state.muted ? PALETTE.textDanger : '#73d4a8',
    compact: true,
  });

  const vp = LAYOUT.viewport;
  const cx = vp.x + vp.w * 0.5;
  const cy = vp.y + vp.h * 0.5;

  if (state.mode === 'title') {
    buttons.push({
      id: 'start',
      label: 'ENTER THE ARCHIVE  [ENTER]',
      x: cx - 150,
      y: cy + 128,
      w: 300,
      h: 48,
      enabled: true,
      primary: true,
    });
  } else if (state.mode === 'paused') {
    buttons.push({
      id: 'resume',
      label: 'RESUME  [P]',
      x: cx - 160,
      y: cy + 44,
      w: 146,
      h: 44,
      enabled: true,
      primary: true,
    });
    buttons.push({
      id: 'restart',
      label: 'RETRY FLOOR [R]',
      x: cx + 10,
      y: cy + 44,
      w: 150,
      h: 44,
      enabled: true,
    });
  } else if (state.mode === 'floorComplete') {
    buttons.push({
      id: 'nextFloor',
      label: `DESCEND TO FLOOR ${state.floor + 1}  [ENTER]`,
      x: cx - 186,
      y: cy + 148,
      w: 236,
      h: 44,
      enabled: true,
      primary: true,
    });
    buttons.push({
      id: 'restartRun',
      label: 'NEW RUN  [R]',
      x: cx + 60,
      y: cy + 148,
      w: 126,
      h: 44,
      enabled: true,
    });
  } else if (state.mode === 'gameOver') {
    buttons.push({
      id: 'restartRun',
      label: 'TRY AGAIN  [ENTER]',
      x: cx - 120,
      y: cy + 104,
      w: 240,
      h: 46,
      enabled: true,
      primary: true,
    });
  }

  return buttons;
}

function drawTopBar(ctx, state) {
  const bar = LAYOUT.topBar;
  const remaining = getRemainingSeconds(state.water);
  const waterFrac = getWaterFraction(state.water);
  const urgency = getWaterUrgency(state.water);
  const oilPct = Math.round(state.lantern.oil);
  const totalGates = state.maze.gates.length;
  const unlockedGates = state.maze.gates.filter((g) => g.unlocked).length;

  ctx.save();
  ctx.fillStyle = PALETTE.panelBg;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, bar.h - 1);
  ctx.lineTo(bar.w, bar.h - 1);
  ctx.stroke();

  // Left: Emblem + Floor Name
  ctx.fillStyle = PALETTE.exitGold;
  ctx.beginPath();
  ctx.arc(28, 33, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1408';
  ctx.beginPath();
  ctx.arc(28, 33, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = '800 17px Georgia, "Times New Roman", serif';
  ctx.fillText(GAME_TITLE.toUpperCase(), 49, 23);

  ctx.fillStyle = PALETTE.panelAccent;
  ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.fillText(`FLOOR ${state.floor} · ${state.maze.name.toUpperCase()}`, 49, 45);

  // Center-Left: Big Flood Timer Box
  const tx = 358;
  const tw = 232;
  const timerColor =
    urgency === 'CRITICAL' ? PALETTE.textDanger : urgency === 'RISING' ? PALETTE.textWarn : '#7be3ff';

  ctx.fillStyle = '#0c1622';
  ctx.strokeStyle = urgency === 'CRITICAL' ? PALETTE.textDanger : '#274259';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(tx, 9, tw, 48, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText('FLOOD TIMER', tx + 12, 22);

  ctx.fillStyle = timerColor;
  ctx.font = '800 24px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText(formatFloodTimer(remaining), tx + 12, 43);

  // Rising water gauge inside timer card
  const barX = tx + 104;
  const barW = 114;
  ctx.fillStyle = '#192a3a';
  ctx.beginPath();
  ctx.roundRect(barX, 31, barW, 13, 4);
  ctx.fill();
  ctx.fillStyle = timerColor;
  ctx.beginPath();
  ctx.roundRect(barX, 31, Math.max(4, barW * waterFrac), 13, 4);
  ctx.fill();

  ctx.fillStyle = PALETTE.textPrimary;
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`WATER ${Math.round(waterFrac * 100)}%`, tx + tw - 12, 22);

  // Metric pills: STEPS, KEYS, OIL, SCORE
  const pills = [
    {
      x: 608,
      w: 130,
      label: 'STEPS',
      value: String(state.player.steps),
      color: PALETTE.textPrimary,
      sub: `PAR ${state.maze.mainPath.length * 2}`,
    },
    {
      x: 750,
      w: 150,
      label: 'BRASS KEYS',
      value: `${state.player.keysHeld} HELD`,
      color: PALETTE.keyGold,
      sub: `GATES ${unlockedGates}/${totalGates}`,
    },
    {
      x: 912,
      w: 168,
      label: 'LANTERN OIL',
      value: `${oilPct}%`,
      color: isLanternCritical(state.lantern)
        ? PALETTE.textDanger
        : isLanternLow(state.lantern)
          ? PALETTE.textWarn
          : PALETTE.oilAmber,
      barRatio: state.lantern.oil / state.lantern.maxOil,
    },
    {
      x: 1092,
      w: 172,
      label: 'SCORE',
      value: state.score.toLocaleString('en-US'),
      color: PALETTE.exitGold,
      sub: `BEST ${state.bestScore.toLocaleString('en-US')}`,
    },
  ];

  for (const p of pills) {
    ctx.fillStyle = '#0c1622';
    ctx.strokeStyle = '#24384c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(p.x, 9, p.w, 48, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '700 10px "Trebuchet MS", sans-serif';
    ctx.fillText(p.label, p.x + 11, 22);

    ctx.fillStyle = p.color;
    ctx.font = '800 20px "Trebuchet MS", sans-serif';
    ctx.fillText(p.value, p.x + 11, 43);

    if (p.sub) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#8fa4b8';
      ctx.font = '700 10px "Trebuchet MS", sans-serif';
      ctx.fillText(p.sub, p.x + p.w - 10, 22);
    }
    if (typeof p.barRatio === 'number') {
      const bx = p.x + 76;
      const bw = p.w - 86;
      ctx.fillStyle = '#1b2836';
      ctx.beginPath();
      ctx.roundRect(bx, 34, bw, 11, 4);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(bx, 34, Math.max(0, bw * p.barRatio), 11, 4);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawStatusAndToolsPanel(ctx, state, buttons, hoveredId) {
  const box = LAYOUT.statusBox;
  const waterFrac = getWaterFraction(state.water);
  const urgency = getWaterUrgency(state.water);
  const oilRatio = state.lantern.oil / state.lantern.maxOil;

  ctx.save();
  ctx.fillStyle = PALETTE.mapDesk;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.stroke();

  // Lantern gauge row
  const lx = box.x + 12;
  const lw = box.w - 24;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillText('LANTERN', lx, box.y + 18);

  ctx.textAlign = 'right';
  const oilColor = isLanternCritical(state.lantern)
    ? PALETTE.textDanger
    : isLanternLow(state.lantern)
      ? PALETTE.textWarn
      : PALETTE.oilAmber;
  ctx.fillStyle = oilColor;
  ctx.fillText(getLanternStatusLabel(state.lantern), lx + lw, box.y + 18);

  ctx.fillStyle = '#1a2736';
  ctx.beginPath();
  ctx.roundRect(lx, box.y + 28, lw, 11, 5);
  ctx.fill();
  ctx.fillStyle = oilColor;
  ctx.beginPath();
  ctx.roundRect(lx, box.y + 28, Math.max(2, lw * oilRatio), 11, 5);
  ctx.fill();

  // Floodwater gauge row
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText('FLOOD TIDE', lx, box.y + 55);

  const waterColor = urgency === 'CRITICAL' ? PALETTE.textDanger : urgency === 'RISING' ? '#58c7e8' : '#3ea3c7';
  ctx.textAlign = 'right';
  ctx.fillStyle = waterColor;
  ctx.fillText(`${Math.round(waterFrac * 100)}% · ${urgency}`, lx + lw, box.y + 55);

  ctx.fillStyle = '#1a2736';
  ctx.beginPath();
  ctx.roundRect(lx, box.y + 65, lw, 11, 5);
  ctx.fill();
  ctx.fillStyle = waterColor;
  ctx.beginPath();
  ctx.roundRect(lx, box.y + 65, Math.max(2, lw * waterFrac), 11, 5);
  ctx.fill();

  // Sidebar tool buttons
  for (const btn of buttons) {
    if (btn.x < LAYOUT.sidebar.x) continue;
    const isHover = hoveredId === btn.id && btn.enabled;
    ctx.fillStyle = !btn.enabled ? '#151f2b' : isHover ? '#243a52' : '#1a2b3d';
    ctx.strokeStyle = !btn.enabled ? '#243140' : isHover ? btn.accent : '#35506b';
    ctx.lineWidth = isHover ? 2 : 1.3;
    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = !btn.enabled ? '#5a6b7d' : btn.accent;
    ctx.font = btn.compact ? '800 10px "Trebuchet MS", sans-serif' : '700 11px "Trebuchet MS", sans-serif';
    ctx.fillText(btn.label, btn.x + btn.w * 0.5, btn.y + 14);

    ctx.fillStyle = '#8aa1b8';
    ctx.font = '700 9px "Trebuchet MS", sans-serif';
    ctx.fillText(`[${btn.hotkey}]`, btn.x + btn.w * 0.5, btn.y + 28);
  }
  ctx.restore();
}

function drawLegendPanel(ctx) {
  const box = LAYOUT.legendBox;
  ctx.save();
  ctx.fillStyle = PALETTE.mapDesk;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.panelAccent;
  ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ARCHIVE LEGEND & CONTROLS', box.x + 12, box.y + 18);

  const items = [
    { col: 0, row: 0, color: PALETTE.keyGold, shape: 'key', title: 'Brass Key', desc: 'Unlocks gate' },
    { col: 1, row: 0, color: PALETTE.gateGlow, shape: 'gate', title: 'Iron Gate', desc: 'Needs a key' },
    { col: 0, row: 1, color: PALETTE.oilAmber, shape: 'oil', title: 'Oil Flask', desc: 'Refuels light' },
    { col: 1, row: 1, color: PALETTE.chalkGlow, shape: 'chalk', title: 'Chalk [C]', desc: 'Mark junction' },
    { col: 0, row: 2, color: PALETTE.exitGold, shape: 'exit', title: 'Exit Stair', desc: 'Ascend floor' },
    { col: 1, row: 2, color: PALETTE.mapPlayer, shape: 'pulse', title: 'Pulse [SPC]', desc: 'Ping exit dir' },
  ];

  for (const item of items) {
    const ix = box.x + 14 + item.col * 148;
    const iy = box.y + 44 + item.row * 34;

    // Tiny crisp vector icon
    ctx.save();
    ctx.translate(ix + 8, iy);
    if (item.shape === 'key') {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-4, 0, 4, 0, Math.PI * 2);
      ctx.moveTo(0, 0);
      ctx.lineTo(8, 0);
      ctx.moveTo(5, 0);
      ctx.lineTo(5, 4);
      ctx.stroke();
    } else if (item.shape === 'gate') {
      ctx.fillStyle = item.color;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = '#151c24';
      ctx.fillRect(-2, -6, 1.8, 12);
      ctx.fillRect(2, -6, 1.8, 12);
    } else if (item.shape === 'oil') {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(0, 2, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d79b5c';
      ctx.fillRect(-2, -6, 4, 4);
    } else if (item.shape === 'chalk') {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-5, -5);
      ctx.lineTo(5, 5);
      ctx.moveTo(5, -5);
      ctx.lineTo(-5, 5);
      ctx.stroke();
    } else if (item.shape === 'exit') {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(-6, -6, 12, 12, 3);
      ctx.fill();
      ctx.fillStyle = '#3b2400';
      ctx.fillRect(-4, -3, 8, 2);
      ctx.fillRect(-3, 1, 6, 2);
    } else {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = PALETTE.exitGold;
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    ctx.fillText(item.title, ix + 24, iy - 5);
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 10px "Trebuchet MS", sans-serif';
    ctx.fillText(item.desc, ix + 24, iy + 8);
  }

  // Controls footer line
  ctx.fillStyle = 'rgba(153, 174, 194, 0.82)';
  ctx.font = '600 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD / Arrows Move · Click Maze Waypoint', box.x + box.w * 0.5, box.y + box.h - 14);
  ctx.restore();
}

function drawOverlayButton(ctx, btn, hoveredId) {
  const isHover = hoveredId === btn.id;
  ctx.save();
  if (btn.primary) {
    const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    grad.addColorStop(0, isHover ? '#ffe484' : '#f2c14e');
    grad.addColorStop(1, isHover ? '#e5a42b' : '#c98820');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#fff5cc';
    ctx.lineWidth = 1.8;
  } else {
    ctx.fillStyle = isHover ? '#273f57' : '#1b2c3e';
    ctx.strokeStyle = isHover ? PALETTE.panelAccent : '#3d5873';
    ctx.lineWidth = 1.5;
  }
  ctx.beginPath();
  ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = btn.primary ? '#1a1104' : PALETTE.textPrimary;
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(btn.label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);
  ctx.restore();
}

function drawModalOverlays(ctx, state, buttons, hoveredId) {
  if (state.mode === 'playing') return;
  const vp = LAYOUT.viewport;
  const cx = vp.x + vp.w * 0.5;
  const cy = vp.y + vp.h * 0.5;

  ctx.save();
  // Dim only the main maze viewport so the live Archive Map & HUD remain visible beside summary!
  ctx.fillStyle = state.mode === 'title' ? 'rgba(7, 14, 23, 0.72)' : 'rgba(7, 14, 23, 0.56)';
  ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

  if (state.mode === 'title') {
    const cw = 620;
    const ch = 408;
    ctx.fillStyle = 'rgba(14, 24, 36, 0.95)';
    ctx.strokeStyle = PALETTE.panelAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.panelAccent;
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText('A FLOODED LIBRARY LABYRINTH', cx, cy - 160);

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = '800 36px Georgia, "Times New Roman", serif';
    ctx.fillText(GAME_TITLE, cx, cy - 120);

    ctx.fillStyle = '#c9d7e3';
    ctx.font = '600 14px "Trebuchet MS", sans-serif';
    ctx.fillText('Ascend the golden exit stair before rising floodwater claims the archive.', cx, cy - 78);

    const rules = [
      '1. Find Brass Keys hidden off-route to unlock Iron Gates blocking the exit.',
      '2. Refuel at Oil Flasks — low lantern oil slows movement and pauses mapping.',
      '3. Drop Chalk [C] at junctions and fire Compass Pulses [SPACE] for exit echo.',
      '4. Move smoothly with WASD / Arrows or click any corridor for a waypoint.',
    ];
    ctx.textAlign = 'left';
    ctx.font = '600 13px "Trebuchet MS", sans-serif';
    for (let i = 0; i < rules.length; i++) {
      ctx.fillStyle = i === 0 ? PALETTE.keyGold : i === 1 ? PALETTE.oilAmber : i === 2 ? PALETTE.chalkGlow : PALETTE.textPrimary;
      ctx.fillText(rules[i], cx - 270, cy - 30 + i * 28);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText(`SEED #${state.seed}   ·   BEST SCORE: ${state.bestScore.toLocaleString('en-US')}`, cx, cy + 98);
  } else if (state.mode === 'paused') {
    const cw = 390;
    const ch = 224;
    ctx.fillStyle = 'rgba(14, 24, 36, 0.95)';
    ctx.strokeStyle = PALETTE.panelAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.exitGold;
    ctx.font = '800 28px Georgia, serif';
    ctx.fillText('ARCHIVE PAUSED', cx, cy - 52);

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 13px "Trebuchet MS", sans-serif';
    ctx.fillText('WASD/Arrows Move · Space Pulse · C Chalk · M Audio', cx, cy - 8);
  } else if (state.mode === 'floorComplete' && state.summary) {
    const s = state.summary;
    const cw = 468;
    const ch = 424;
    ctx.fillStyle = 'rgba(13, 23, 35, 0.95)';
    ctx.strokeStyle = PALETTE.exitGold;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.panelAccent;
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText(`FLOOR ${s.floor} ASCENDED · ${s.floorName.toUpperCase()}`, cx - 196, cy - 170);

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = '800 30px Georgia, serif';
    ctx.fillText('STAIRWAY REACHED', cx - 196, cy - 134);

    // Grade seal medallion on right
    const gx = cx + 156;
    const gy = cy - 142;
    ctx.fillStyle = '#2d210b';
    ctx.strokeStyle = PALETTE.exitGold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gx, gy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.exitCore;
    ctx.font = '900 36px Georgia, serif';
    ctx.fillText(s.grade, gx, gy + 2);
    ctx.fillStyle = PALETTE.panelAccent;
    ctx.font = '700 10px "Trebuchet MS", sans-serif';
    ctx.fillText('GRADE', gx, gy + 45);

    // Breakdown ledger lines
    const rows = [
      ['Time Remaining', `${formatFloodTimer(s.timeLeftSec)}`, `+${s.timeBonus}`],
      ['Brass Keys & Gates', `${s.keysUsed} unlocked`, `+${s.keyBonus}`],
      ['Lantern Oil Left', `${s.oilPercent}%`, `+${s.oilBonus}`],
      ['Archive Explored', `${s.exploredPercent}% (${s.steps} steps)`, `+${s.exploredBonus}`],
      ['Floor Completion', `Floor ${s.floor}`, `+${s.floorBonus}`],
    ];

    let ry = cy - 72;
    for (const [label, detail, pts] of rows) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(cx - 196, ry - 14, 392, 28);
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.font = '700 13px "Trebuchet MS", sans-serif';
      ctx.fillText(label, cx - 186, ry);
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = '600 12px "Trebuchet MS", sans-serif';
      ctx.fillText(detail, cx - 22, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.exitGold;
      ctx.font = '800 14px "Trebuchet MS", sans-serif';
      ctx.fillText(pts, cx + 186, ry);
      ry += 34;
    }

    // Total & Best score strip
    ctx.strokeStyle = 'rgba(226, 180, 90, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 196, ry - 6);
    ctx.lineTo(cx + 196, ry - 6);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = '800 18px "Trebuchet MS", sans-serif';
    ctx.fillText(`TOTAL SCORE: ${s.totalScore.toLocaleString('en-US')}`, cx - 196, ry + 18);

    ctx.textAlign = 'right';
    ctx.fillStyle = s.isNewBest ? '#73f0b0' : PALETTE.textMuted;
    ctx.font = '700 13px "Trebuchet MS", sans-serif';
    ctx.fillText(
      s.isNewBest ? `NEW BEST: ${s.bestScore.toLocaleString('en-US')}` : `BEST: ${s.bestScore.toLocaleString('en-US')}`,
      cx + 196,
      ry + 18
    );
  } else if (state.mode === 'gameOver') {
    const cw = 446;
    const ch = 350;
    ctx.fillStyle = 'rgba(13, 22, 34, 0.96)';
    ctx.strokeStyle = PALETTE.textDanger;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.textDanger;
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillText('THE FLOODWATER CLAIMED THE STACKS', cx, cy - 122);

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.font = '800 32px Georgia, serif';
    ctx.fillText('ARCHIVE FLOODED', cx, cy - 82);

    const stats = [
      `Floor Reached: ${state.floor} (${state.maze.name})`,
      `Steps Taken: ${state.player.steps}   ·   Explored: ${getExploredPercent(state.archiveMap)}%`,
      `Final Score: ${state.score.toLocaleString('en-US')}   ·   Best Score: ${state.bestScore.toLocaleString('en-US')}`,
    ];
    ctx.font = '600 14px "Trebuchet MS", sans-serif';
    for (let i = 0; i < stats.length; i++) {
      ctx.fillStyle = i === 2 ? PALETTE.exitGold : '#c9d7e3';
      ctx.fillText(stats[i], cx, cy - 22 + i * 32);
    }
  }

  // Draw overlay buttons
  for (const btn of buttons) {
    if (btn.x < LAYOUT.sidebar.x) {
      drawOverlayButton(ctx, btn, hoveredId);
    }
  }
  ctx.restore();
}

/**
 * Renders the complete HUD (top bar, right sidebar with live Archive Map,
 * gauges, clickable tool buttons, legend, and any active modal screen).
 */
export function renderHud(ctx, state, hoveredButtonId) {
  const buttons = getInteractiveButtons(state);

  // Sidebar background
  const sb = LAYOUT.sidebar;
  ctx.fillStyle = PALETTE.panelBg;
  ctx.fillRect(sb.x, sb.y, sb.w, sb.h);

  drawTopBar(ctx, state);
  drawArchiveMap(
    ctx,
    LAYOUT.mapBox,
    state.maze,
    state.archiveMap,
    state.player,
    state.lantern,
    getWaterFraction(state.water),
    state.timeSec
  );
  drawStatusAndToolsPanel(ctx, state, buttons, hoveredButtonId);
  drawLegendPanel(ctx);
  drawModalOverlays(ctx, state, buttons, hoveredButtonId);

  // Outer frame crispness
  ctx.strokeStyle = '#1f3346';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, CANVAS_WIDTH - 1, CANVAS_HEIGHT - 1);
}

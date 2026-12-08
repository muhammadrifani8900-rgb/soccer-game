// Floodlit stadium renderer: terraced stands, animated crowd, LED boards, striped pitch, and 3D flexing goals.

import { WORLD } from './config.js';

export function renderStadiumAndPitch(ctx, state) {
  drawStadiumShell(ctx, state);
  drawCrowdSpectators(ctx, state);
  drawPerimeterBoards(ctx, state);
  drawTurfAndMarkings(ctx, state);
  drawCornerFlags(ctx, state);
  drawGoalBackStructure(ctx, state, 0);
  drawGoalBackStructure(ctx, state, 1);
}

export function renderGoalForeground(ctx, state) {
  drawGoalFrontFrame(ctx, state, 0);
  drawGoalFrontFrame(ctx, state, 1);
  drawFloodlightBeams(ctx, state);
}

function drawStadiumShell(ctx, state) {
  // Deep night stadium concrete base
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  bg.addColorStop(0, '#0a1220');
  bg.addColorStop(0.5, '#0f1c2e');
  bg.addColorStop(1, '#08101c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  // Terraced stand tiers (north, south, west, east)
  ctx.fillStyle = '#152236';
  ctx.fillRect(92, 10, 1096, 86); // North stand
  ctx.fillRect(92, 720, 1096, 72); // South stand
  ctx.fillRect(8, 104, 72, 608); // West stand
  ctx.fillRect(1200, 104, 72, 608); // East stand

  // Concrete step lines & stand entrance vomitories for architectural depth
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1.2;
  for (let row = 0; row < 4; row++) {
    const ny = 22 + row * 17;
    ctx.beginPath();
    ctx.moveTo(96, ny);
    ctx.lineTo(1184, ny);
    ctx.stroke();
  }
  for (let row = 0; row < 3; row++) {
    const sy = 732 + row * 18;
    ctx.beginPath();
    ctx.moveTo(96, sy);
    ctx.lineTo(1184, sy);
    ctx.stroke();
  }

  // Stand tunnel vomitories & front safety railings
  ctx.fillStyle = '#09101d';
  for (const vx of [280, 960]) {
    ctx.fillRect(vx, 12, 34, 24);
    ctx.fillRect(vx, 766, 34, 22);
  }
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(82, 97, 1116, 622);

  // Stadium pitch apron (emerald track surround)
  ctx.fillStyle = '#193d2b';
  ctx.fillRect(82, 98, 1116, 620);

  // Subtle dugouts along south touchline
  const homeClub = state.clubs[0];
  const awayClub = state.clubs[1];
  drawDugout(ctx, WORLD.centerX - 185, WORLD.pitchBottom + 10, homeClub.primary, homeClub.code);
  drawDugout(ctx, WORLD.centerX + 85, WORLD.pitchBottom + 10, awayClub.primary, awayClub.code);
}

function drawDugout(ctx, x, y, color, label) {
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, 100, 14);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 100, 3);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
  ctx.font = '700 8px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${label} BENCH`, x + 50, y + 11);
  ctx.restore();
}

function drawCrowdSpectators(ctx, state) {
  const t = state.time;
  const excitement = state.crowdExcitement;
  const waveActive = state.crowdWaveTimer > 0;
  const goalTeam = state.crowdGoalTeam;

  for (const fan of state.crowd) {
    const isCelebrating = waveActive && (goalTeam === -1 || fan.teamBias === goalTeam);
    const waveOffset = isCelebrating
      ? Math.max(0, Math.sin(t * 12 - fan.x * 0.015 + fan.phase)) * 7.5
      : Math.sin(t * (3.2 + excitement * 4.5) + fan.phase) * (0.9 + excitement * 2.2);

    const drawY = fan.y - waveOffset;

    // Seat shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(fan.x, fan.y + 4, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Torso jersey
    ctx.fillStyle = fan.color;
    ctx.beginPath();
    ctx.roundRect(fan.x - 4.4, drawY - 2, 8.8, 7.2, 2.5);
    ctx.fill();

    // Raised arms & fluttering scarves during excitement or goals
    if (isCelebrating || excitement > 0.72) {
      ctx.strokeStyle = fan.scarf ?? fan.color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(fan.x - 4, drawY);
      ctx.lineTo(fan.x - 6.5, drawY - 5.5 - Math.sin(t * 14 + fan.phase) * 2);
      ctx.moveTo(fan.x + 4, drawY);
      ctx.lineTo(fan.x + 6.5, drawY - 5.5 + Math.cos(t * 14 + fan.phase) * 2);
      ctx.stroke();

      if (fan.scarf) {
        ctx.strokeStyle = fan.scarf;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(fan.x - 7, drawY - 6.5);
        ctx.quadraticCurveTo(fan.x, drawY - 9.5 - Math.sin(t * 15 + fan.phase) * 2.2, fan.x + 7, drawY - 6.5);
        ctx.stroke();
      }
    }

    // Head
    ctx.fillStyle = '#e2c4a6';
    ctx.beginPath();
    ctx.arc(fan.x, drawY - 4.2, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPerimeterBoards(ctx, state) {
  const home = state.clubs[0];
  const away = state.clubs[1];
  const goalFlash = state.phase === 'goal';
  const boardY = WORLD.pitchTop - 22;
  const boardW = WORLD.pitchWidth;

  // LED board chassis along north touchline
  ctx.fillStyle = '#090d16';
  ctx.fillRect(WORLD.pitchLeft, boardY, boardW, 13);

  const segments = 6;
  const segW = boardW / segments;
  const messages = goalFlash
    ? [`GOAL! ${state.clubs[state.crowdGoalTeam]?.name ?? 'VERDANT XI'}`, 'CROWD ERUPTS', 'FLOODLIT CUP']
    : ['VERDANT XI CUP', `${home.name} vs ${away.name}`, 'FLOODLIT ARENA'];

  for (let i = 0; i < segments; i++) {
    const sx = WORLD.pitchLeft + i * segW;
    const accent = goalFlash
      ? (i % 2 === 0 ? state.clubs[state.crowdGoalTeam]?.primary ?? '#f59e0b' : '#facc15')
      : i % 2 === 0
      ? home.primary
      : away.primary;

    ctx.fillStyle = accent;
    ctx.fillRect(sx + 2, boardY + 1.5, segW - 4, 10);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(messages[i % messages.length], sx + segW * 0.5, boardY + 9.2);
  }
}

function drawTurfAndMarkings(ctx, state) {
  const left = WORLD.pitchLeft;
  const top = WORLD.pitchTop;
  const w = WORLD.pitchWidth;
  const h = WORLD.pitchHeight;
  const stripes = 14;
  const stripeW = w / stripes;

  // Alternating mowed lush grass stripes
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2d7d38' : '#266d31';
    ctx.fillRect(left + i * stripeW, top, stripeW + 0.6, h);
  }

  // Subtle horizontal cross-cut sheen for authentic stadium turf texture
  const crossStripes = 8;
  const ch = h / crossStripes;
  for (let j = 0; j < crossStripes; j++) {
    ctx.fillStyle = j % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(left, top + j * ch, w, ch);
  }

  // Subtle floodlit center illumination radial glow
  const glow = ctx.createRadialGradient(WORLD.centerX, WORLD.centerY, 80, WORLD.centerX, WORLD.centerY, 640);
  glow.addColorStop(0, 'rgba(255, 255, 230, 0.08)');
  glow.addColorStop(0.65, 'rgba(255, 255, 255, 0.01)');
  glow.addColorStop(1, 'rgba(3, 12, 8, 0.22)');
  ctx.fillStyle = glow;
  ctx.fillRect(left, top, w, h);

  // Subtle worn turf patches right in front of each goalmouth
  drawGoalWear(ctx, left + 26, WORLD.centerY);
  drawGoalWear(ctx, WORLD.pitchRight - 26, WORLD.centerY);

  // Crisp regulation white pitch lines
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 252, 248, 0.92)';
  ctx.fillStyle = 'rgba(248, 252, 248, 0.92)';
  ctx.lineWidth = 2.4;

  // Outer boundary
  ctx.strokeRect(left, top, w, h);

  // Halfway line & center circle
  ctx.beginPath();
  ctx.moveTo(WORLD.centerX, top);
  ctx.lineTo(WORLD.centerX, WORLD.pitchBottom);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(WORLD.centerX, WORLD.centerY, WORLD.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(WORLD.centerX, WORLD.centerY, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right Penalty Areas + Goal Areas + Spots + Arcs
  const penTop = WORLD.centerY - WORLD.penaltyWidth * 0.5;
  const gBoxTop = WORLD.centerY - WORLD.goalBoxWidth * 0.5;

  // Left penalty box
  ctx.strokeRect(left, penTop, WORLD.penaltyDepth, WORLD.penaltyWidth);
  ctx.strokeRect(left, gBoxTop, WORLD.goalBoxDepth, WORLD.goalBoxWidth);
  ctx.beginPath();
  ctx.arc(left + WORLD.penaltySpotDist, WORLD.centerY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(left + WORLD.penaltySpotDist, WORLD.centerY, 64, -0.68, 0.68);
  ctx.stroke();

  // Right penalty box
  ctx.strokeRect(WORLD.pitchRight - WORLD.penaltyDepth, penTop, WORLD.penaltyDepth, WORLD.penaltyWidth);
  ctx.strokeRect(WORLD.pitchRight - WORLD.goalBoxDepth, gBoxTop, WORLD.goalBoxDepth, WORLD.goalBoxWidth);
  ctx.beginPath();
  ctx.arc(WORLD.pitchRight - WORLD.penaltySpotDist, WORLD.centerY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(WORLD.pitchRight - WORLD.penaltySpotDist, WORLD.centerY, 64, Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();

  // Four corner quadrant arcs
  const cr = 16;
  drawCornerArc(ctx, left, top, cr, 0, Math.PI * 0.5);
  drawCornerArc(ctx, WORLD.pitchRight, top, cr, Math.PI * 0.5, Math.PI);
  drawCornerArc(ctx, WORLD.pitchRight, WORLD.pitchBottom, cr, Math.PI, Math.PI * 1.5);
  drawCornerArc(ctx, left, WORLD.pitchBottom, cr, Math.PI * 1.5, Math.PI * 2);

  // Subtle pass trajectory ribbons on the pitch
  for (const arc of state.passArcs) {
    const alpha = (arc.life / arc.maxLife) * 0.55;
    const color = arc.team === 0 ? 'rgba(250, 204, 21,' : 'rgba(125, 211, 252,';
    ctx.strokeStyle = `${color} ${alpha.toFixed(3)})`;
    ctx.lineWidth = arc.kind === 'through' ? 2.6 : 1.8;
    ctx.setLineDash(arc.kind === 'through' ? [8, 5] : [4, 4]);
    ctx.beginPath();
    ctx.moveTo(arc.x1, arc.y1);
    ctx.lineTo(arc.x2, arc.y2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawGoalWear(ctx, cx, cy) {
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
  grad.addColorStop(0, 'rgba(130, 118, 66, 0.24)');
  grad.addColorStop(1, 'rgba(130, 118, 66, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 24, 44, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCornerArc(ctx, x, y, r, start, end) {
  ctx.beginPath();
  ctx.arc(x, y, r, start, end);
  ctx.stroke();
}

function drawCornerFlags(ctx, state) {
  const corners = [
    { x: WORLD.pitchLeft, y: WORLD.pitchTop, dir: 1 },
    { x: WORLD.pitchRight, y: WORLD.pitchTop, dir: -1 },
    { x: WORLD.pitchRight, y: WORLD.pitchBottom, dir: -1 },
    { x: WORLD.pitchLeft, y: WORLD.pitchBottom, dir: 1 },
  ];
  const flutter = Math.sin(state.time * 7.5) * 2.4;

  for (const c of corners) {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x, c.y - 16);
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 16);
    ctx.lineTo(c.x + c.dir * 11, c.y - 12.5 + flutter);
    ctx.lineTo(c.x, c.y - 9);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGoalBackStructure(ctx, state, sideIndex) {
  const isLeft = sideIndex === 0;
  const lineX = isLeft ? WORLD.pitchLeft : WORLD.pitchRight;
  const dir = isLeft ? -1 : 1;
  const backX = lineX + dir * WORLD.goalDepth;
  const topY = WORLD.centerY - WORLD.goalWidth * 0.5;
  const botY = WORLD.centerY + WORLD.goalWidth * 0.5;
  const net = state.nets[sideIndex];
  const bulgePx = net.bulge * 19;

  ctx.save();
  // Ground interior dark turf shadow inside the goal
  ctx.fillStyle = 'rgba(10, 28, 18, 0.52)';
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(backX, topY + 6);
  ctx.lineTo(backX, botY - 6);
  ctx.lineTo(lineX, botY);
  ctx.closePath();
  ctx.fill();

  // Dynamic flexing net mesh (vertical & horizontal cords deformed around impact point)
  const netStruck = net.bulge > 0.12;
  ctx.strokeStyle = netStruck ? 'rgba(254, 249, 195, 0.72)' : 'rgba(241, 245, 249, 0.52)';
  ctx.lineWidth = netStruck ? 1.35 : 1.1;

  const hLines = 11;
  for (let i = 0; i <= hLines; i++) {
    const frac = i / hLines;
    const yFront = topY + frac * (botY - topY);
    const yBack = (topY + 6) + frac * (botY - topY - 12);
    const distImpact = Math.abs(yBack - net.impactY) / 72;
    const localBulge = bulgePx * Math.exp(-distImpact * distImpact) * Math.cos(net.ripplePhase * 0.25);

    ctx.beginPath();
    ctx.moveTo(lineX, yFront);
    ctx.quadraticCurveTo(
      (lineX + backX) * 0.5 + dir * localBulge * 0.6,
      (yFront + yBack) * 0.5,
      backX + dir * localBulge,
      yBack
    );
    ctx.stroke();
  }

  const vLines = 5;
  for (let j = 1; j <= vLines; j++) {
    const frac = j / vLines;
    const xBase = lineX + dir * WORLD.goalDepth * frac;
    const yStart = topY + 6 * frac;
    const yEnd = botY - 6 * frac;
    ctx.beginPath();
    ctx.moveTo(xBase, yStart);
    ctx.quadraticCurveTo(
      xBase + dir * bulgePx * frac * 1.15,
      net.impactY,
      xBase,
      yEnd
    );
    ctx.stroke();
  }

  // Back frame stanchions
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(backX, topY + 6);
  ctx.lineTo(backX, botY - 6);
  ctx.lineTo(lineX, botY);
  ctx.stroke();
  ctx.restore();
}

function drawGoalFrontFrame(ctx, state, sideIndex) {
  const isLeft = sideIndex === 0;
  const lineX = isLeft ? WORLD.pitchLeft : WORLD.pitchRight;
  const dir = isLeft ? -1 : 1;
  const topY = WORLD.centerY - WORLD.goalWidth * 0.5;
  const botY = WORLD.centerY + WORLD.goalWidth * 0.5;
  const liftOffset = 14; // 2.5D vertical extrusion of crossbar & posts

  ctx.save();
  // Elevated crossbar shadow & roof net edge
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(lineX, topY - liftOffset);
  ctx.lineTo(lineX + dir * (WORLD.goalDepth - 4), topY + 2 - liftOffset * 0.5);
  ctx.lineTo(lineX + dir * (WORLD.goalDepth - 4), botY - 2 - liftOffset * 0.5);
  ctx.lineTo(lineX, botY - liftOffset);
  ctx.stroke();

  // Metallic white crossbar (extruded upward for 3D depth)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lineX, topY - liftOffset);
  ctx.lineTo(lineX, botY - liftOffset);
  ctx.stroke();

  // Two vertical 3D goalposts connecting turf to crossbar
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(lineX, topY - liftOffset);
  ctx.moveTo(lineX, botY);
  ctx.lineTo(lineX, botY - liftOffset);
  ctx.stroke();

  // Metallic specular highlight on posts
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(lineX, topY, 3.6, 0, Math.PI * 2);
  ctx.arc(lineX, botY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFloodlightBeams(ctx, state) {
  const pulse = state.phase === 'goal' ? 0.14 + Math.sin(state.time * 16) * 0.04 : 0.075;
  const towers = [
    { x: 32, y: 24, tx: 380, ty: 270 },
    { x: WORLD.width - 32, y: 24, tx: WORLD.width - 380, ty: 270 },
    { x: 32, y: WORLD.height - 20, tx: 380, ty: WORLD.height - 260 },
    { x: WORLD.width - 32, y: WORLD.height - 20, tx: WORLD.width - 380, ty: WORLD.height - 260 },
  ];

  ctx.save();
  for (const tw of towers) {
    const grad = ctx.createRadialGradient(tw.x, tw.y, 4, tw.x, tw.y, 330);
    grad.addColorStop(0, `rgba(255, 251, 235, ${(pulse * 3.0).toFixed(3)})`);
    grad.addColorStop(0.28, `rgba(254, 249, 195, ${pulse.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(tw.x, tw.y, 330, 0, Math.PI * 2);
    ctx.fill();

    // Multi-bulb stadium floodlight gantry housing
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(tw.x - 13, tw.y - 9, 26, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef9c3';
    for (const bx of [-7, 0, 7]) {
      for (const by of [-3.5, 3.5]) {
        ctx.beginPath();
        ctx.arc(tw.x + bx, tw.y + by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// 2.5D player renderer (kits, squad numbers, strides, stamina/aim rings), 3D ball with trails, and particles.

import { PHYSICS, WORLD } from './config.js';
import { getPlayerById } from './state.js';

export function renderEntitiesAndEffects(ctx, state, input) {
  // Draw particles on turf underneath actors
  renderParticles(ctx, state, false);

  // Depth-sort all players and the ball by Y coordinate so closer actors cleanly overlap farther ones
  const drawables = state.players.map((p) => ({ kind: 'player', y: p.y, ref: p }));
  drawables.push({ kind: 'ball', y: state.ball.y + 1, ref: state.ball });
  drawables.sort((a, b) => a.y - b.y);

  // First draw tactical rings & ground shadows so they sit flat on the grass
  for (const p of state.players) {
    drawPlayerGroundIndicators(ctx, state, p, input);
  }
  drawBallShadowAndTrail(ctx, state);

  // Draw sorted 2.5D sprites
  for (const item of drawables) {
    if (item.kind === 'player') {
      drawPlayerSprite(ctx, state, item.ref);
    } else {
      drawSoccerBall(ctx, state.ball);
    }
  }

  // Draw airborne confetti & sparks on top
  renderParticles(ctx, state, true);
}

function drawPlayerGroundIndicators(ctx, state, p, input) {
  const isControlled = !state.demoMode && p.id === state.controlledId;
  const isPassTarget = !state.demoMode && p.id === state.passTargetId;
  const isSecondPress = !state.demoMode && p.id === state.pressingTeammateId;
  const hasBall = state.ball.ownerId === p.id;

  ctx.save();
  // Soft contact shadow
  ctx.fillStyle = 'rgba(4, 18, 10, 0.42)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 7, 13.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Compact stamina bar shown on active player, pressing teammates, or visibly tired runners
  const showMiniStamina = !isControlled && (isSecondPress || (p.role !== 'GK' && p.stamina < 80));
  if (showMiniStamina) {
    const bw = 24;
    const bx = p.x - bw * 0.5;
    const by = p.y + 15;
    const sf = Math.max(0, Math.min(1, p.stamina / 100));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 4.5);
    ctx.fillStyle = sf > 0.45 ? '#22c55e' : sf > 0.22 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, bw * sf, 2.5);
  }

  // Pass target dashed halo so shaping a move reads clearly
  if (isPassTarget) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.94)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 7, 22, 11.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target chevron & subtle nameplate above receiver
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 31);
    ctx.lineTo(p.x - 5.5, p.y - 38.5);
    ctx.lineTo(p.x + 5.5, p.y - 38.5);
    ctx.closePath();
    ctx.fill();

    drawPitchNameplate(ctx, p.x, p.y + 23, `#${p.num} ${p.name.split(' ').pop().toUpperCase()}`, '#fde047');
  }

  // Second-man pressing teammate indicator
  if (isSecondPress) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 6, 19, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS', p.x, p.y - 27);
  }

  // Active controlled player tactical ring, stamina arc, aim vector, and charge gauge
  if (isControlled) {
    const aimAngle = input ? input.getAimAngle(p) : p.facing;

    // Outer tactical gold ring
    ctx.strokeStyle = hasBall ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 6, 19, 9.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Directional aim arrow + subtle dotted aiming line when holding ball
    const tipDist = hasBall ? 34 : 27;
    const ax = p.x + Math.cos(aimAngle) * tipDist;
    const ay = p.y + 6 + Math.sin(aimAngle) * (tipDist * 0.62);

    if (hasBall) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(aimAngle) * 20, p.y + 6 + Math.sin(aimAngle) * 12);
      ctx.lineTo(p.x + Math.cos(aimAngle) * 76, p.y + 6 + Math.sin(aimAngle) * 48);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = hasBall ? '#fde047' : '#7dd3fc';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - Math.cos(aimAngle - 0.5) * 8, ay - Math.sin(aimAngle - 0.5) * 5.2);
    ctx.lineTo(ax - Math.cos(aimAngle + 0.5) * 8, ay - Math.sin(aimAngle + 0.5) * 5.2);
    ctx.closePath();
    ctx.fill();

    // Compact curved stamina bar right beneath feet + crisp nameplate
    const barW = 34;
    const barX = p.x - barW * 0.5;
    const barY = p.y + 19;
    const stamFrac = Math.max(0, Math.min(1, p.stamina / 100));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, 5.8);
    ctx.fillStyle = stamFrac > 0.45 ? '#22c55e' : stamFrac > 0.22 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(barX, barY, barW * stamFrac, 3.8);
    drawPitchNameplate(ctx, p.x, barY + 13, `#${p.num} ${p.name.split(' ').pop().toUpperCase()}`, hasBall ? '#fde047' : '#e2e8f0');

    // Power charge gauge directly above the active player when charging pass/shot
    if (state.charge.active && state.charge.ratio > 0.02) {
      const cw = 40;
      const cx = p.x - cw * 0.5;
      const cy = p.y - 40;
      const ratio = state.charge.ratio;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.beginPath();
      ctx.roundRect(cx - 2, cy - 2, cw + 4, 9, 3);
      ctx.fill();
      const grad = ctx.createLinearGradient(cx, cy, cx + cw, cy);
      grad.addColorStop(0, '#4ade80');
      grad.addColorStop(0.62, '#facc15');
      grad.addColorStop(1, '#ef4444');
      ctx.fillStyle = grad;
      ctx.fillRect(cx, cy, cw * ratio, 5);
    }
  }
  ctx.restore();
}

function drawPlayerSprite(ctx, state, p) {
  const club = state.clubs[p.team];
  const isGk = p.role === 'GK';
  const jersey = isGk ? club.gkPrimary : club.primary;
  const accent = isGk ? club.gkAccent : club.secondary;
  const shorts = isGk ? '#0f172a' : club.shorts;
  const speed = Math.hypot(p.vx, p.vy);
  const stride = speed > 14 ? Math.sin(p.stridePhase) : 0;
  const isSliding = p.tackleTimer > 0 && p.tackleType === 'slide';
  const isDiving = p.diveTimer > 0;

  ctx.save();
  ctx.translate(p.x, p.y);

  // Diving goalkeeper outstretched horizontal athletic pose
  if (isDiving) {
    const diveAngle = p.diveDirY >= 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
    ctx.rotate(diveAngle);
    ctx.translate(0, -6);

    // Boots & legs trailing
    ctx.fillStyle = shorts;
    ctx.fillRect(-5, 4, 10, 8);
    // Jersey torso stretched
    ctx.fillStyle = jersey;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-7, -11, 14, 16, 4);
    ctx.fill();
    ctx.stroke();
    // Outstretched gloved arms
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-5, -10);
    ctx.lineTo(-4, -22);
    ctx.moveTo(5, -10);
    ctx.lineTo(4, -22);
    ctx.stroke();
    // Head
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(0, -14, 5.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Slide tackle horizontal lunge pose
  if (isSliding) {
    ctx.rotate(p.facing * 0.35);
    ctx.translate(0, 3);
  }

  // Striding legs, socks & cleats
  const leftLegY = 4 + stride * 4.8;
  const rightLegY = 4 - stride * 4.8;
  const kickExtend = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.3) * Math.PI) * 8.5 : 0;

  // Socks & cleats
  ctx.fillStyle = accent;
  ctx.fillRect(-6.4, 2, 4.2, Math.max(2, leftLegY + 1));
  ctx.fillRect(2.2, 2, 4.2, Math.max(2, rightLegY + 1));
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(-4.4, leftLegY + 4, 3.8, 2.5, 0, 0, Math.PI * 2);
  ctx.ellipse(4.4 + Math.cos(p.facing) * kickExtend, rightLegY + 4 + Math.sin(p.facing) * kickExtend * 0.5, 4.0, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shorts
  ctx.fillStyle = shorts;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-8.8, -1.5, 17.6, 8, 2.8);
  ctx.fill();
  ctx.stroke();

  // Swinging athletic arms
  const bob = Math.abs(stride) * 1.8;
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10.5, -13 - bob);
  ctx.lineTo(-12.2, -5.5 - bob - stride * 3.5);
  ctx.moveTo(10.5, -13 - bob);
  ctx.lineTo(12.2, -5.5 - bob + stride * 3.5);
  ctx.stroke();

  // Athletic jersey torso with high-contrast dark outline
  ctx.fillStyle = jersey;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(-10.8, -17 - bob, 21.6, 17.2, 5.5);
  ctx.fill();
  ctx.stroke();

  // Club collar & central stripe for instant kit readability
  ctx.fillStyle = accent;
  ctx.fillRect(-9.8, -16.2 - bob, 19.6, 3.6);
  if (!isGk) {
    ctx.fillStyle = accent;
    ctx.fillRect(-2.4, -16.2 - bob, 4.8, 15.6);
  }

  // Squad number clearly printed on torso
  ctx.fillStyle = isGk ? '#0f172a' : '#ffffff';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.lineWidth = 2.5;
  ctx.font = '900 10.2px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(String(p.num), 0, -7.2 - bob);
  ctx.fillText(String(p.num), 0, -7.2 - bob);

  // Goalkeeper white gloves on hands
  if (isGk) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-12.5, -6.5 - bob, 3.1, 0, Math.PI * 2);
    ctx.arc(12.5, -6.5 - bob, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Head + hair facing direction cue
  const lookX = Math.cos(p.facing) * 1.8;
  const lookY = Math.sin(p.facing) * 1.1;
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(lookX * 0.5, -21.8 - bob, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(lookX * 0.35 - lookX * 0.3, -23.4 - bob + lookY * 0.15, 6.0, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();

  ctx.restore();
}

function drawBallShadowAndTrail(ctx, state) {
  const ball = state.ball;
  ctx.save();

  // Rising shot or crisp pass ribbon trail
  if (ball.trail.length > 2) {
    const isShot = ball.kind === 'shot';
    const isLob = ball.kind === 'lob';
    for (let i = 1; i < ball.trail.length; i++) {
      const prev = ball.trail[i - 1];
      const curr = ball.trail[i];
      const frac = i / ball.trail.length;
      const py = prev.y - prev.z * 0.62;
      const cy = curr.y - curr.z * 0.62;

      ctx.strokeStyle = isShot
        ? `rgba(250, 204, 21, ${(frac * 0.78).toFixed(3)})`
        : isLob
        ? `rgba(125, 211, 252, ${(frac * 0.65).toFixed(3)})`
        : `rgba(248, 250, 252, ${(frac * 0.52).toFixed(3)})`;
      ctx.lineWidth = (isShot ? 9.5 : 5.5) * frac;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, py);
      ctx.lineTo(curr.x, cy);
      ctx.stroke();
    }
  }

  // Ground shadow separates vertically from the ball as z rises!
  const heightNorm = Math.min(1, ball.z / 65);
  const shadowX = ball.x + ball.z * 0.14;
  const shadowY = ball.y + 4;
  const shadowRx = PHYSICS.ballRadius * (1.1 - heightNorm * 0.3);
  const shadowRy = PHYSICS.ballRadius * (0.62 - heightNorm * 0.16);
  ctx.fillStyle = `rgba(2, 12, 6, ${(0.52 - heightNorm * 0.22).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(shadowX, shadowY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle vertical height cue when the ball rises sharply off the grass
  if (ball.z > 10) {
    ctx.strokeStyle = 'rgba(254, 249, 195, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(shadowX, shadowY);
    ctx.lineTo(ball.x, ball.y - ball.z * 0.62 + PHYSICS.ballRadius);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawPitchNameplate(ctx, x, y, text, color) {
  ctx.save();
  ctx.font = '800 8.5px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = 'rgba(8, 13, 24, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x - w * 0.5, y - 6, w, 12, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.4);
  ctx.restore();
}

function drawSoccerBall(ctx, ball) {
  const visualY = ball.y - ball.z * 0.62;
  const radius = PHYSICS.ballRadius * (1 + Math.min(0.45, ball.z / 110));

  ctx.save();
  ctx.translate(ball.x, visualY);

  // Subtle glow halo when ball is struck hard so it reads effortlessly at high speed
  if (ball.kind === 'shot' && Math.hypot(ball.vx, ball.vy) > 360) {
    const aura = ctx.createRadialGradient(0, 0, radius * 0.5, 0, 0, radius * 2.2);
    aura.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
    aura.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spherical white leather body
  const sphere = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, radius * 0.12, 0, 0, radius);
  sphere.addColorStop(0, '#ffffff');
  sphere.addColorStop(0.75, '#f1f5f9');
  sphere.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Rotating dark pentagon panels inside ball clip
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(ball.rollAngle);
  ctx.fillStyle = '#0f172a';
  drawPentagon(ctx, 0, 0, radius * 0.36);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    drawPentagon(ctx, Math.cos(a) * radius * 0.88, Math.sin(a) * radius * 0.88, radius * 0.32);
  }
  ctx.restore();

  // Crisp outer rim stroke
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawPentagon(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI * 0.5 + (i / 5) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function renderParticles(ctx, state, airbornePass) {
  ctx.save();
  for (const p of state.particles) {
    const isAirborne = p.kind === 'confetti' || p.kind === 'spark';
    if (isAirborne !== airbornePass) continue;
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    const py = p.y - p.z * 0.62;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;

    if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.x, py);
      ctx.rotate(p.angle);
      ctx.fillRect(-p.size * 0.5, -p.size * 0.28, p.size, p.size * 0.56);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, py, p.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

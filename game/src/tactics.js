// Tactical team AI: formation anchors, off-ball runs, pressing roles, pass-target selection, and goalkeepers.

import { FORMATION_ANCHORS, PHYSICS, TACTICS, WORLD } from './config.js';
import { getPlayerById } from './state.js';

export function clampToPitch(x, y, margin = 12) {
  return {
    x: Math.max(WORLD.pitchLeft + margin, Math.min(WORLD.pitchRight - margin, x)),
    y: Math.max(WORLD.pitchTop + margin, Math.min(WORLD.pitchBottom - margin, y)),
  };
}

export function findPassTarget(state, passer, aimAngle, preferLead = false) {
  let best = null;
  let bestScore = -Infinity;
  const aimX = Math.cos(aimAngle);
  const aimY = Math.sin(aimAngle);
  const attackDir = passer.team === 0 ? 1 : -1;

  for (const mate of state.players) {
    if (mate.team !== passer.team || mate.id === passer.id) continue;
    const leadX = preferLead ? mate.x + mate.vx * 0.42 + attackDir * 36 : mate.x + mate.vx * 0.16;
    const leadY = preferLead ? mate.y + mate.vy * 0.42 : mate.y + mate.vy * 0.16;
    const dx = leadX - passer.x;
    const dy = leadY - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 38 || dist > 620) continue;

    const dot = (dx * aimX + dy * aimY) / dist;
    if (dot < 0.45) continue;

    // Penalize passes blocked closely by an opponent
    let laneClear = 1.0;
    for (const opp of state.players) {
      if (opp.team === passer.team) continue;
      const proj = ((opp.x - passer.x) * dx + (opp.y - passer.y) * dy) / (dist * dist);
      if (proj > 0.1 && proj < 0.92) {
        const px = passer.x + dx * proj;
        const py = passer.y + dy * proj;
        const off = Math.hypot(opp.x - px, opp.y - py);
        if (off < 28) laneClear -= (28 - off) / 36;
      }
    }

    const forwardBonus = preferLead ? ((dx * attackDir) / 480) * 0.42 : 0;
    const gkPenalty = mate.role === 'GK' ? -0.35 : 0;
    const distPenalty = Math.abs(dist - 220) / 850;
    const score = dot * 2.2 + laneClear * 0.65 + forwardBonus + gkPenalty - distPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

export function findBestSwitchTarget(state, teamIndex, excludeId = null) {
  const ball = state.ball;
  const predX = ball.x + ball.vx * 0.25;
  const predY = ball.y + ball.vy * 0.25;
  let best = null;
  let bestDist = Infinity;

  for (const p of state.players) {
    if (p.team !== teamIndex || p.role === 'GK' || p.id === excludeId) continue;
    const d = Math.hypot(p.x - predX, p.y - predY);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function computeFormationSpot(state, player) {
  const isHome = player.team === 0;
  const tactic = TACTICS[state.tactics[player.team]] ?? TACTICS.balanced;
  const anchor = FORMATION_ANCHORS[player.role];
  const ballRx = (state.ball.x - WORLD.pitchLeft) / WORLD.pitchWidth;
  const ballRy = (state.ball.y - WORLD.pitchTop) / WORLD.pitchHeight;
  const owner = getPlayerById(state, state.ball.ownerId);
  const teamHasBall = owner ? owner.team === player.team : state.lastTouchTeam === player.team;

  const baseRx = isHome ? anchor.rx : 1 - anchor.rx;
  const baseRy = isHome ? anchor.ry : 1 - anchor.ry;
  const attackDir = isHome ? 1 : -1;

  // Dynamic phase shift: push up with possession, drop into compact block on defense
  const phasePush = (teamHasBall ? 0.11 : -0.07) + tactic.linePush;
  const ballPull = (ballRx - 0.5) * (player.role === 'ST' ? 0.46 : 0.55);
  let targetRx = baseRx + attackDir * phasePush + ballPull;

  // Off-ball diagonal runs into channels when team builds an attack
  let targetRy = 0.5 + (baseRy - 0.5) * (teamHasBall ? tactic.attackSpread : tactic.compactness);
  targetRy += (ballRy - 0.5) * 0.24;

  if (teamHasBall && (player.role === 'ST' || player.role === 'LM' || player.role === 'RM')) {
    const wave = Math.sin(state.time * 1.45 + player.slot * 2.1);
    if (player.role === 'ST') {
      targetRx += attackDir * (0.06 + wave * 0.035);
      targetRy += (ballRy < 0.5 ? 0.08 : -0.08);
    } else {
      targetRx += attackDir * (0.07 + Math.max(0, wave) * 0.045);
    }
    player.callForBall = Math.max(0, wave);
  } else {
    player.callForBall = 0;
  }

  targetRx = Math.max(0.11, Math.min(0.89, targetRx));
  targetRy = Math.max(0.10, Math.min(0.90, targetRy));

  return {
    x: WORLD.pitchLeft + targetRx * WORLD.pitchWidth,
    y: WORLD.pitchTop + targetRy * WORLD.pitchHeight,
  };
}

export function steerPlayerToward(player, tx, ty, wantSprint, dt, speedScale = 1.0, hasBall = false) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);

  const tired = player.stamina < PHYSICS.lowStaminaThreshold;
  const sprinting = wantSprint && player.stamina > 4 && dist > 16;
  const baseMax = sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed;
  const staminaFactor = tired ? 0.78 + (player.stamina / PHYSICS.lowStaminaThreshold) * 0.22 : 1.0;
  const dribbleFactor = hasBall ? PHYSICS.dribblePenalty : 1.0;
  const maxSpeed = baseMax * player.pace * staminaFactor * dribbleFactor * speedScale;

  if (dist > 4) {
    const desiredVx = (dx / dist) * Math.min(maxSpeed, dist * 5.8);
    const desiredVy = (dy / dist) * Math.min(maxSpeed, dist * 5.8);
    const accel = Math.min(1, dt * (hasBall ? 9.5 : 11.5));
    player.vx += (desiredVx - player.vx) * accel;
    player.vy += (desiredVy - player.vy) * accel;
    player.facing = Math.atan2(dy, dx);
  } else {
    player.vx *= Math.max(0, 1 - 10 * dt);
    player.vy *= Math.max(0, 1 - 10 * dt);
  }

  // Stamina drain vs recovery
  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrainSprint * dt);
  } else if (dist > 10) {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRegenJog * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRegenIdle * dt);
  }
}

export function stepGoalkeeperAI(state, gk, dt, actions) {
  const isHome = gk.team === 0;
  const goalX = isHome ? WORLD.pitchLeft + 24 : WORLD.pitchRight - 24;
  const ball = state.ball;
  const goalHalf = WORLD.goalWidth * 0.44;

  // If keeper holds the ball, quickly distribute to a wide teammate
  if (ball.ownerId === gk.id) {
    gk.aiDecisionTimer -= dt;
    gk.vx *= 0.82;
    gk.vy *= 0.82;
    gk.facing = isHome ? 0 : Math.PI;
    if (gk.aiDecisionTimer <= 0) {
      const target = pickBestOutletMate(state, gk);
      if (target) {
        const angle = Math.atan2(target.y - gk.y, target.x - gk.x);
        actions.executePass(gk, angle, 0.55, false, true);
      } else {
        actions.executePass(gk, isHome ? 0 : Math.PI, 0.72, false, true);
      }
      gk.aiDecisionTimer = 0.55;
    }
    return;
  }

  // Anticipate incoming fast shots and dive!
  const movingTowardGoal = isHome ? ball.vx < -170 : ball.vx > 170;
  const distToGoalLine = Math.abs(ball.x - goalX);
  if (movingTowardGoal && distToGoalLine < 290 && ball.ownerId === null) {
    const tImpact = Math.max(0.05, Math.min(0.65, distToGoalLine / Math.max(120, Math.abs(ball.vx))));
    const predY = Math.max(WORLD.centerY - goalHalf, Math.min(WORLD.centerY + goalHalf, ball.y + ball.vy * tImpact));
    const dy = predY - gk.y;

    if (Math.abs(dy) > 22 && tImpact < 0.36 && gk.diveTimer <= 0 && ball.z < WORLD.crossbarZ + 8) {
      gk.diveTimer = 0.44;
      gk.diveDirY = Math.sign(dy);
      gk.vy = gk.diveDirY * 248 * state.difficulty.aiReaction;
      gk.vx = (isHome ? 14 : -14);
      gk.facing = isHome ? 0 : Math.PI;
      return;
    }

    steerPlayerToward(gk, goalX, predY, true, dt, 1.08);
    gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
    return;
  }

  // Angle-bisector positioning when ball is in play
  const advance = Math.max(0, Math.min(34, (360 - distToGoalLine) * 0.11));
  const targetX = isHome ? WORLD.pitchLeft + 24 + advance : WORLD.pitchRight - 24 - advance;
  const clampedBallY = Math.max(WORLD.centerY - goalHalf, Math.min(WORLD.centerY + goalHalf, ball.y));
  const targetY = WORLD.centerY + (clampedBallY - WORLD.centerY) * 0.72;
  steerPlayerToward(gk, targetX, targetY, false, dt, 0.98);
  gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
}

function pickBestOutletMate(state, passer) {
  const attackDir = passer.team === 0 ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;

  for (const mate of state.players) {
    if (mate.team !== passer.team || mate.id === passer.id || mate.role === 'GK') continue;
    const dist = Math.hypot(mate.x - passer.x, mate.y - passer.y);
    if (dist < 70 || dist > 560) continue;

    let nearestOpp = Infinity;
    for (const opp of state.players) {
      if (opp.team === passer.team) continue;
      const d = Math.hypot(opp.x - mate.x, opp.y - mate.y);
      if (d < nearestOpp) nearestOpp = d;
    }

    const forwardGain = (mate.x - passer.x) * attackDir;
    const score = forwardGain * 0.65 + Math.min(130, nearestOpp) * 1.8 - Math.abs(dist - 240) * 0.28;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

export function stepTeamAI(state, teamIndex, dt, actions, excludePlayerId = null, secondManPressId = null) {
  const ball = state.ball;
  const owner = getPlayerById(state, ball.ownerId);
  const tactic = TACTICS[state.tactics[teamIndex]] ?? TACTICS.balanced;
  const diff = state.difficulty;
  const speedScale = teamIndex === 1 ? diff.aiSpeedScale : 1.0;

  // Assign pressing role to the single closest outfield defender so teammates never clump
  const teamOutfield = state.players.filter((p) => p.team === teamIndex && p.role !== 'GK');
  let primaryPresserId = secondManPressId;
  if (!primaryPresserId) {
    let bestD = Infinity;
    for (const p of teamOutfield) {
      if (p.id === excludePlayerId) continue;
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < bestD) {
        bestD = d;
        primaryPresserId = p.id;
      }
    }
  }

  for (const p of state.players) {
    if (p.team !== teamIndex || p.id === excludePlayerId) continue;
    if (p.tackleTimer > 0 || p.stunTimer > 0 || p.diveTimer > 0) continue;

    if (p.role === 'GK') {
      stepGoalkeeperAI(state, p, dt, actions);
      continue;
    }

    // AI player currently in possession of the ball
    if (ball.ownerId === p.id) {
      stepAICarrier(state, p, dt, actions, speedScale);
      continue;
    }

    const oppHasBall = owner && owner.team !== teamIndex;
    const isBallLoose = owner === null;
    const isPresser = p.id === primaryPresserId;

    if (isBallLoose && isPresser) {
      p.aiRole = 'chase';
      const predX = ball.x + ball.vx * 0.18;
      const predY = ball.y + ball.vy * 0.18;
      steerPlayerToward(p, predX, predY, p.stamina > 24, dt, speedScale);
      continue;
    }

    if (oppHasBall && isPresser) {
      p.aiRole = 'press';
      const dToCarrier = Math.hypot(owner.x - p.x, owner.y - p.y);
      const isHumanCommanded = p.id === secondManPressId;
      const pressRange = isHumanCommanded ? 520 : tactic.pressDist * 1.9;
      if (dToCarrier < pressRange) {
        const interceptX = owner.x + owner.vx * 0.14;
        const interceptY = owner.y + owner.vy * 0.14;
        steerPlayerToward(p, interceptX, interceptY, p.stamina > 20, dt, speedScale);
        if (isHumanCommanded) {
          p.stamina = Math.max(0, p.stamina - PHYSICS.staminaDrainPress * dt);
        }
        if (dToCarrier < 34 && p.tackleCooldown <= 0 && state.rng() < dt * 3.8 * diff.aiReaction) {
          actions.executeTackle(p, false);
        }
        continue;
      }
    }

    // Default: maintain crisp tactical formation shape with active attacking runs
    p.aiRole = owner && owner.team === teamIndex ? 'support' : 'shape';
    const spot = computeFormationSpot(state, p);
    const dist = Math.hypot(spot.x - p.x, spot.y - p.y);
    steerPlayerToward(p, spot.x, spot.y, dist > 145 && p.stamina > 46, dt, speedScale);
  }
}

function stepAICarrier(state, carrier, dt, actions, speedScale) {
  const isHome = carrier.team === 0;
  const targetGoalX = isHome ? WORLD.pitchRight : WORLD.pitchLeft;
  const distToGoal = Math.hypot(targetGoalX - carrier.x, WORLD.centerY - carrier.y);
  const diff = state.difficulty;

  carrier.aiDecisionTimer -= dt;

  // Check immediate opponent pressure
  let nearestOppDist = Infinity;
  let oppAngle = 0;
  for (const opp of state.players) {
    if (opp.team === carrier.team) continue;
    const d = Math.hypot(opp.x - carrier.x, opp.y - carrier.y);
    if (d < nearestOppDist) {
      nearestOppDist = d;
      oppAngle = Math.atan2(opp.y - carrier.y, opp.x - carrier.x);
    }
  }

  // Shoot when in prime striking range with a clean lane
  if (carrier.aiDecisionTimer <= 0 && distToGoal < 330) {
    const goalOffsetY = (state.rng() - 0.5) * (WORLD.goalWidth * 0.72);
    const shotAngle = Math.atan2(WORLD.centerY + goalOffsetY - carrier.y, targetGoalX - carrier.x);
    const power = Math.min(0.92, Math.max(0.45, 0.42 + distToGoal / 560));
    if (distToGoal < 250 || state.rng() < 0.58 * diff.aiShotSkill) {
      actions.executeShot(carrier, shotAngle, power);
      carrier.aiDecisionTimer = 0.5;
      return;
    }
  }

  // Pass when pressured or when a teammate makes a strong forward run
  if (carrier.aiDecisionTimer <= 0) {
    const outlet = pickBestOutletMate(state, carrier);
    const shouldPass = outlet && (nearestOppDist < 72 || state.rng() < 0.48);
    if (shouldPass) {
      const lead = outlet.role === 'ST' && Math.abs(outlet.x - carrier.x) > 110;
      const aimX = lead ? outlet.x + outlet.vx * 0.34 + (isHome ? 28 : -28) : outlet.x + outlet.vx * 0.14;
      const aimY = lead ? outlet.y + outlet.vy * 0.34 : outlet.y + outlet.vy * 0.14;
      const angle = Math.atan2(aimY - carrier.y, aimX - carrier.x);
      const dist = Math.hypot(aimX - carrier.x, aimY - carrier.y);
      actions.executePass(carrier, angle, Math.min(0.92, dist / 460), lead, false);
      carrier.aiDecisionTimer = 0.48 + state.rng() * 0.35;
      return;
    }
    carrier.aiDecisionTimer = 0.32 + state.rng() * 0.32;
  }

  // Dribble into space toward goal while curving slightly away from the nearest defender
  let driveX = targetGoalX + (isHome ? -70 : 70);
  let driveY = WORLD.centerY + (carrier.y - WORLD.centerY) * 0.58;
  if (nearestOppDist < 95) {
    driveX -= Math.cos(oppAngle) * 75;
    driveY -= Math.sin(oppAngle) * 75;
  }
  const clamped = clampToPitch(driveX, driveY, 36);
  steerPlayerToward(carrier, clamped.x, clamped.y, nearestOppDist > 85 && carrier.stamina > 36, dt, speedScale, true);
}

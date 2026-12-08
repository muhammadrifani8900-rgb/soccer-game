// Match rules engine: kickoff, passing, rising shots, tackles, restarts, goals, clock, and full-time.

import { FORMATION_ANCHORS, PHYSICS, TACTICS, WORLD } from './config.js';
import {
  spawnGoalConfetti,
  spawnTurfParticles,
  stepBallPhysics,
  stepParticlesAndNets,
} from './physics.js';
import {
  clampToPitch,
  findBestSwitchTarget,
  findPassTarget,
  stepTeamAI,
} from './tactics.js';
import { getMatchMinute, getPlayerById } from './state.js';

export function arrangeKickoff(state, kickoffTeam) {
  state.kickoffTeam = kickoffTeam;
  state.phase = 'kickoff';
  state.phaseTimer = 0.65;
  state.restartInfo = null;
  state.charge.active = false;
  state.charge.elapsed = 0;
  state.charge.ratio = 0;

  const ball = state.ball;
  ball.x = WORLD.centerX;
  ball.y = WORLD.centerY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.ownerId = null;
  ball.pickupLockId = null;
  ball.pickupLockTimer = 0;
  ball.trail = [];
  ball.kind = 'normal';

  for (const p of state.players) {
    const isHome = p.team === 0;
    const anchor = FORMATION_ANCHORS[p.role];
    let rx = isHome ? anchor.rx * 0.68 : 1 - anchor.rx * 0.68;
    let ry = isHome ? anchor.ry : 1 - anchor.ry;

    if (p.role === 'ST') {
      if (p.team === kickoffTeam) {
        rx = isHome ? 0.484 : 0.516;
        ry = 0.5;
      } else {
        rx = isHome ? 0.36 : 0.64;
        ry = 0.5;
      }
    }

    p.x = WORLD.pitchLeft + rx * WORLD.pitchWidth;
    p.y = WORLD.pitchTop + ry * WORLD.pitchHeight;
    p.vx = 0;
    p.vy = 0;
    p.facing = isHome ? 0 : Math.PI;
    p.tackleTimer = 0;
    p.tackleCooldown = 0;
    p.stunTimer = 0;
    p.diveTimer = 0;
    p.kickAnim = 0;
    p.stamina = Math.min(100, p.stamina + 18);
  }

  const homeStriker = state.players.find((p) => p.team === 0 && p.role === 'ST');
  if (homeStriker) state.controlledId = homeStriker.id;
}

export function createMatchActions(state, sound) {
  function executePass(player, aimAngle, powerRatio, isThrough = false, isLob = false) {
    const ball = state.ball;
    if (ball.ownerId !== player.id) return false;

    const target = findPassTarget(state, player, aimAngle, isThrough);
    let finalAngle = aimAngle;
    let dist = 210 + powerRatio * 240;

    if (target) {
      const attackDir = player.team === 0 ? 1 : -1;
      const leadTime = isThrough ? 0.42 : 0.16;
      const aimX = target.x + target.vx * leadTime + (isThrough ? attackDir * 34 : 0);
      const aimY = target.y + target.vy * leadTime;
      const targetAngle = Math.atan2(aimY - player.y, aimX - player.x);
      const blend = isThrough ? 0.68 : 0.82;
      finalAngle = lerpAngle(aimAngle, targetAngle, blend);
      dist = Math.hypot(aimX - player.x, aimY - player.y);
    }

    const staminaFactor = player.stamina < PHYSICS.lowStaminaThreshold ? 0.88 : 1.0;
    const baseSpeed = isLob
      ? PHYSICS.lobSpeed + powerRatio * 145
      : isThrough
      ? Math.max(PHYSICS.throughBallSpeed * 0.85, Math.min(PHYSICS.passMaxSpeed, dist * 1.9 + powerRatio * 160))
      : Math.max(PHYSICS.passMinSpeed, Math.min(PHYSICS.passMaxSpeed, dist * 1.65 + powerRatio * 180));

    const speed = baseSpeed * (0.94 + player.passSkill * 0.08) * staminaFactor;
    ball.ownerId = null;
    ball.pickupLockId = player.id;
    ball.pickupLockTimer = 0.24;
    ball.vx = Math.cos(finalAngle) * speed;
    ball.vy = Math.sin(finalAngle) * speed;
    ball.vz = isLob ? PHYSICS.lobLiftZ * (0.75 + powerRatio * 0.35) : isThrough ? 44 : 18 + powerRatio * 36;
    ball.spin = (target ? clampSpin((finalAngle - aimAngle) * 1.6) : 0);
    ball.kind = isLob ? 'lob' : isThrough ? 'through' : 'pass';
    ball.shotSpeedKmh = Math.round(speed * 0.14);

    player.facing = finalAngle;
    player.kickAnim = 0.22;
    state.lastTouchTeam = player.team;
    state.lastTouchPlayerId = player.id;
    state.pendingPassFromId = player.id;
    state.pendingPassTeam = player.team;
    state.stats[player.team].passes += 1;

    // Visual traveling pass arc ribbon
    const endX = Math.max(WORLD.pitchLeft, Math.min(WORLD.pitchRight, player.x + Math.cos(finalAngle) * Math.min(dist, 360)));
    const endY = Math.max(WORLD.pitchTop, Math.min(WORLD.pitchBottom, player.y + Math.sin(finalAngle) * Math.min(dist, 360)));
    state.passArcs.push({
      x1: player.x,
      y1: player.y,
      x2: endX,
      y2: endY,
      team: player.team,
      kind: ball.kind,
      life: 0.58,
      maxLife: 0.58,
    });

    // Smoothly auto-switch human control to receiving teammate on home passes
    if (player.team === 0 && !state.demoMode && target && target.role !== 'GK') {
      state.controlledId = target.id;
      state.passTargetId = target.id;
    }

    spawnTurfParticles(state, ball.x, ball.y, 4, '#86c957', 65);
    if (sound) sound.playKick(powerRatio, false);
    return true;
  }

  function executeShot(player, aimAngle, powerRatio) {
    const ball = state.ball;
    if (ball.ownerId !== player.id) return false;

    const clampedPower = Math.max(0.15, Math.min(1.0, powerRatio));
    const fatigueSpread = player.stamina < PHYSICS.lowStaminaThreshold ? 0.12 : 0.025;
    const spread = (state.rng() - 0.5) * fatigueSpread * (0.4 + clampedPower);

    // Subtle aim assist toward open corners when aiming generally at the goal
    const isHome = player.team === 0;
    const goalX = isHome ? WORLD.pitchRight : WORLD.pitchLeft;
    const goalAngle = Math.atan2(WORLD.centerY - player.y, goalX - player.x);
    const angleDiff = normalizeAngle(aimAngle - goalAngle);
    const finalAngle = Math.abs(angleDiff) < 0.62 ? aimAngle - angleDiff * 0.14 + spread : aimAngle + spread;

    const speed = (PHYSICS.shotMinSpeed + (PHYSICS.shotMaxSpeed - PHYSICS.shotMinSpeed) * clampedPower) * (0.94 + player.shootSkill * 0.08);
    // Charged shots rise cleanly into top corners; extreme overcharge risks skimming over the bar
    const lift = PHYSICS.shotMinLiftZ + (PHYSICS.shotMaxLiftZ - PHYSICS.shotMinLiftZ) * Math.pow(clampedPower, 1.12);
    // Subtle finesse curl away from goalkeeper's center toward the targeted corner
    const targetOffsetY = Math.sin(finalAngle);
    const curveSign = targetOffsetY < -0.05 ? (isHome ? -0.45 : 0.45) : targetOffsetY > 0.05 ? (isHome ? 0.45 : -0.45) : 0;

    ball.ownerId = null;
    ball.pickupLockId = player.id;
    ball.pickupLockTimer = 0.28;
    ball.vx = Math.cos(finalAngle) * speed;
    ball.vy = Math.sin(finalAngle) * speed;
    ball.vz = lift;
    ball.spin = curveSign * (0.35 + clampedPower * 0.45);
    ball.kind = 'shot';
    ball.shotSpeedKmh = Math.round(speed * 0.145);

    player.facing = finalAngle;
    player.kickAnim = 0.30;
    state.lastTouchTeam = player.team;
    state.lastTouchPlayerId = player.id;
    state.pendingPassFromId = null;
    state.stats[player.team].shots += 1;

    // Track on-target trajectory estimate
    const tGoal = (goalX - ball.x) / (ball.vx || 1);
    if (tGoal > 0 && tGoal < 2.2) {
      const predY = ball.y + ball.vy * tGoal;
      if (Math.abs(predY - WORLD.centerY) <= WORLD.goalWidth * 0.52) {
        state.stats[player.team].onTarget += 1;
        state.crowdExcitement = Math.min(1.1, state.crowdExcitement + 0.32);
      }
    }

    state.camera.shake = Math.max(state.camera.shake, 2.5 + clampedPower * 3.5);
    spawnTurfParticles(state, ball.x, ball.y, 8, '#a3d977', 110);
    if (sound) sound.playKick(clampedPower, true);
    return true;
  }

  function executeTackle(player, isSlide = false) {
    if (player.tackleCooldown > 0 || player.tackleTimer > 0 || player.stunTimer > 0) return false;
    player.tackleType = isSlide ? 'slide' : 'stand';
    player.tackleTimer = isSlide ? PHYSICS.slideDuration : PHYSICS.tackleDuration;
    player.tackleCooldown = isSlide ? PHYSICS.slideCooldown : PHYSICS.tackleCooldown;
    const boost = isSlide ? PHYSICS.slideSpeedBoost : PHYSICS.tackleSpeedBoost;
    player.vx = Math.cos(player.facing) * (PHYSICS.sprintSpeed * 0.65 + boost);
    player.vy = Math.sin(player.facing) * (PHYSICS.sprintSpeed * 0.65 + boost);
    player.stamina = Math.max(0, player.stamina - (isSlide ? 11 : 6));
    spawnTurfParticles(state, player.x, player.y, isSlide ? 10 : 5, '#68ad3d', isSlide ? 120 : 75);
    if (sound) sound.playTackle();
    return true;
  }

  return { executePass, executeShot, executeTackle };
}

export function triggerGoal(state, scoringTeam, sound) {
  if (state.phase !== 'live') return;
  state.score[scoringTeam] += 1;
  state.phase = 'goal';
  state.phaseTimer = 2.65;
  state.crowdExcitement = 1.4;
  state.crowdWaveTimer = 3.2;
  state.crowdGoalTeam = scoringTeam;
  state.camera.shake = 10;

  let scorer = getPlayerById(state, state.lastTouchPlayerId);
  if (!scorer || scorer.team !== scoringTeam) {
    scorer = state.players.find((p) => p.team === scoringTeam && p.role === 'ST') ?? state.players[0];
  }
  const minute = Math.max(1, getMatchMinute(state));
  const goalEvent = {
    team: scoringTeam,
    clubCode: state.clubs[scoringTeam].code,
    clubName: state.clubs[scoringTeam].name,
    scorerName: scorer.name,
    scorerNum: scorer.num,
    minute,
    speedKmh: Math.max(58, state.ball.shotSpeedKmh || 82),
    isGoldenGoal: state.half === 3,
  };
  state.goalLog.push(goalEvent);
  state.lastGoal = goalEvent;

  spawnGoalConfetti(state, scoringTeam);
  if (sound) sound.playGoalRoar();
}

function triggerRestart(state, kind, x, y, sound) {
  const ball = state.ball;
  let awardTeam = state.lastTouchTeam === 0 ? 1 : 0;
  let restartType = 'throw';
  let rx = Math.max(WORLD.pitchLeft + 18, Math.min(WORLD.pitchRight - 18, x));
  let ry = y < WORLD.centerY ? WORLD.pitchTop + 6 : WORLD.pitchBottom - 6;

  if (kind === 'endlineLeft') {
    if (state.lastTouchTeam === 0) {
      restartType = 'corner';
      awardTeam = 1;
      rx = WORLD.pitchLeft + 10;
      ry = y < WORLD.centerY ? WORLD.pitchTop + 10 : WORLD.pitchBottom - 10;
    } else {
      restartType = 'goalkick';
      awardTeam = 0;
      rx = WORLD.pitchLeft + 52;
      ry = WORLD.centerY;
    }
  } else if (kind === 'endlineRight') {
    if (state.lastTouchTeam === 1) {
      restartType = 'corner';
      awardTeam = 0;
      rx = WORLD.pitchRight - 10;
      ry = y < WORLD.centerY ? WORLD.pitchTop + 10 : WORLD.pitchBottom - 10;
    } else {
      restartType = 'goalkick';
      awardTeam = 1;
      rx = WORLD.pitchRight - 52;
      ry = WORLD.centerY;
    }
  }

  let taker;
  if (restartType === 'goalkick') {
    taker = state.players.find((p) => p.team === awardTeam && p.role === 'GK');
  } else {
    taker = state.players
      .filter((p) => p.team === awardTeam && p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - rx, a.y - ry) - Math.hypot(b.x - rx, b.y - ry))[0];
  }

  state.phase = 'restart';
  state.phaseTimer = 0.55;
  state.restartInfo = { type: restartType, team: awardTeam, x: rx, y: ry, takerId: taker.id };
  state.charge.active = false;
  state.charge.ratio = 0;

  ball.x = rx;
  ball.y = ry;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.ownerId = taker.id;
  ball.trail = [];
  taker.x = rx;
  taker.y = ry;
  taker.vx = 0;
  taker.vy = 0;
  taker.facing = Math.atan2(WORLD.centerY - ry, WORLD.centerX - rx);

  // Give the taker immediate breathing room
  for (const p of state.players) {
    if (p.id === taker.id) continue;
    const d = Math.hypot(p.x - rx, p.y - ry);
    if (d < 78) {
      const ang = Math.atan2(p.y - ry, p.x - rx);
      const pushed = clampToPitch(rx + Math.cos(ang) * 84, ry + Math.sin(ang) * 84, 18);
      p.x = pushed.x;
      p.y = pushed.y;
      p.vx = 0;
      p.vy = 0;
    }
  }

  if (awardTeam === 0 && !state.demoMode && taker.role !== 'GK') {
    state.controlledId = taker.id;
  }
  if (sound) sound.playWhistle('short');
}

export function stepMatch(state, dt, input, sound) {
  state.time += dt;
  state.camera.shake = Math.max(0, state.camera.shake - dt * 24);
  state.crowdExcitement = Math.max(0.24, state.crowdExcitement - dt * 0.22);
  if (state.crowdWaveTimer > 0) state.crowdWaveTimer = Math.max(0, state.crowdWaveTimer - dt);
  if (sound) sound.updateCrowd(state.crowdExcitement);

  const actions = createMatchActions(state, sound);
  const events = input ? input.consumeEvents() : [];

  for (const ev of events) {
    if (ev.type === 'toggleMute') {
      state.audioMuted = !state.audioMuted;
      if (sound) sound.setMuted(state.audioMuted);
    } else if (ev.type === 'togglePause' && state.screen === 'playing') {
      state.paused = !state.paused;
    } else if (ev.type === 'setTactic') {
      state.tactics[0] = ev.tactic;
    } else if (ev.type === 'switchPlayer' && state.screen === 'playing' && !state.demoMode) {
      const next = findBestSwitchTarget(state, 0, state.controlledId);
      if (next) state.controlledId = next.id;
    }
  }

  if (state.paused) return;

  stepParticlesAndNets(state, dt);

  if (state.screen === 'halftime' || state.screen === 'fulltime') {
    return;
  }

  // Handle brief kickoff / restart countdowns
  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'live';
      const kicker = state.players.find((p) => p.team === state.kickoffTeam && p.role === 'ST');
      if (kicker) {
        state.ball.ownerId = kicker.id;
        state.lastTouchTeam = kicker.team;
        state.lastTouchPlayerId = kicker.id;
        if (kicker.team === 0 && !state.demoMode) state.controlledId = kicker.id;
      }
      if (sound) sound.playWhistle('short');
    }
    return;
  }

  if (state.phase === 'restart') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'live';
      state.restartInfo = null;
    }
    return;
  }

  if (state.phase === 'goal') {
    stepBallPhysics(state, dt, sound, {});
    // Celebrating teammates jog toward the corner while conceding players reset
    for (const p of state.players) {
      if (p.team === state.crowdGoalTeam && p.role !== 'GK') {
        const cheerX = p.team === 0 ? WORLD.pitchRight - 140 : WORLD.pitchLeft + 140;
        const cheerY = WORLD.pitchTop + 95 + p.slot * 26;
        const dx = cheerX - p.x;
        const dy = cheerY - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 24) {
          p.vx = (dx / d) * 140;
          p.vy = (dy / d) * 140;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.facing = Math.atan2(dy, dx);
          p.stridePhase += dt * 11;
        }
      } else {
        p.vx *= 0.88;
        p.vy *= 0.88;
      }
    }
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      if (state.half === 3) {
        finishMatch(state, sound);
      } else {
        const concedeTeam = state.crowdGoalTeam === 0 ? 1 : 0;
        arrangeKickoff(state, concedeTeam);
      }
    }
    return;
  }

  // Advance live match clock
  if (state.screen === 'playing') {
    state.clockSec += dt;
    const owner = getPlayerById(state, state.ball.ownerId);
    if (owner) {
      state.stats[owner.team].possessionSec += dt;
    }
    if (state.clockSec >= state.halfDurationSec) {
      if (state.half === 1) {
        state.half = 2;
        state.clockSec = 0;
        state.screen = 'halftime';
        state.phase = 'halftime';
        if (sound) sound.playWhistle('short');
        return;
      }
      if (state.half === 2 && state.score[0] === state.score[1]) {
        state.half = 3;
        state.clockSec = 0;
        state.halfDurationSec = 45;
        arrangeKickoff(state, 0);
        if (sound) sound.playWhistle('short');
        return;
      }
      finishMatch(state, sound);
      return;
    }
  }

  // Human control for home team (unless title background demo mode)
  let humanId = null;
  let secondManPressId = null;
  if (!state.demoMode && input) {
    const controlled = getPlayerById(state, state.controlledId) ?? state.players[5];
    humanId = controlled.id;
    stepHumanPlayer(state, controlled, dt, input, events, actions);

    // Update pass target indicator whenever home team has the ball or a pass is in flight
    if (state.ball.ownerId === controlled.id) {
      const aimAngle = input.getAimAngle(controlled);
      const mate = findPassTarget(state, controlled, aimAngle, state.charge.action === 'through');
      state.passTargetId = mate ? mate.id : null;
      state.pressingTeammateId = null;
    } else {
      const passFlying = state.ball.ownerId === null && state.lastTouchTeam === 0 && (state.ball.kind === 'pass' || state.ball.kind === 'through' || state.ball.kind === 'lob');
      if (!passFlying) state.passTargetId = null;
      if (input.isPressingTeammate()) {
        const presser = findBestSwitchTarget(state, 0, controlled.id);
        secondManPressId = presser ? presser.id : null;
      }
      state.pressingTeammateId = secondManPressId;
    }
  } else {
    state.passTargetId = null;
    state.pressingTeammateId = null;
  }

  // Step AI for teammates & opponent
  stepTeamAI(state, 0, dt, actions, humanId, secondManPressId);
  stepTeamAI(state, 1, dt, actions, null, null);

  // Integrate player motion, timers, collisions, and ball contests
  stepPlayersAndContests(state, dt, sound);

  // Step 3D ball physics & goal / out-of-bounds triggers
  stepBallPhysics(state, dt, sound, {
    onGoal: (team) => triggerGoal(state, team, sound),
    onOutOfBounds: (kind, x, y) => triggerRestart(state, kind, x, y, sound),
  });

  // Auto-switch human player to ball carrier if a home AI teammate intercepts
  if (!state.demoMode) {
    const ballOwner = getPlayerById(state, state.ball.ownerId);
    if (ballOwner && ballOwner.team === 0 && ballOwner.role !== 'GK') {
      state.controlledId = ballOwner.id;
    }
  }

  // Subtle broadcast camera focus drift
  const focusX = WORLD.centerX + (state.ball.x - WORLD.centerX) * 0.08;
  const focusY = WORLD.centerY + (state.ball.y - WORLD.centerY) * 0.06;
  state.camera.x += (focusX - state.camera.x) * Math.min(1, dt * 5);
  state.camera.y += (focusY - state.camera.y) * Math.min(1, dt * 5);
}

function stepHumanPlayer(state, player, dt, input, events, actions) {
  const hasBall = state.ball.ownerId === player.id;
  const aimAngle = input.getAimAngle(player);

  for (const ev of events) {
    if (ev.type === 'chargeStart') {
      if (hasBall) {
        state.charge.active = true;
        state.charge.action = ev.action;
        state.charge.elapsed = 0;
        state.charge.ratio = 0.05;
      } else {
        if (ev.action === 'shoot') {
          player.facing = aimAngle;
          actions.executeTackle(player, false);
        } else if (ev.action === 'pass') {
          player.facing = aimAngle;
          actions.executeTackle(player, true);
        }
      }
    } else if (ev.type === 'chargeRelease' && state.charge.active && state.charge.action === ev.action) {
      const power = Math.max(0.18, state.charge.ratio);
      state.charge.active = false;
      state.charge.ratio = 0;
      if (state.ball.ownerId === player.id) {
        if (ev.action === 'shoot') actions.executeShot(player, aimAngle, power);
        else if (ev.action === 'pass') actions.executePass(player, aimAngle, power, false, false);
        else if (ev.action === 'through') actions.executePass(player, aimAngle, power, true, false);
        else if (ev.action === 'lob') actions.executePass(player, aimAngle, power, false, true);
      }
    }
  }

  if (state.charge.active) {
    if (!hasBall) {
      state.charge.active = false;
      state.charge.ratio = 0;
    } else {
      state.charge.elapsed = Math.min(PHYSICS.maxChargeSec, state.charge.elapsed + dt);
      state.charge.ratio = state.charge.elapsed / PHYSICS.maxChargeSec;
    }
  }

  if (player.tackleTimer > 0 || player.stunTimer > 0) return;

  const move = input.getMoveVector();
  const sprinting = input.isSprinting() && player.stamina > 3 && move.mag > 0.1;
  const tired = player.stamina < PHYSICS.lowStaminaThreshold;
  const staminaFactor = tired ? 0.78 + (player.stamina / PHYSICS.lowStaminaThreshold) * 0.22 : 1.0;
  const baseMax = sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed;
  const maxSpeed = baseMax * player.pace * staminaFactor * (hasBall ? PHYSICS.dribblePenalty : 1.0);

  if (move.mag > 0.05) {
    const accel = Math.min(1, dt * 12.5);
    player.vx += (move.x * maxSpeed - player.vx) * accel;
    player.vy += (move.y * maxSpeed - player.vy) * accel;
    player.facing = Math.atan2(move.y, move.x);
    if (sprinting && Math.hypot(player.vx, player.vy) > 195 && state.rng() < dt * 16) {
      spawnTurfParticles(state, player.x, player.y, 1, '#78be48', 48);
    }
  } else {
    player.vx *= Math.max(0, 1 - 11 * dt);
    player.vy *= Math.max(0, 1 - 11 * dt);
  }

  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrainSprint * dt);
  } else if (move.mag > 0.1) {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRegenJog * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRegenIdle * dt);
  }
}

function stepPlayersAndContests(state, dt, sound) {
  const ball = state.ball;

  for (const p of state.players) {
    if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.diveTimer > 0) {
      p.diveTimer = Math.max(0, p.diveTimer - dt);
      p.vx *= Math.max(0, 1 - 3.6 * dt);
      p.vy *= Math.max(0, 1 - 2.6 * dt);
    }
    if (p.tackleTimer > 0) {
      p.tackleTimer = Math.max(0, p.tackleTimer - dt);
      p.vx *= Math.max(0, 1 - 4.4 * dt);
      p.vy *= Math.max(0, 1 - 4.4 * dt);
      if (p.tackleType === 'slide' && state.rng() < dt * 26) {
        spawnTurfParticles(state, p.x, p.y, 1, '#588c32', 55);
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const clamped = clampToPitch(p.x, p.y, p.role === 'GK' ? 14 : 10);
    p.x = clamped.x;
    p.y = clamped.y;

    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 18 && p.tackleTimer <= 0 && p.diveTimer <= 0) {
      p.stridePhase += (speed / 22) * dt;
    }
  }

  // Soft body separation so players never stack on top of each other
  const minSep = PHYSICS.playerRadius * 2.02;
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const b = state.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001 && dist < minSep) {
        const push = (minSep - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Ball pickup, goalkeeper saves, and tackles
  const owner = getPlayerById(state, ball.ownerId);

  for (const p of state.players) {
    if (p.stunTimer > 0) continue;
    const distBall = Math.hypot(ball.x - p.x, ball.y - p.y);
    const isGk = p.role === 'GK';
    const catchHeight = isGk ? (p.diveTimer > 0 ? 34 : 28) : 22;
    const reach = isGk
      ? (p.diveTimer > 0 ? PHYSICS.playerRadius + 15 : PHYSICS.playerRadius + 11)
      : p.tackleTimer > 0
      ? PHYSICS.playerRadius + (p.tackleType === 'slide' ? 18 : 13)
      : PHYSICS.playerRadius + PHYSICS.ballRadius + 3;

    if (ball.ownerId === null) {
      if (ball.pickupLockId === p.id && ball.pickupLockTimer > 0) continue;
      if (distBall <= reach && ball.z <= catchHeight) {
        const ballSpeed = Math.hypot(ball.vx, ball.vy);
        // Goalkeeper parries blistering rising shots into play
        if (isGk && ballSpeed > 520 && ball.z > 12) {
          const deflectDir = p.team === 0 ? 1 : -1;
          ball.vx = deflectDir * (220 + state.rng() * 140);
          ball.vy = (p.y < WORLD.centerY ? -1 : 1) * (150 + state.rng() * 120);
          ball.vz = 120;
          ball.pickupLockId = p.id;
          ball.pickupLockTimer = 0.25;
          state.lastTouchTeam = p.team;
          state.lastTouchPlayerId = p.id;
          state.crowdExcitement = Math.min(1.25, state.crowdExcitement + 0.42);
          spawnTurfParticles(state, ball.x, ball.y, 7, '#f8fafc', 120);
          if (sound) sound.playKick(0.7, true);
          return;
        }

        // Complete pending pass stat if teammate received cleanly
        if (state.pendingPassFromId && state.pendingPassFromId !== p.id && state.pendingPassTeam === p.team) {
          state.stats[p.team].passesCompleted += 1;
          state.pendingPassFromId = null;
        } else if (state.pendingPassFromId && state.pendingPassTeam !== p.team) {
          state.pendingPassFromId = null;
        }

        ball.ownerId = p.id;
        ball.z = 0;
        ball.vz = 0;
        ball.kind = 'normal';
        state.lastTouchTeam = p.team;
        state.lastTouchPlayerId = p.id;
        p.aiDecisionTimer = isGk ? 0.42 : 0.24;
        return;
      }
    } else if (owner && owner.team !== p.team && p.tackleTimer > 0) {
      if (distBall <= reach + 4 && ball.z <= 22) {
        owner.stunTimer = 0.55;
        ball.ownerId = p.id;
        ball.pickupLockId = owner.id;
        ball.pickupLockTimer = 0.45;
        state.lastTouchTeam = p.team;
        state.lastTouchPlayerId = p.id;
        state.stats[p.team].tackles += 1;
        state.camera.shake = Math.max(state.camera.shake, 3.2);
        spawnTurfParticles(state, ball.x, ball.y, 7, '#8ad158', 95);
        if (sound) sound.playKick(0.45, false);
        return;
      }
    }
  }
}

export function finishMatch(state, sound) {
  state.screen = 'fulltime';
  state.phase = 'fulltime';
  state.crowdExcitement = 1.1;
  state.crowdWaveTimer = 2.6;
  if (sound) sound.playWhistle('fulltime');
}

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function lerpAngle(a, b, t) {
  return a + normalizeAngle(b - a) * t;
}

function clampSpin(v) {
  return Math.max(-1.2, Math.min(1.2, v));
}

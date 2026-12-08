// 3D ball kinematics (gravity, lift, Magnus curve, bounce), goalpost collisions, and spring net physics.

import { PHYSICS, WORLD } from './config.js';
import { getPlayerById } from './state.js';

export function spawnTurfParticles(state, x, y, count = 6, color = '#76b947', speed = 90) {
  for (let i = 0; i < count; i++) {
    const angle = state.rng() * Math.PI * 2;
    const vel = speed * (0.35 + state.rng() * 0.85);
    state.particles.push({
      x,
      y,
      z: 2 + state.rng() * 6,
      vx: Math.cos(angle) * vel,
      vy: Math.sin(angle) * vel,
      vz: 45 + state.rng() * 90,
      life: 0.35 + state.rng() * 0.3,
      maxLife: 0.65,
      size: 2.2 + state.rng() * 2.5,
      color,
      kind: 'turf',
    });
  }
}

export function spawnPostSparks(state, x, y, z) {
  for (let i = 0; i < 14; i++) {
    const angle = state.rng() * Math.PI * 2;
    const spd = 80 + state.rng() * 160;
    state.particles.push({
      x,
      y,
      z,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      vz: 60 + state.rng() * 140,
      life: 0.28 + state.rng() * 0.24,
      maxLife: 0.52,
      size: 2.5 + state.rng() * 2,
      color: i % 2 === 0 ? '#fef08a' : '#ffffff',
      kind: 'spark',
    });
  }
}

export function spawnGoalConfetti(state, scoringTeam) {
  const club = state.clubs[scoringTeam];
  const palette = [club.primary, club.secondary, '#ffffff', '#fde047'];
  const goalX = scoringTeam === 0 ? WORLD.pitchRight : WORLD.pitchLeft;

  for (let i = 0; i < 92; i++) {
    const fromStand = i < 64;
    const x = fromStand
      ? WORLD.pitchLeft + state.rng() * WORLD.pitchWidth
      : goalX + (scoringTeam === 0 ? 14 : -14) + (state.rng() - 0.5) * 30;
    const y = fromStand
      ? (i % 2 === 0 ? WORLD.pitchTop - 22 - state.rng() * 44 : WORLD.pitchBottom + 18 + state.rng() * 44)
      : WORLD.centerY + (state.rng() - 0.5) * 190;
    const vx = (state.rng() - 0.5) * 120 + (fromStand ? 0 : scoringTeam === 0 ? -90 : 90);
    const vy = fromStand ? (y < WORLD.centerY ? 45 + state.rng() * 85 : -(45 + state.rng() * 85)) : (state.rng() - 0.5) * 110;
    state.particles.push({
      x,
      y,
      z: 18 + state.rng() * 48,
      vx,
      vy,
      vz: 75 + state.rng() * 145,
      life: 1.8 + state.rng() * 1.4,
      maxLife: 3.2,
      size: 4 + state.rng() * 3.5,
      angle: state.rng() * Math.PI * 2,
      spin: (state.rng() - 0.5) * 11,
      color: palette[Math.floor(state.rng() * palette.length)],
      kind: 'confetti',
    });
  }
}

export function stepParticlesAndNets(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    const grav = p.kind === 'confetti' ? 110 : 480;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = Math.max(0, p.z + p.vz * dt);
    p.vz -= grav * dt;
    if (p.kind === 'confetti') {
      p.vx *= Math.max(0, 1 - 1.1 * dt);
      p.vy *= Math.max(0, 1 - 1.1 * dt);
      p.angle += p.spin * dt;
      if (p.z <= 0) {
        p.vz = 0;
        p.vx *= 0.7;
        p.vy *= 0.7;
      }
    } else if (p.z <= 0 && p.vz < 0) {
      p.vz = -p.vz * 0.35;
      p.vx *= 0.72;
      p.vy *= 0.72;
    }
  }

  for (let i = state.passArcs.length - 1; i >= 0; i--) {
    state.passArcs[i].life -= dt;
    if (state.passArcs[i].life <= 0) state.passArcs.splice(i, 1);
  }

  // Spring-damped goal net vibration
  for (const net of state.nets) {
    const springK = 54;
    const damping = 5.4;
    const accel = -springK * net.bulge - damping * net.bulgeVel;
    net.bulgeVel += accel * dt;
    net.bulge += net.bulgeVel * dt;
    if (Math.abs(net.bulge) < 0.002 && Math.abs(net.bulgeVel) < 0.01) {
      net.bulge = 0;
      net.bulgeVel = 0;
    }
    net.ripplePhase += dt * 15;
  }
}

function resolvePostCollision(state, ball, postX, postY, sound) {
  const dx = ball.x - postX;
  const dy = ball.y - postY;
  const dist = Math.hypot(dx, dy);
  const minDist = PHYSICS.ballRadius + 5.5;
  if (dist < minDist && ball.z <= WORLD.crossbarZ + 6) {
    const nx = dist > 0.001 ? dx / dist : (postX < WORLD.centerX ? 1 : -1);
    const ny = dist > 0.001 ? dy / dist : 0;
    ball.x = postX + nx * minDist;
    ball.y = postY + ny * minDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx = (ball.vx - 1.82 * vn * nx) * 0.84;
      ball.vy = (ball.vy - 1.82 * vn * ny) * 0.84;
      ball.vz += 40;
      state.camera.shake = Math.max(state.camera.shake, 7);
      state.crowdExcitement = Math.min(1.25, state.crowdExcitement + 0.45);
      spawnPostSparks(state, postX, postY, ball.z);
      if (sound) sound.playPostClang();
    }
  }
}

export function stepBallPhysics(state, dt, sound, hooks = {}) {
  const ball = state.ball;
  if (ball.pickupLockTimer > 0) {
    ball.pickupLockTimer = Math.max(0, ball.pickupLockTimer - dt);
    if (ball.pickupLockTimer === 0) ball.pickupLockId = null;
  }

  const owner = getPlayerById(state, ball.ownerId);
  if (owner) {
    const leadDist = PHYSICS.playerRadius + PHYSICS.ballRadius + 2.5;
    const targetX = owner.x + Math.cos(owner.facing) * leadDist;
    const targetY = owner.y + Math.sin(owner.facing) * leadDist;
    const follow = Math.min(1, dt * 24);
    ball.x += (targetX - ball.x) * follow;
    ball.y += (targetY - ball.y) * follow;
    ball.z = Math.max(0, ball.z - dt * 160);
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.vz = 0;
    ball.spin *= 0.85;
    ball.rollAngle += Math.hypot(owner.vx, owner.vy) * dt * 0.14;
    ball.kind = 'normal';
    if (ball.trail.length > 0) ball.trail.shift();
    return;
  }

  const prevX = ball.x;
  const speedXY = Math.hypot(ball.vx, ball.vy);

  // Magnus lateral curve for spinning shots & curled passes
  if (Math.abs(ball.spin) > 0.02 && speedXY > 60) {
    const nx = -ball.vy / speedXY;
    const ny = ball.vx / speedXY;
    const curveAccel = ball.spin * speedXY * PHYSICS.magnusFactor;
    ball.vx += nx * curveAccel * dt;
    ball.vy += ny * curveAccel * dt;
    ball.spin *= Math.max(0, 1 - 0.55 * dt);
  }

  // Aerodynamic drag & turf rolling resistance
  const isAirborne = ball.z > 0.8 || ball.vz > 5;
  const drag = isAirborne ? PHYSICS.airDrag : PHYSICS.groundFriction;
  const damp = Math.exp(-drag * dt);
  ball.vx *= damp;
  ball.vy *= damp;

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= PHYSICS.gravity * dt;

  // Ground bounce
  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -52) {
      ball.vz = -ball.vz * PHYSICS.bounceRestitution;
      ball.vx *= PHYSICS.bounceTangentDamp;
      ball.vy *= PHYSICS.bounceTangentDamp;
      spawnTurfParticles(state, ball.x, ball.y, 4, '#5fa83a', 60);
    } else {
      ball.vz = 0;
    }
  }

  ball.rollAngle += Math.hypot(ball.vx, ball.vy) * dt * 0.14;

  // Record crisp ribbon trail when moving fast or lofted
  if (speedXY > 195 || ball.z > 6) {
    ball.trail.push({
      x: ball.x,
      y: ball.y,
      z: ball.z,
      kind: ball.kind,
      alpha: 1,
    });
    if (ball.trail.length > 22) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
  for (const pt of ball.trail) {
    pt.alpha = Math.max(0, pt.alpha - dt * 2.4);
  }

  const goalTop = WORLD.centerY - WORLD.goalWidth * 0.5;
  const goalBottom = WORLD.centerY + WORLD.goalWidth * 0.5;
  const inGoalMouthY = ball.y > goalTop + 5 && ball.y < goalBottom - 5;

  // Solid 3D posts on both goals
  resolvePostCollision(state, ball, WORLD.pitchLeft, goalTop, sound);
  resolvePostCollision(state, ball, WORLD.pitchLeft, goalBottom, sound);
  resolvePostCollision(state, ball, WORLD.pitchRight, goalTop, sound);
  resolvePostCollision(state, ball, WORLD.pitchRight, goalBottom, sound);

  // Crossbar hit detection
  const nearLeftLine = Math.abs(ball.x - WORLD.pitchLeft) < PHYSICS.ballRadius + 5;
  const nearRightLine = Math.abs(ball.x - WORLD.pitchRight) < PHYSICS.ballRadius + 5;
  if (inGoalMouthY && (nearLeftLine || nearRightLine) && Math.abs(ball.z - WORLD.crossbarZ) < 7.5) {
    ball.vx = -ball.vx * 0.72;
    ball.vz = Math.abs(ball.vz) * 0.55 + 65;
    state.camera.shake = Math.max(state.camera.shake, 7);
    state.crowdExcitement = Math.min(1.25, state.crowdExcitement + 0.5);
    spawnPostSparks(state, nearLeftLine ? WORLD.pitchLeft : WORLD.pitchRight, ball.y, WORLD.crossbarZ);
    if (sound) sound.playPostClang();
  }

  // Goal-line crossing during live play
  if (state.phase === 'live') {
    if (prevX <= WORLD.pitchRight && ball.x > WORLD.pitchRight + PHYSICS.ballRadius * 0.35 && inGoalMouthY && ball.z < WORLD.crossbarZ) {
      triggerNetImpact(state.nets[1], ball);
      if (hooks.onGoal) hooks.onGoal(0);
      return;
    }
    if (prevX >= WORLD.pitchLeft && ball.x < WORLD.pitchLeft - PHYSICS.ballRadius * 0.35 && inGoalMouthY && ball.z < WORLD.crossbarZ) {
      triggerNetImpact(state.nets[0], ball);
      if (hooks.onGoal) hooks.onGoal(1);
      return;
    }
  }

  // Keep ball caught inside the goal net after scoring
  if (state.phase === 'goal') {
    if (ball.x > WORLD.pitchRight) {
      const backX = WORLD.pitchRight + WORLD.goalDepth - 8;
      if (ball.x > backX) {
        ball.x = backX;
        ball.vx = -Math.abs(ball.vx) * 0.22;
        state.nets[1].bulge = Math.min(1.35, state.nets[1].bulge + 0.35);
      }
      ball.y = Math.max(goalTop + 8, Math.min(goalBottom - 8, ball.y));
      ball.vx *= 0.92;
      ball.vy *= 0.9;
    } else if (ball.x < WORLD.pitchLeft) {
      const backX = WORLD.pitchLeft - WORLD.goalDepth + 8;
      if (ball.x < backX) {
        ball.x = backX;
        ball.vx = Math.abs(ball.vx) * 0.22;
        state.nets[0].bulge = Math.min(1.35, state.nets[0].bulge + 0.35);
      }
      ball.y = Math.max(goalTop + 8, Math.min(goalBottom - 8, ball.y));
      ball.vx *= 0.92;
      ball.vy *= 0.9;
    }
    return;
  }

  // Sideline and endline out-of-bounds triggers
  if (state.phase === 'live') {
    if (ball.y < WORLD.pitchTop - 4 || ball.y > WORLD.pitchBottom + 4) {
      if (hooks.onOutOfBounds) {
        hooks.onOutOfBounds('throw', ball.x, ball.y < WORLD.centerY ? WORLD.pitchTop : WORLD.pitchBottom);
      }
      return;
    }
    if (!inGoalMouthY || ball.z >= WORLD.crossbarZ) {
      if (ball.x < WORLD.pitchLeft - 6) {
        if (hooks.onOutOfBounds) hooks.onOutOfBounds('endlineLeft', WORLD.pitchLeft, ball.y);
        return;
      }
      if (ball.x > WORLD.pitchRight + 6) {
        if (hooks.onOutOfBounds) hooks.onOutOfBounds('endlineRight', WORLD.pitchRight, ball.y);
        return;
      }
    }
  }
}

export function triggerNetImpact(net, ball) {
  const impactSpeed = Math.hypot(ball.vx, ball.vy);
  net.bulge = Math.min(1.35, 0.45 + impactSpeed / 720);
  net.bulgeVel = 2.6 + impactSpeed / 320;
  net.impactY = ball.y;
  net.impactZ = Math.max(8, Math.min(WORLD.crossbarZ - 4, ball.z));
}

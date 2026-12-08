// Verdant XI entrypoint: fixed-timestep game loop, canvas rendering, and deterministic shot scenarios.

import { TACTIC_ORDER, WORLD } from './config.js';
import { SoundEngine } from './audio.js';
import { renderEntitiesAndEffects } from './entities.js';
import { MatchHud } from './hud.js';
import { InputController } from './input.js';
import { arrangeKickoff, createMatchActions, finishMatch, stepMatch } from './match.js';
import { renderGoalForeground, renderStadiumAndPitch } from './pitch.js';
import { createMatchState, getPlayerById } from './state.js';

const FIXED_DT = 1 / 60;

export function bootGame() {
  const canvas = document.getElementById('pitch-canvas');
  const ctx = canvas.getContext('2d');
  const sound = new SoundEngine();

  const params = new URLSearchParams(window.location.search);
  const shotMode = params.get('shot');
  const seed = Number(params.get('seed')) || 7;

  let state = createMatchState({
    homeClubId: 'solaris',
    awayClubId: 'vale',
    difficultyId: 'pro',
    lengthId: 'standard',
    seed,
    screen: 'title',
    demoMode: true,
  });
  arrangeKickoff(state, 0);

  const input = new InputController(canvas, {
    onUserInteract: () => sound.unlock(),
  });

  let lastConfig = {
    homeClubId: 'solaris',
    awayClubId: 'vale',
    difficultyId: 'pro',
    lengthId: 'standard',
  };

  const hud = new MatchHud({
    onPreviewClubs: (homeClubId, awayClubId) => {
      lastConfig = { ...lastConfig, homeClubId, awayClubId };
      state = createMatchState({ ...lastConfig, seed: Date.now() & 0xffff, screen: 'title', demoMode: true });
      arrangeKickoff(state, 0);
    },
    onStartMatch: (cfg) => {
      sound.unlock();
      lastConfig = { ...cfg };
      state = createMatchState({ ...cfg, seed: Date.now() & 0xffff, screen: 'playing', demoMode: false });
      arrangeKickoff(state, 0);
      sound.playWhistle('short');
    },
    onStartSecondHalf: () => {
      sound.unlock();
      state.screen = 'playing';
      arrangeKickoff(state, 1);
      sound.playWhistle('short');
    },
    onRematch: () => {
      sound.unlock();
      state = createMatchState({ ...lastConfig, seed: Date.now() & 0xffff, screen: 'playing', demoMode: false });
      arrangeKickoff(state, 0);
      sound.playWhistle('short');
    },
    onReturnTitle: () => {
      state = createMatchState({ ...lastConfig, seed: Date.now() & 0xffff, screen: 'title', demoMode: true });
      arrangeKickoff(state, 0);
    },
    onResume: () => {
      state.paused = false;
    },
    onCycleTactic: () => {
      const idx = TACTIC_ORDER.indexOf(state.tactics[0]);
      state.tactics[0] = TACTIC_ORDER[(idx + 1) % TACTIC_ORDER.length];
    },
    onToggleMute: () => {
      state.audioMuted = !state.audioMuted;
      sound.setMuted(state.audioMuted);
    },
  });

  // Expose live game hook for automated testing & inspection
  window.__VERDANT_GAME__ = {
    getState: () => state,
    startMatch: (cfg = lastConfig) => {
      lastConfig = { ...lastConfig, ...cfg };
      state = createMatchState({ ...lastConfig, seed, screen: 'playing', demoMode: false });
      arrangeKickoff(state, 0);
    },
  };

  resizeCanvas(canvas, ctx);
  window.addEventListener('resize', () => resizeCanvas(canvas, ctx));

  if (shotMode) {
    state = runDeterministicShotScenario(shotMode, seed, input);
    renderFrame(ctx, state, input);
    hud.sync(state);
    return;
  }

  let lastTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const rawDt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
    accumulator += rawDt;

    // Allow Enter key to advance title / halftime / fulltime cleanly
    while (accumulator >= FIXED_DT) {
      if (state.screen === 'halftime' && input.keys.has('Enter')) {
        state.screen = 'playing';
        arrangeKickoff(state, 1);
      } else if (state.screen === 'title' && input.keys.has('Enter')) {
        sound.unlock();
        state = createMatchState({ ...lastConfig, seed: Date.now() & 0xffff, screen: 'playing', demoMode: false });
        arrangeKickoff(state, 0);
      }
      stepMatch(state, FIXED_DT, input, sound);
      accumulator -= FIXED_DT;
    }

    renderFrame(ctx, state, input);
    hud.sync(state);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

function resizeCanvas(canvas, ctx) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = WORLD.width * dpr;
  canvas.height = WORLD.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function renderFrame(ctx, state, input) {
  ctx.save();
  if (state.camera.shake > 0.1) {
    const sx = (state.rng() - 0.5) * state.camera.shake;
    const sy = (state.rng() - 0.5) * state.camera.shake;
    ctx.translate(sx, sy);
  }
  renderStadiumAndPitch(ctx, state);
  renderEntitiesAndEffects(ctx, state, input);
  renderGoalForeground(ctx, state);
  ctx.restore();
}

// Runs authentic physics & match simulation steps to stage crisp, reproducible showcase moments.
function runDeterministicShotScenario(shotMode, seed, input) {
  const state = createMatchState({
    homeClubId: 'solaris',
    awayClubId: 'vale',
    difficultyId: 'pro',
    lengthId: 'standard',
    seed,
    screen: 'playing',
    demoMode: false,
  });
  arrangeKickoff(state, 0);
  state.phase = 'live';
  state.phaseTimer = 0;

  const actions = createMatchActions(state, null);

  if (shotMode === 'cover' || shotMode === 'goal') {
    state.half = 2;
    state.clockSec = 38.4; // 64:12 in 2nd half
    state.score = [1, 1];
    state.tactics = ['highPress', 'balanced'];
    state.stats[0] = { shots: 7, onTarget: 4, passes: 34, passesCompleted: 29, tackles: 6, possessionSec: 74 };
    state.stats[1] = { shots: 5, onTarget: 3, passes: 28, passesCompleted: 22, tackles: 5, possessionSec: 54 };
    state.goalLog.push(
      { team: 0, clubCode: 'SOL', clubName: 'SOLARIS FC', scorerName: 'R. Silva', scorerNum: 10, minute: 23, speedKmh: 88, isGoldenGoal: false },
      { team: 1, clubCode: 'VAL', clubName: 'VALE UNITED', scorerName: 'J. Vance', scorerNum: 14, minute: 51, speedKmh: 91, isGoldenGoal: false }
    );

    // Position teams in a realistic attacking shape for a curling rising top-corner strike
    const layout = [
      // Solaris FC (Home, attacking right)
      [168, 408, 0, 92],
      [415, 290, 0.1, 86],
      [430, 540, -0.1, 88],
      [736, 224, 0.25, 72],
      [785, 575, -0.35, 79],
      [912, 378, -0.08, 64], // #9 E. Vera striking from edge of box
      // Vale United (Away, defending right goal)
      [1128, 456, Math.PI, 95], // #1 H. Becker GK guarding near post before diving across
      [982, 304, Math.PI + 0.35, 76],
      [964, 502, Math.PI - 0.3, 78],
      [818, 404, Math.PI + 0.1, 68],
      [705, 515, Math.PI - 0.2, 82],
      [548, 385, 0.1, 90],
    ];
    layout.forEach(([x, y, f, stam], i) => {
      const p = state.players[i];
      p.x = x;
      p.y = y;
      p.facing = f;
      p.stamina = stam;
      p.vx = Math.cos(f) * 85;
      p.vy = Math.sin(f) * 85;
      p.stridePhase = i * 0.9;
    });

    const striker = state.players[5];
    const midfielder = state.players[3];
    state.controlledId = striker.id;
    state.ball.ownerId = striker.id;
    state.ball.x = striker.x + 18;
    state.ball.y = striker.y - 2;
    state.passArcs.push({
      x1: midfielder.x,
      y1: midfielder.y,
      x2: striker.x,
      y2: striker.y,
      team: 0,
      kind: 'through',
      life: 0.45,
      maxLife: 0.58,
    });

    // Fire a genuine rising curler into the top-right corner!
    const aimAngle = Math.atan2((WORLD.centerY - 56) - striker.y, WORLD.pitchRight - striker.x);
    actions.executeShot(striker, aimAngle, 0.84);
    state.crowdExcitement = 0.95;

    if (shotMode === 'cover') {
      // Advance 11 frames (~0.18s) so the rising shot soars high with shadow offset & golden comet trail
      for (let f = 0; f < 11; f++) {
        stepMatch(state, FIXED_DT, null, null);
      }
      input.mouseX = WORLD.pitchRight;
      input.mouseY = WORLD.centerY - 54;
      input.mouseActive = true;
      return state;
    }

    // For 'goal' shot: simulate until the ball crosses the line, slams & bulges the net, and confetti erupts!
    for (let f = 0; f < 55; f++) {
      stepMatch(state, FIXED_DT, null, null);
      if (state.phase === 'goal' && state.phaseTimer < 2.42) break;
    }
    return state;
  }

  if (shotMode === 'buildup') {
    state.half = 1;
    state.clockSec = 77.2; // 38:36 in 1st half
    state.score = [1, 1];
    state.tactics = ['highPress', 'balanced'];
    state.stats[0] = { shots: 4, onTarget: 2, passes: 21, passesCompleted: 18, tackles: 4, possessionSec: 46 };
    state.stats[1] = { shots: 3, onTarget: 2, passes: 18, passesCompleted: 14, tackles: 3, possessionSec: 31 };

    const layout = [
      [162, 408, 0, 98],
      [352, 295, 0.05, 86],
      [372, 525, -0.08, 84],
      [548, 336, 0.48, 68], // #8 T. Takahashi threading a lead through-ball
      [810, 540, -0.05, 76], // #10 R. Silva sprinting into space on the wing
      [860, 296, 0.05, 58], // #9 E. Vera stretching the backline
      [1124, 408, Math.PI, 96],
      [902, 326, Math.PI, 78],
      [882, 514, Math.PI - 0.15, 74],
      [626, 310, Math.PI - 0.25, 54], // Pressing midfielder closing down #8 from flank
      [742, 430, Math.PI - 0.12, 69], // Midfielder chasing the diagonal passing lane
      [485, 420, 0, 82],
    ];
    layout.forEach(([x, y, f, stam], i) => {
      const p = state.players[i];
      p.x = x;
      p.y = y;
      p.facing = f;
      p.stamina = stam;
      p.vx = Math.cos(f) * 118;
      p.vy = Math.sin(f) * 118;
      p.stridePhase = i * 1.2;
    });

    const mid = state.players[3];
    const wing = state.players[4];
    state.controlledId = mid.id;
    state.ball.ownerId = mid.id;
    state.ball.x = mid.x + 19;
    state.ball.y = mid.y + 8;
    // Prior switch pass ribbon from left defender to #8
    state.passArcs.push({
      x1: state.players[1].x,
      y1: state.players[1].y,
      x2: mid.x,
      y2: mid.y,
      team: 0,
      kind: 'pass',
      life: 0.48,
      maxLife: 0.58,
    });
    // Release a genuine traveling lead through-ball into space ahead of #10 R. Silva!
    const passAngle = Math.atan2((wing.y - 4) - mid.y, (wing.x + 34) - mid.x);
    actions.executePass(mid, passAngle, 0.72, true, false);
    state.controlledId = mid.id;
    state.passTargetId = wing.id;
    for (let f = 0; f < 16; f++) {
      stepMatch(state, FIXED_DT, null, null);
    }
    state.controlledId = mid.id;
    state.passTargetId = wing.id;
    input.mouseX = wing.x + 42;
    input.mouseY = wing.y - 6;
    input.mouseActive = true;
    input.mouseLastMoved = performance.now() * 0.001;
    return state;
  }

  // 'fulltime': completed 90:00 match with full stats and celebrating winners on pitch
  state.half = 2;
  state.clockSec = state.halfDurationSec;
  state.score = [3, 1];
  state.tactics = ['balanced', 'highPress'];
  state.stats[0] = { shots: 13, onTarget: 8, passes: 64, passesCompleted: 54, tackles: 11, possessionSec: 108 };
  state.stats[1] = { shots: 8, onTarget: 4, passes: 51, passesCompleted: 39, tackles: 9, possessionSec: 72 };
  state.goalLog.push(
    { team: 0, clubCode: 'SOL', clubName: 'SOLARIS FC', scorerName: 'R. Silva', scorerNum: 10, minute: 23, speedKmh: 88, isGoldenGoal: false },
    { team: 1, clubCode: 'VAL', clubName: 'VALE UNITED', scorerName: 'J. Vance', scorerNum: 14, minute: 51, speedKmh: 91, isGoldenGoal: false },
    { team: 0, clubCode: 'SOL', clubName: 'SOLARIS FC', scorerName: 'E. Vera', scorerNum: 9, minute: 64, speedKmh: 98, isGoldenGoal: false },
    { team: 0, clubCode: 'SOL', clubName: 'SOLARIS FC', scorerName: 'T. Takahashi', scorerNum: 8, minute: 83, speedKmh: 84, isGoldenGoal: false }
  );
  state.crowdGoalTeam = 0;
  finishMatch(state, null);
  return state;
}

bootGame();

// Match state factory, deterministic PRNG, and player/ball/net/crowd entity constructors.

import { CLUBS, DIFFICULTIES, FORMATION_ANCHORS, MATCH_LENGTHS, WORLD } from './config.js';

export function createSeededRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTeamPlayers(teamIndex, club) {
  const isHome = teamIndex === 0;
  return club.roster.map((spec, slot) => {
    const anchor = FORMATION_ANCHORS[spec.role];
    const rx = isHome ? anchor.rx * 0.72 : 1 - anchor.rx * 0.72;
    const ry = isHome ? anchor.ry : 1 - anchor.ry;
    const x = WORLD.pitchLeft + rx * WORLD.pitchWidth;
    const y = WORLD.pitchTop + ry * WORLD.pitchHeight;
    return {
      id: `${teamIndex}-${slot}`,
      team: teamIndex,
      slot,
      num: spec.num,
      name: spec.name,
      role: spec.role,
      pace: spec.pace,
      passSkill: spec.pass,
      shootSkill: spec.shoot,
      skin: spec.skin,
      hair: spec.hair,
      x,
      y,
      vx: 0,
      vy: 0,
      facing: isHome ? 0 : Math.PI,
      stamina: 100,
      stridePhase: slot * 1.1,
      kickAnim: 0,
      tackleTimer: 0,
      tackleType: null,
      tackleCooldown: 0,
      stunTimer: 0,
      diveTimer: 0,
      diveDirY: 0,
      aiDecisionTimer: 0.1 + slot * 0.04,
      aiRole: 'shape',
      callForBall: 0,
    };
  });
}

export function createCrowdSpectators(rng, homeClub, awayClub) {
  const spectators = [];
  const neutrals = ['#e2e8f0', '#cbd5e1', '#94a3b8', '#fde68a', '#f8fafc', '#475569'];

  function pickColor(sideRatio) {
    const roll = rng();
    if (sideRatio < 0.47) {
      if (roll < 0.56) return homeClub.primary;
      if (roll < 0.76) return homeClub.secondary;
    } else if (sideRatio > 0.53) {
      if (roll < 0.56) return awayClub.primary;
      if (roll < 0.76) return awayClub.secondary;
    } else {
      if (roll < 0.3) return homeClub.primary;
      if (roll < 0.6) return awayClub.primary;
    }
    return neutrals[Math.floor(rng() * neutrals.length)];
  }

  // North stand (top)
  for (let row = 0; row < 4; row++) {
    const y = 26 + row * 17;
    const count = 64;
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const x = 112 + ratio * 1056 + (rng() - 0.5) * 7;
      spectators.push({
        x,
        y: y + (rng() - 0.5) * 3,
        stand: 'north',
        row,
        color: pickColor(ratio),
        scarf: rng() < 0.32 ? (ratio < 0.5 ? homeClub.secondary : awayClub.secondary) : null,
        phase: rng() * Math.PI * 2,
        teamBias: ratio < 0.5 ? 0 : 1,
      });
    }
  }

  // South stand (bottom)
  for (let row = 0; row < 3; row++) {
    const y = 736 + row * 18;
    const count = 62;
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const x = 114 + ratio * 1052 + (rng() - 0.5) * 7;
      spectators.push({
        x,
        y: y + (rng() - 0.5) * 3,
        stand: 'south',
        row,
        color: pickColor(ratio),
        scarf: rng() < 0.28 ? (ratio < 0.5 ? homeClub.primary : awayClub.primary) : null,
        phase: rng() * Math.PI * 2,
        teamBias: ratio < 0.5 ? 0 : 1,
      });
    }
  }

  // West end stand (behind home goal)
  for (let col = 0; col < 3; col++) {
    const x = 22 + col * 19;
    const count = 24;
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const y = 138 + ratio * 540 + (rng() - 0.5) * 6;
      spectators.push({
        x: x + (rng() - 0.5) * 3,
        y,
        stand: 'west',
        row: col,
        color: pickColor(0.15),
        scarf: rng() < 0.4 ? homeClub.secondary : null,
        phase: rng() * Math.PI * 2,
        teamBias: 0,
      });
    }
  }

  // East end stand (behind away goal)
  for (let col = 0; col < 3; col++) {
    const x = 1220 + col * 19;
    const count = 24;
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const y = 138 + ratio * 540 + (rng() - 0.5) * 6;
      spectators.push({
        x: x + (rng() - 0.5) * 3,
        y,
        stand: 'east',
        row: col,
        color: pickColor(0.85),
        scarf: rng() < 0.4 ? awayClub.secondary : null,
        phase: rng() * Math.PI * 2,
        teamBias: 1,
      });
    }
  }

  return spectators;
}

export function createGoalNet() {
  return {
    bulge: 0,
    bulgeVel: 0,
    impactY: WORLD.centerY,
    impactZ: 20,
    ripplePhase: 0,
  };
}

export function createMatchState(options = {}) {
  const homeClub = CLUBS.find((c) => c.id === options.homeClubId) ?? CLUBS[0];
  const awayClub = CLUBS.find((c) => c.id === options.awayClubId) ?? CLUBS[1];
  const difficulty = DIFFICULTIES[options.difficultyId] ?? DIFFICULTIES.pro;
  const lengthSpec = MATCH_LENGTHS.find((m) => m.id === options.lengthId) ?? MATCH_LENGTHS[1];
  const seed = options.seed ?? 7;
  const rng = createSeededRng(seed);

  const homePlayers = createTeamPlayers(0, homeClub);
  const awayPlayers = createTeamPlayers(1, awayClub);

  return {
    screen: options.screen ?? 'title', // 'title' | 'playing' | 'halftime' | 'fulltime'
    phase: 'kickoff', // 'kickoff' | 'live' | 'goal' | 'restart' | 'halftime' | 'fulltime'
    phaseTimer: 0.65,
    half: 1, // 1 | 2 | 3 (golden goal ET)
    halfDurationSec: lengthSpec.halfSec,
    clockSec: 0,
    kickoffTeam: 0,
    restartInfo: null, // { type: 'throw'|'corner'|'goalkick', team, x, y, takerId }
    seed,
    rng,
    time: 0,
    paused: false,
    demoMode: options.demoMode ?? false,
    difficulty,
    lengthSpec,
    clubs: [homeClub, awayClub],
    tactics: ['balanced', 'balanced'],
    score: [0, 0],
    goalLog: [], // { team, scorerName, scorerNum, minute, speedKmh, type }
    lastGoal: null,
    stats: [
      { shots: 0, onTarget: 0, passes: 0, passesCompleted: 0, tackles: 0, possessionSec: 0 },
      { shots: 0, onTarget: 0, passes: 0, passesCompleted: 0, tackles: 0, possessionSec: 0 },
    ],
    players: [...homePlayers, ...awayPlayers],
    controlledId: homePlayers[5].id,
    pressingTeammateId: null,
    passTargetId: null,
    lastTouchTeam: 0,
    lastTouchPlayerId: null,
    pendingPassFromId: null,
    pendingPassTeam: null,
    ball: {
      x: WORLD.centerX,
      y: WORLD.centerY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      rollAngle: 0,
      ownerId: null,
      pickupLockId: null,
      pickupLockTimer: 0,
      trail: [],
      kind: 'normal', // 'normal' | 'pass' | 'through' | 'shot' | 'lob'
      shotSpeedKmh: 0,
    },
    nets: [createGoalNet(), createGoalNet()],
    crowd: createCrowdSpectators(rng, homeClub, awayClub),
    crowdExcitement: 0.25,
    crowdWaveTimer: 0,
    crowdGoalTeam: -1,
    particles: [],
    passArcs: [],
    camera: {
      x: WORLD.centerX,
      y: WORLD.centerY,
      zoom: 1.0,
      shake: 0,
    },
    charge: {
      active: false,
      action: null, // 'shoot' | 'pass' | 'through' | 'lob'
      elapsed: 0,
      ratio: 0,
    },
    audioMuted: false,
  };
}

export function getPlayerById(state, id) {
  if (!id) return null;
  return state.players.find((p) => p.id === id) ?? null;
}

export function getMatchMinute(state) {
  const halfFrac = Math.min(1, state.clockSec / state.halfDurationSec);
  if (state.half === 1) return Math.floor(halfFrac * 45);
  if (state.half === 2) return 45 + Math.floor(halfFrac * 45);
  return 90 + Math.floor(halfFrac * 15);
}

export function formatMatchClock(state) {
  const halfMinutes = state.half === 3 ? 15 : 45;
  const baseMinutes = state.half === 1 ? 0 : state.half === 2 ? 45 : 90;
  const totalGameSec = (state.clockSec / state.halfDurationSec) * halfMinutes * 60;
  const mins = baseMinutes + Math.floor(totalGameSec / 60);
  const secs = Math.floor(totalGameSec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// Broadcast HUD controller: scoreboard, match clock, active player card, goal banner, title & full-time screens.

import { CLUBS, DIFFICULTIES, MATCH_LENGTHS, TACTICS, TACTIC_ORDER } from './config.js';
import { formatMatchClock, getPlayerById } from './state.js';

export class MatchHud {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.els = {
      scoreboard: document.getElementById('scoreboard'),
      homeBadge: document.getElementById('hud-home-badge'),
      homeCode: document.getElementById('hud-home-code'),
      homeScore: document.getElementById('hud-home-score'),
      awayBadge: document.getElementById('hud-away-badge'),
      awayCode: document.getElementById('hud-away-code'),
      awayScore: document.getElementById('hud-away-score'),
      clock: document.getElementById('hud-clock'),
      halfPill: document.getElementById('hud-half'),
      tacticPill: document.getElementById('hud-tactic'),
      possHome: document.getElementById('hud-poss-home'),
      possAway: document.getElementById('hud-poss-away'),
      playerCard: document.getElementById('player-card'),
      playerNum: document.getElementById('player-num'),
      playerName: document.getElementById('player-name'),
      playerRole: document.getElementById('player-role'),
      staminaFill: document.getElementById('stamina-fill'),
      staminaPct: document.getElementById('stamina-pct'),
      actionHint: document.getElementById('player-action'),
      goalBanner: document.getElementById('goal-banner'),
      goalHeadline: document.getElementById('goal-headline'),
      goalSub: document.getElementById('goal-sub'),
      restartToast: document.getElementById('restart-toast'),
      controlsBar: document.getElementById('controls-bar'),
      titleOverlay: document.getElementById('title-overlay'),
      halftimeOverlay: document.getElementById('halftime-overlay'),
      halftimeScore: document.getElementById('halftime-score'),
      halftimeStats: document.getElementById('halftime-stats'),
      fulltimeOverlay: document.getElementById('fulltime-overlay'),
      ftTitle: document.getElementById('ft-title'),
      ftHomeName: document.getElementById('ft-home-name'),
      ftAwayName: document.getElementById('ft-away-name'),
      ftHomeDot: document.getElementById('ft-home-dot'),
      ftAwayDot: document.getElementById('ft-away-dot'),
      ftScore: document.getElementById('ft-score'),
      ftScorers: document.getElementById('ft-scorers'),
      ftStats: document.getElementById('ft-stats'),
      pauseOverlay: document.getElementById('pause-overlay'),
      homeSelect: document.getElementById('home-club-select'),
      awaySelect: document.getElementById('away-club-select'),
      diffSelect: document.getElementById('difficulty-select'),
      lengthSelect: document.getElementById('length-select'),
      muteBtn: document.getElementById('mute-btn'),
    };

    this.selectedHome = CLUBS[0].id;
    this.selectedAway = CLUBS[1].id;
    this.selectedDiff = 'pro';
    this.selectedLength = 'standard';

    this.buildTitleSelectors();
    this.bindButtons();
  }

  buildTitleSelectors() {
    if (this.els.homeSelect) {
      this.els.homeSelect.innerHTML = CLUBS.map(
        (c) => `<button class="chip-btn" data-club="${c.id}" style="--swatch:${c.primary}"><span class="swatch"></span>${c.code}</button>`
      ).join('');
      this.els.homeSelect.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-club]');
        if (!btn) return;
        this.selectedHome = btn.dataset.club;
        if (this.selectedHome === this.selectedAway) {
          this.selectedAway = CLUBS.find((c) => c.id !== this.selectedHome).id;
        }
        this.syncTitleSelections();
        if (this.callbacks.onPreviewClubs) this.callbacks.onPreviewClubs(this.selectedHome, this.selectedAway);
      });
    }

    if (this.els.awaySelect) {
      this.els.awaySelect.innerHTML = CLUBS.map(
        (c) => `<button class="chip-btn" data-club="${c.id}" style="--swatch:${c.primary}"><span class="swatch"></span>${c.code}</button>`
      ).join('');
      this.els.awaySelect.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-club]');
        if (!btn) return;
        this.selectedAway = btn.dataset.club;
        if (this.selectedAway === this.selectedHome) {
          this.selectedHome = CLUBS.find((c) => c.id !== this.selectedAway).id;
        }
        this.syncTitleSelections();
        if (this.callbacks.onPreviewClubs) this.callbacks.onPreviewClubs(this.selectedHome, this.selectedAway);
      });
    }

    if (this.els.diffSelect) {
      this.els.diffSelect.innerHTML = Object.values(DIFFICULTIES)
        .map((d) => `<button class="chip-btn" data-diff="${d.id}">${d.label}</button>`)
        .join('');
      this.els.diffSelect.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-diff]');
        if (!btn) return;
        this.selectedDiff = btn.dataset.diff;
        this.syncTitleSelections();
      });
    }

    if (this.els.lengthSelect) {
      this.els.lengthSelect.innerHTML = MATCH_LENGTHS.map(
        (m) => `<button class="chip-btn" data-len="${m.id}">${m.label}</button>`
      ).join('');
      this.els.lengthSelect.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-len]');
        if (!btn) return;
        this.selectedLength = btn.dataset.len;
        this.syncTitleSelections();
      });
    }

    this.syncTitleSelections();
  }

  syncTitleSelections() {
    this.els.homeSelect?.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.club === this.selectedHome));
    this.els.awaySelect?.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.club === this.selectedAway));
    this.els.diffSelect?.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.diff === this.selectedDiff));
    this.els.lengthSelect?.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.len === this.selectedLength));
  }

  bindButtons() {
    document.getElementById('kickoff-btn')?.addEventListener('click', () => {
      if (this.callbacks.onStartMatch) {
        this.callbacks.onStartMatch({
          homeClubId: this.selectedHome,
          awayClubId: this.selectedAway,
          difficultyId: this.selectedDiff,
          lengthId: this.selectedLength,
        });
      }
    });

    document.getElementById('resume-half-btn')?.addEventListener('click', () => {
      if (this.callbacks.onStartSecondHalf) this.callbacks.onStartSecondHalf();
    });

    document.getElementById('rematch-btn')?.addEventListener('click', () => {
      if (this.callbacks.onRematch) this.callbacks.onRematch();
    });

    document.getElementById('menu-btn')?.addEventListener('click', () => {
      if (this.callbacks.onReturnTitle) this.callbacks.onReturnTitle();
    });

    document.getElementById('resume-pause-btn')?.addEventListener('click', () => {
      if (this.callbacks.onResume) this.callbacks.onResume();
    });

    document.getElementById('quit-pause-btn')?.addEventListener('click', () => {
      if (this.callbacks.onReturnTitle) this.callbacks.onReturnTitle();
    });

    this.els.tacticPill?.addEventListener('click', () => {
      if (this.callbacks.onCycleTactic) this.callbacks.onCycleTactic();
    });

    this.els.muteBtn?.addEventListener('click', () => {
      if (this.callbacks.onToggleMute) this.callbacks.onToggleMute();
    });
  }

  sync(state) {
    const home = state.clubs[0];
    const away = state.clubs[1];

    // Top Broadcast Scorebug
    if (this.els.homeBadge) this.els.homeBadge.style.background = home.primary;
    if (this.els.awayBadge) this.els.awayBadge.style.background = away.primary;
    if (this.els.homeCode) this.els.homeCode.textContent = home.code;
    if (this.els.awayCode) this.els.awayCode.textContent = away.code;
    if (this.els.homeScore) this.els.homeScore.textContent = String(state.score[0]);
    if (this.els.awayScore) this.els.awayScore.textContent = String(state.score[1]);

    if (this.els.clock) {
      this.els.clock.textContent = state.screen === 'fulltime' ? '90:00' : formatMatchClock(state);
    }
    if (this.els.halfPill) {
      this.els.halfPill.textContent =
        state.screen === 'fulltime'
          ? 'FT'
          : state.screen === 'halftime'
          ? 'HT'
          : state.half === 1
          ? '1ST'
          : state.half === 2
          ? '2ND'
          : 'ET';
    }

    const tactic = TACTICS[state.tactics[0]] ?? TACTICS.balanced;
    if (this.els.tacticPill) {
      const idx = TACTIC_ORDER.indexOf(tactic.id) + 1;
      this.els.tacticPill.textContent = `[${idx}] ${tactic.label}`;
    }

    // Possession strip
    const totalPoss = state.stats[0].possessionSec + state.stats[1].possessionSec;
    const homePct = totalPoss > 0.1 ? Math.round((state.stats[0].possessionSec / totalPoss) * 100) : 50;
    if (this.els.possHome) {
      this.els.possHome.style.width = `${homePct}%`;
      this.els.possHome.style.background = home.primary;
    }
    if (this.els.possAway) {
      this.els.possAway.style.width = `${100 - homePct}%`;
      this.els.possAway.style.background = away.primary;
    }

    if (this.els.muteBtn) {
      this.els.muteBtn.textContent = state.audioMuted ? 'SOUND OFF' : 'SOUND ON';
    }

    // Active Player Card (visible during active gameplay)
    const showInPlayHud = state.screen === 'playing' && !state.demoMode;
    this.els.playerCard?.classList.toggle('hidden', !showInPlayHud);
    this.els.controlsBar?.classList.toggle('hidden', !showInPlayHud);

    if (showInPlayHud) {
      const p = getPlayerById(state, state.controlledId) ?? state.players[5];
      if (this.els.playerNum) {
        this.els.playerNum.textContent = String(p.num);
        this.els.playerNum.style.background = home.primary;
      }
      if (this.els.playerName) this.els.playerName.textContent = p.name;
      if (this.els.playerRole) this.els.playerRole.textContent = p.role;
      const stam = Math.round(p.stamina);
      if (this.els.staminaFill) {
        this.els.staminaFill.style.width = `${stam}%`;
        this.els.staminaFill.style.background = stam > 45 ? '#22c55e' : stam > 22 ? '#f59e0b' : '#ef4444';
      }
      if (this.els.staminaPct) this.els.staminaPct.textContent = `${stam}%`;
      if (this.els.actionHint) {
        if (state.phase === 'goal') {
          this.els.actionHint.textContent = 'GOAL! STADIUM CROWD ERUPTS';
        } else if (state.charge.active) {
          this.els.actionHint.textContent = `CHARGING ${state.charge.action.toUpperCase()} ${Math.round(state.charge.ratio * 100)}%`;
        } else if (state.ball.ownerId === p.id) {
          this.els.actionHint.textContent = 'IN POSSESSION · AIM PASS OR RISING SHOT';
        } else if (state.ball.ownerId === null && state.lastTouchTeam === 0 && state.ball.kind === 'shot') {
          this.els.actionHint.textContent = `RISING SHOT · ${state.ball.shotSpeedKmh || 94} KM/H`;
        } else if (state.ball.ownerId === null && state.lastTouchTeam === 0 && (state.ball.kind === 'through' || state.ball.kind === 'pass' || state.ball.kind === 'lob')) {
          this.els.actionHint.textContent = 'PASS IN FLIGHT · SHAPE THE MOVE';
        } else if (state.pressingTeammateId) {
          this.els.actionHint.textContent = 'TEAM PRESS ACTIVE';
        } else {
          this.els.actionHint.textContent = 'DEFENDING · [F] TEAM PRESS · [Q] SWITCH';
        }
      }
    }

    // Goal Celebration Banner
    const showGoal = state.phase === 'goal' && state.lastGoal !== null;
    this.els.goalBanner?.classList.toggle('hidden', !showGoal);
    if (showGoal) {
      const g = state.lastGoal;
      const club = state.clubs[g.team];
      this.els.goalBanner.style.borderColor = club.secondary;
      this.els.goalHeadline.textContent = g.isGoldenGoal ? `GOLDEN GOAL!  ${g.clubName}` : `GOAL!  ${g.clubName}`;
      this.els.goalSub.textContent = `#${g.scorerNum} ${g.scorerName}  ·  ${g.minute}'  ·  ${g.speedKmh} KM/H`;
    }

    // Quick restart toast (Throw-in / Corner / Goal Kick)
    const showRestart = state.phase === 'restart' && state.restartInfo !== null;
    this.els.restartToast?.classList.toggle('hidden', !showRestart);
    if (showRestart) {
      const info = state.restartInfo;
      const label = info.type === 'throw' ? 'THROW-IN' : info.type === 'corner' ? 'CORNER KICK' : 'GOAL KICK';
      this.els.restartToast.textContent = `${label} · ${state.clubs[info.team].code}`;
    }

    // Screen Overlays
    this.els.titleOverlay?.classList.toggle('hidden', state.screen !== 'title');
    this.els.halftimeOverlay?.classList.toggle('hidden', state.screen !== 'halftime');
    this.els.fulltimeOverlay?.classList.toggle('hidden', state.screen !== 'fulltime');
    this.els.pauseOverlay?.classList.toggle('hidden', !(state.screen === 'playing' && state.paused));

    if (state.screen === 'halftime') {
      this.els.halftimeScore.textContent = `${home.code}  ${state.score[0]} – ${state.score[1]}  ${away.code}`;
      this.els.halftimeStats.innerHTML = buildStatsRowsHtml(state);
    }

    if (state.screen === 'fulltime') {
      const winnerText =
        state.score[0] > state.score[1]
          ? `${home.name} WIN`
          : state.score[1] > state.score[0]
          ? `${away.name} WIN`
          : 'FULL TIME DRAW';
      this.els.ftTitle.textContent = winnerText;
      this.els.ftHomeName.textContent = home.name;
      this.els.ftAwayName.textContent = away.name;
      this.els.ftHomeDot.style.background = home.primary;
      this.els.ftAwayDot.style.background = away.primary;
      this.els.ftScore.textContent = `${state.score[0]}  –  ${state.score[1]}`;
      this.els.ftScorers.innerHTML = buildScorersHtml(state);
      this.els.ftStats.innerHTML = buildStatsRowsHtml(state);
    }
  }
}

function buildScorersHtml(state) {
  if (state.goalLog.length === 0) {
    return '<div class="scorer-empty">Defensive deadlock — 0 goals scored</div>';
  }
  const homeGoals = state.goalLog.filter((g) => g.team === 0);
  const awayGoals = state.goalLog.filter((g) => g.team === 1);
  const renderCol = (goals, align) =>
    `<div class="scorer-col ${align}">${goals
      .map((g) => `<div><span class="min">${g.minute}'</span> ${g.scorerName} <span class="spd">${g.speedKmh}km/h</span></div>`)
      .join('')}</div>`;
  return renderCol(homeGoals, 'left') + renderCol(awayGoals, 'right');
}

function buildStatsRowsHtml(state) {
  const s0 = state.stats[0];
  const s1 = state.stats[1];
  const totalPoss = s0.possessionSec + s1.possessionSec;
  const p0 = totalPoss > 0.1 ? Math.round((s0.possessionSec / totalPoss) * 100) : 50;
  const p1 = 100 - p0;
  const passPct0 = s0.passes > 0 ? Math.round((s0.passesCompleted / s0.passes) * 100) : 0;
  const passPct1 = s1.passes > 0 ? Math.round((s1.passesCompleted / s1.passes) * 100) : 0;

  const rows = [
    { label: 'POSSESSION', a: `${p0}%`, b: `${p1}%`, va: p0, vb: p1 },
    { label: 'SHOTS (ON TARGET)', a: `${s0.shots} (${s0.onTarget})`, b: `${s1.shots} (${s1.onTarget})`, va: s0.shots, vb: s1.shots },
    { label: 'PASSES (ACCURACY)', a: `${s0.passesCompleted}/${s0.passes} · ${passPct0}%`, b: `${s1.passesCompleted}/${s1.passes} · ${passPct1}%`, va: s0.passesCompleted, vb: s1.passesCompleted },
    { label: 'TACKLES WON', a: String(s0.tackles), b: String(s1.tackles), va: s0.tackles, vb: s1.tackles },
  ];

  const c0 = state.clubs[0].primary;
  const c1 = state.clubs[1].primary;
  return rows
    .map((r) => {
      const sum = Math.max(1, r.va + r.vb);
      const w0 = Math.round((r.va / sum) * 100);
      return `
        <div class="stat-row">
          <div class="stat-vals"><span>${r.a}</span><span class="stat-lbl">${r.label}</span><span>${r.b}</span></div>
          <div class="stat-bar"><div style="width:${w0}%;background:${c0}"></div><div style="width:${100 - w0}%;background:${c1}"></div></div>
        </div>
      `;
    })
    .join('');
}

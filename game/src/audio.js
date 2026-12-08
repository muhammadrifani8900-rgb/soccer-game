// Procedural Web Audio sound engine: kicks, crossbar clang, referee whistles, and reactive stadium crowd.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdFilter = null;
    this.muted = false;
    this.initialized = false;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.48;
      this.master.connect(this.ctx.destination);
      this.startCrowdBed();
      this.initialized = true;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  startCrowdBed() {
    if (!this.ctx || !this.master) return;
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.crowdFilter = this.ctx.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 520;
    this.crowdFilter.Q.value = 0.85;

    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.09;

    noise.connect(this.crowdFilter);
    this.crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.master);
    noise.start();
  }

  updateCrowd(excitement) {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const clamped = Math.max(0, Math.min(1.4, excitement));
    const targetGain = 0.07 + clamped * 0.28;
    const targetFreq = 460 + clamped * 680;
    this.crowdGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.12);
    this.crowdFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.14);
  }

  playKick(power = 0.5, isShot = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = isShot ? 165 + power * 65 : 130 + power * 45;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);

    const peak = (isShot ? 0.55 : 0.34) * (0.65 + power * 0.45);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isShot ? 0.14 : 0.09));

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playPostClang() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [420, 635, 1180];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.44);
    }
  }

  playTackle() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.22;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
  }

  playWhistle(pattern = 'short') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pulses =
      pattern === 'fulltime'
        ? [
            { t: 0.0, d: 0.18 },
            { t: 0.25, d: 0.18 },
            { t: 0.52, d: 0.52 },
          ]
        : pattern === 'goal'
        ? [{ t: 0.0, d: 0.34 }]
        : [{ t: 0.0, d: 0.2 }];

    for (const pulse of pulses) {
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2880, now + pulse.t);
      lfo.frequency.setValueAtTime(34, now + pulse.t);
      lfoGain.gain.setValueAtTime(85, now + pulse.t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now + pulse.t);
      gain.gain.linearRampToValueAtTime(0.18, now + pulse.t + 0.02);
      gain.gain.setValueAtTime(0.16, now + pulse.t + pulse.d - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + pulse.t + pulse.d);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + pulse.t);
      lfo.start(now + pulse.t);
      osc.stop(now + pulse.t + pulse.d + 0.02);
      lfo.stop(now + pulse.t + pulse.d + 0.02);
    }
  }

  playGoalRoar() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 1.9);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin(Math.min(1, i / (len * 0.2)) * Math.PI * 0.5) * (1 - (i / len) * 0.65);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.linearRampToValueAtTime(1250, now + 0.35);
    filter.frequency.linearRampToValueAtTime(680, now + 1.8);
    filter.Q.value = 0.6;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.44;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    this.playWhistle('goal');
  }
}

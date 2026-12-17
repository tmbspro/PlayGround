// ---------------------------------------------------------------------------
// BOLTBOUND — procedural WebAudio: synth SFX + a small synthwave sequencer
// ---------------------------------------------------------------------------

const NOTE = (semitonesFromA4) => 440 * Math.pow(2, semitonesFromA4 / 12);
const STORAGE_KEY = 'boltbound_muted_v1';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.muted = false;
    try { this.muted = localStorage.getItem(STORAGE_KEY) === '1'; } catch { /* ignore */ }
    this.musicOn = false;
    this.musicTimer = null;
    this.nextStepTime = 0;
    this.step = 0;
    this.lastPlayed = {};
    this.bossMode = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 22;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.52;
      this.musicGain.connect(this.master);
      // pre-render a second of white noise
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.03);
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ------------------------------------------------------------------ helpers
  _tone(freq, dur, opts = {}) {
    if (!this.ctx) return;
    const t0 = opts.when ?? (this.ctx.currentTime + (opts.delay || 0));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const type = opts.type || 'sine';
    const vol = opts.vol ?? 0.1;
    const attack = opts.attack ?? 0.006;
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(opts.dest || this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noise(dur, opts = {}) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t0 = opts.when ?? (this.ctx.currentTime + (opts.delay || 0));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter || 'lowpass';
    filter.frequency.setValueAtTime(opts.freq || 1200, t0);
    if (opts.slide) filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slide), t0 + dur);
    filter.Q.value = opts.q ?? 0.9;
    const gain = this.ctx.createGain();
    const vol = opts.vol ?? 0.15;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + (opts.attack ?? 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(opts.dest || this.master);
    src.start(t0, Math.random() * 0.25);
    src.stop(t0 + dur + 0.03);
  }

  _allowed(name, gap) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (now - (this.lastPlayed[name] || -1) < gap) return false;
    this.lastPlayed[name] = now;
    return true;
  }

  // ---------------------------------------------------------------------- SFX
  play(name, param) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    switch (name) {
      case 'shoot': {
        if (!this._allowed('shoot', 0.035)) return;
        const p = 1 + (Math.random() - 0.5) * 0.12;
        this._tone(960 * p, 0.07, { type: 'square', vol: 0.035, slide: 360 * p });
        this._noise(0.045, { freq: 2600, vol: 0.03, filter: 'highpass' });
        break;
      }
      case 'enemyShoot':
        if (!this._allowed('enemyShoot', 0.06)) return;
        this._tone(330, 0.1, { type: 'sawtooth', vol: 0.035, slide: 160 });
        break;
      case 'hit':
        if (!this._allowed('hit', 0.03)) return;
        this._noise(0.05, { freq: 1800, vol: 0.055, filter: 'bandpass', q: 1.4 });
        this._tone(520, 0.04, { type: 'triangle', vol: 0.035, slide: 260 });
        break;
      case 'crit':
        this._tone(1320, 0.09, { type: 'triangle', vol: 0.06, slide: 660 });
        break;
      case 'explosion':
        if (!this._allowed('explosion', 0.04)) return;
        this._noise(0.32, { freq: 1200, slide: 90, vol: 0.2 });
        this._tone(130, 0.28, { type: 'sine', vol: 0.16, slide: 40 });
        break;
      case 'bigExplosion':
        this._noise(0.9, { freq: 1600, slide: 50, vol: 0.34 });
        this._tone(120, 0.8, { type: 'sine', vol: 0.28, slide: 28 });
        this._tone(64, 0.7, { type: 'sawtooth', vol: 0.12, slide: 24 });
        break;
      case 'hurt':
        this._tone(210, 0.26, { type: 'sawtooth', vol: 0.18, slide: 70 });
        this._noise(0.18, { freq: 700, slide: 160, vol: 0.16 });
        break;
      case 'shieldBreak':
        this._tone(880, 0.3, { type: 'triangle', vol: 0.16, slide: 180 });
        this._noise(0.22, { freq: 3200, slide: 500, vol: 0.12, filter: 'bandpass' });
        break;
      case 'pickup':
        if (!this._allowed('pickup', 0.045)) return;
        this._tone(880 + Math.random() * 200, 0.07, { type: 'sine', vol: 0.045, slide: 1500 });
        break;
      case 'heart':
        this._tone(660, 0.1, { type: 'triangle', vol: 0.1 });
        this._tone(990, 0.16, { type: 'triangle', vol: 0.1, delay: 0.08 });
        break;
      case 'dash':
        this._noise(0.22, { freq: 500, slide: 3200, vol: 0.15, filter: 'bandpass', q: 1.2 });
        this._tone(420, 0.14, { type: 'sine', vol: 0.05, slide: 1000 });
        break;
      case 'pulse':
        this._noise(0.5, { freq: 220, slide: 60, vol: 0.25 });
        this._tone(72, 0.55, { type: 'sine', vol: 0.3, slide: 34 });
        this._tone(540, 0.35, { type: 'triangle', vol: 0.08, slide: 140 });
        break;
      case 'spawn':
        this._tone(180, 0.16, { type: 'square', vol: 0.025, slide: 420 });
        break;
      case 'telegraph':
        if (!this._allowed('telegraph', 0.08)) return;
        this._tone(620, 0.1, { type: 'triangle', vol: 0.035, slide: 900 });
        break;
      case 'waveClear':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._tone(f, 0.22, { type: 'triangle', vol: 0.08, delay: i * 0.075 });
        });
        break;
      case 'modPick':
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          this._tone(f, 0.24, { type: 'square', vol: 0.045, delay: i * 0.065 });
        });
        this._noise(0.3, { freq: 3000, vol: 0.05, filter: 'highpass', delay: 0.1 });
        break;
      case 'gate':
        this._noise(0.35, { freq: 300, slide: 2400, vol: 0.14, filter: 'bandpass', q: 1.3 });
        this._tone(196, 0.3, { type: 'sawtooth', vol: 0.06, slide: 392 });
        break;
      case 'bossAlarm':
        for (let i = 0; i < 3; i++) {
          this._tone(146.8, 0.32, { type: 'sawtooth', vol: 0.11, delay: i * 0.42 });
          this._tone(207.65, 0.32, { type: 'sawtooth', vol: 0.07, delay: i * 0.42 + 0.21 });
        }
        break;
      case 'bossPhase':
        this._noise(0.7, { freq: 1800, slide: 80, vol: 0.28 });
        this._tone(82.4, 0.7, { type: 'sawtooth', vol: 0.14, slide: 55 });
        this._tone(98, 0.6, { type: 'square', vol: 0.06, slide: 65, delay: 0.08 });
        break;
      case 'bossDash':
        this._noise(0.5, { freq: 260, slide: 2200, vol: 0.18, filter: 'bandpass', q: 1.2 });
        this._tone(90, 0.45, { type: 'sawtooth', vol: 0.1, slide: 220 });
        break;
      case 'bossDie':
        this._noise(1.4, { freq: 2200, slide: 40, vol: 0.38 });
        this._tone(110, 1.2, { type: 'sawtooth', vol: 0.2, slide: 26 });
        this._tone(660, 1.0, { type: 'triangle', vol: 0.08, slide: 82 });
        break;
      case 'click':
        this._tone(540, 0.045, { type: 'triangle', vol: 0.06, slide: 720 });
        break;
      case 'buy':
        [659.25, 880, 1318.5].forEach((f, i) => this._tone(f, 0.18, { type: 'triangle', vol: 0.085, delay: i * 0.06 }));
        break;
      case 'deny':
        this._tone(160, 0.14, { type: 'square', vol: 0.06, slide: 120 });
        break;
      case 'reroll':
        this._noise(0.14, { freq: 1800, slide: 4800, vol: 0.08, filter: 'bandpass' });
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
          this._tone(f, 0.45, { type: 'triangle', vol: 0.1, delay: i * 0.12 });
          this._tone(f / 2, 0.4, { type: 'square', vol: 0.03, delay: i * 0.12 });
        });
        break;
      default:
        break;
    }
  }

  // -------------------------------------------------------------------- music
  startMusic() {
    this.init();
    if (!this.ctx) return;
    if (this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.musicTimer = setInterval(() => this._schedule(), 35);
  }

  stopMusic() {
    this.musicOn = false;
    this.bossMode = false;
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  setBossMode(on) { this.bossMode = !!on; }

  _schedule() {
    if (!this.ctx || !this.musicOn) return;
    const stepDur = 60 / (this.bossMode ? 122 : 106) / 4;
    if (this.nextStepTime < this.ctx.currentTime - 0.25) this.nextStepTime = this.ctx.currentTime + 0.05;
    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      this._musicStep(this.step, this.nextStepTime, stepDur);
      this.step = (this.step + 1) % 64;
      this.nextStepTime += stepDur;
    }
  }

  _musicStep(step, t, stepDur) {
    const dest = this.musicGain;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    // chord roots (bass) and arpeggio chord tones for 4 bars: Am, F, C, G
    const roots = [45, 41, 48, 43]; // A2, F2, C3, G2 (MIDI)
    const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // chord tone offsets relative to A minor shape (root pitch class based)
    const chords = [
      [0, 3, 7, 12],   // Am
      [0, 4, 7, 12],   // F
      [0, 4, 7, 12],   // C
      [0, 4, 7, 12],   // G
    ];
    const rootMidi = roots[bar];
    const chord = chords[bar];
    const chordRootMidi = [57, 53, 60, 55][bar]; // arp base around octave 4
    // --- bass: 8th notes with syncopated octave
    const bassPat = [0, 0, 12, 0, 0, 12, 7, 12];
    if (s % 2 === 0) {
      const idx = s / 2;
      const note = rootMidi + bassPat[idx] - 12; // low
      this._tone(midiToHz(note), stepDur * 1.7, {
        type: 'sawtooth', vol: 0.052, when: t, dest, attack: 0.012,
      });
      this._tone(midiToHz(note + 12), stepDur * 1.2, {
        type: 'square', vol: 0.014, when: t, dest, attack: 0.01,
      });
    }
    // --- arp: every 16th, some rests for groove
    const arpPat = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
    if (s !== 7 && s !== 15) {
      const toneIdx = arpPat[s];
      const note = chordRootMidi + (chord[toneIdx % 4]);
      const isBoss = this.bossMode;
      this._tone(midiToHz(note + 12), stepDur * (isBoss ? 0.85 : 1.05), {
        type: isBoss ? 'sawtooth' : 'triangle', vol: isBoss ? 0.03 : 0.036, when: t, dest, attack: 0.008,
      });
      if (s % 4 === 0) {
        this._tone(midiToHz(note + 24), stepDur * 0.6, {
          type: 'sine', vol: 0.018, when: t, dest,
        });
      }
    }
    // --- pad chord swells at start of each bar
    if (s === 0) {
      for (let i = 0; i < 3; i++) {
        const note = chordRootMidi + chord[i] - 12;
        this._tone(midiToHz(note), stepDur * 14, {
          type: 'sawtooth', vol: 0.018, when: t, dest, attack: stepDur * 4,
        });
        this._tone(midiToHz(note) * 1.004, stepDur * 14, {
          type: 'triangle', vol: 0.018, when: t, dest, attack: stepDur * 5,
        });
      }
    }
    // --- drums
    if (s === 0 || s === 6 || s === 8 || (s === 11 && bar % 2 === 1)) {
      this._tone(118, 0.19, { type: 'sine', vol: 0.14, slide: 42, when: t, dest });
    }
    if (s === 4 || s === 12) {
      this._noise(0.16, { freq: 1700, vol: 0.075, filter: 'bandpass', q: 0.8, when: t, dest });
      this._tone(185, 0.1, { type: 'triangle', vol: 0.05, slide: 120, when: t, dest });
    }
    if (s % 2 === 0) {
      this._noise(0.035, { freq: 7000, vol: s % 4 === 2 ? 0.032 : 0.02, filter: 'highpass', when: t, dest });
    }
    if (this.bossMode && s % 2 === 1) {
      this._tone(midiToHz(rootMidi + 24 + (s % 4 === 1 ? 0 : 3)), stepDur * 0.5, {
        type: 'square', vol: 0.022, when: t, dest,
      });
    }
  }
}

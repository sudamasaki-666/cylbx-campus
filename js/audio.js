// Procedural Web Audio SFX + Rain/Snow Ambience (zero external audio files, works 100% offline)
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastStep = 0;
    this.weatherMode = 'day';
    this.ambienceNodes = null;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && (this.weatherMode === 'rain' || this.weatherMode === 'snow') && !this.ambienceNodes) {
      this._startAmbience(this.weatherMode);
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this._stopAmbience();
    } else if (this.weatherMode === 'rain' || this.weatherMode === 'snow') {
      this.ensureContext();
      this._startAmbience(this.weatherMode);
    }
    return this.enabled;
  }

  setWeatherAmbience(mode) {
    this.weatherMode = mode;
    if (!this.enabled || (mode !== 'rain' && mode !== 'snow')) {
      this._stopAmbience();
      return;
    }
    if (!this.ctx) {
      // Wait for first user gesture to create AudioContext cleanly
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC();
        } catch {
          return;
        }
      }
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this._startAmbience(mode);
    }
  }

  _stopAmbience() {
    if (!this.ambienceNodes) return;
    const { src, gain, ctx } = this.ambienceNodes;
    this.ambienceNodes = null;
    try {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0.0001, t + 0.35);
      setTimeout(() => {
        try {
          src.stop();
          src.disconnect();
        } catch {}
      }, 420);
    } catch {}
  }

  _startAmbience(mode) {
    this._stopAmbience();
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;

    const sampleRate = ctx.sampleRate;
    const duration = 3.0;
    const len = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(2, len, sampleRate);

    // Seamless pink-ish noise buffer
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        let sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
        // Add delicate raindrop micro-patter in rain mode
        if (mode === 'rain' && Math.random() < 0.0018) {
          sample += (Math.random() * 2 - 1) * 0.22;
        }
        data[i] = sample;
      }
      // Crossfade loop seam cleanly
      const fadeLen = Math.floor(sampleRate * 0.08);
      for (let i = 0; i < fadeLen; i++) {
        const k = i / fadeLen;
        data[i] = data[i] * k + data[len - fadeLen + i] * (1 - k);
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const t = ctx.currentTime;

    if (mode === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150, t);
      filter.Q.setValueAtTime(0.45, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.7);
    } else {
      // Soft hushed winter breeze for snow
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(360, t);
      filter.Q.setValueAtTime(0.7, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.8);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    this.ambienceNodes = { src, filter, gain, ctx };
  }

  playStep(sprint = false) {
    const now = performance.now();
    const interval = sprint ? 220 : 340;
    if (now - this.lastStep < interval) return;
    this.lastStep = now;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = this.weatherMode === 'snow' ? (sprint ? 120 : 95) : sprint ? 165 : 135;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 25, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.055);

    gain.gain.setValueAtTime(this.weatherMode === 'snow' ? 0.042 : 0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.14);

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playFlyToggle(isFlying) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (isFlying) {
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.22);
    } else {
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.18);
    }
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  playStamp(allDone = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = allDone ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    const t0 = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = t0 + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playShutter() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const bufSize = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, t);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
  }

  playSkinSwap() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    [440, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = t0 + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playSnowmanChime(allDone = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const notes = allDone
      ? [659.25, 783.99, 1046.5, 1318.5, 1567.98]
      : [587.33, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = t0 + i * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}

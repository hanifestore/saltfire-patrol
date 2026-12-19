// Synthesized sound: twin radial engines, slipstream, scoop roar, drop
// whoosh, ring chime and the stall horn. No audio files, all WebAudio.

export class PatrolAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2;
    this.engineOsc = [0, 7].map(detune => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = 58; osc.detune.value = detune;
      osc.connect(filter); osc.start();
      return osc;
    });
    filter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
    // Slipstream: looped filtered noise, gain follows airspeed.
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = last * 0.72 + (Math.random() * 2 - 1) * 0.28; data[i] = last; }
    noise.buffer = buf; noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(band); band.connect(this.windGain); this.windGain.connect(ctx.destination);
    noise.start();
  }

  update(s) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 52 + s.throttle * 88;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineGain.gain.setTargetAtTime(s.phase === 'flying' ? 0.028 + s.throttle * 0.05 : 0.012, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.09, s.speed / 900) + (s.scooping ? 0.07 : 0), t, 0.12);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.08) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  ringChime(centre) { this.blip(centre ? 1318 : 987, 0.28, 'sine', 0.09); if (centre) setTimeout(() => this.blip(1760, 0.3), 90); }
  dropWhoosh() { this.blip(240, 0.5, 'triangle', 0.1); setTimeout(() => this.blip(140, 0.6, 'triangle', 0.08), 120); }
  missionFanfare() { [659, 880, 1174].forEach((f, i) => setTimeout(() => this.blip(f, 0.32), i * 110)); }
  stallHorn() { this.blip(392, 0.22, 'square', 0.035); }
  touchdownThump() { this.blip(72, 0.34, 'sine', 0.14); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      if (this.muted) this.ctx.suspend(); else this.ctx.resume();
    }
    return this.muted;
  }
}

// Sound, all synthesised: the engine from a few oscillators whose pitch follows
// the revs, tyre squeal and wind from filtered noise, and short effects.
export class Sound {
  constructor() { this.ctx = null; this.muted = localStorage.getItem("apex-gp-muted") === "1"; this.prevThrottle = 0; }

  start() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);

    // Engine.
    this.engine = ctx.createGain(); this.engine.gain.value = 0;
    this.eFilter = ctx.createBiquadFilter(); this.eFilter.type = "lowpass"; this.eFilter.Q.value = 3;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    this.osc = [["sawtooth", 1, 0.5], ["sawtooth", 2.003, 0.28], ["square", 0.5, 0.35], ["sawtooth", 3.01, 0.12]].map(([type, mult, gain]) => {
      const o = ctx.createOscillator(); o.type = type; o.start();
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(this.eFilter);
      return { o, mult };
    });
    this.eFilter.connect(shaper); shaper.connect(this.engine); this.engine.connect(this.master);
    this.whine = ctx.createOscillator(); this.whine.type = "sine"; this.whine.start();
    this.whineGain = ctx.createGain(); this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain); this.whineGain.connect(this.master);

    // Noise for tyres, wind and the road.
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    this.squeal = ctx.createGain(); this.squeal.gain.value = 0;
    this.sFilter = ctx.createBiquadFilter(); this.sFilter.type = "bandpass"; this.sFilter.Q.value = 9; this.sFilter.frequency.value = 1000;
    noise().connect(this.sFilter); this.sFilter.connect(this.squeal); this.squeal.connect(this.master);
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    this.wFilter = ctx.createBiquadFilter(); this.wFilter.type = "lowpass"; this.wFilter.frequency.value = 600;
    noise().connect(this.wFilter); this.wFilter.connect(this.wind); this.wind.connect(this.master);
    this.rough = ctx.createGain(); this.rough.gain.value = 0;
    this.rFilter = ctx.createBiquadFilter(); this.rFilter.type = "lowpass"; this.rFilter.frequency.value = 300;
    noise().connect(this.rFilter); this.rFilter.connect(this.rough); this.rough.connect(this.master);
    this.rumble = ctx.createOscillator(); this.rumble.type = "square"; this.rumble.start();
    this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
    this.rumble.connect(this.rumbleGain); this.rumbleGain.connect(this.master);
  }

  setMuted(m) {
    this.muted = m; localStorage.setItem("apex-gp-muted", m ? "1" : "0");
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // Called every frame with the car view. Silent when paused.
  update(c, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = 0.04;
    if (!active) { this.engine.gain.setTargetAtTime(0.0, t, 0.1); this.squeal.gain.setTargetAtTime(0, t, 0.05); this.wind.gain.setTargetAtTime(0, t, 0.1); this.rough.gain.setTargetAtTime(0, t, 0.1); this.rumbleGain.gain.setTargetAtTime(0, t, 0.1); this.whineGain.gain.setTargetAtTime(0, t, 0.1); return; }
    const f = c.rpm / 60 * 3;
    for (const { o, mult } of this.osc) o.frequency.setTargetAtTime(f * mult, t, k);
    const load = 0.35 + 0.65 * c.throttle;
    this.eFilter.frequency.setTargetAtTime(500 + c.rpm * 0.35 + load * 1800, t, k);
    this.engine.gain.setTargetAtTime(0.1 + 0.16 * load, t, k);
    this.whine.frequency.setTargetAtTime(1500 + c.speed * 22, t, 0.1);
    this.whineGain.gain.setTargetAtTime(Math.min(c.speed / 90, 1) * 0.012 * (0.4 + c.throttle), t, 0.1);
    const slip = Math.max(Math.abs(c.slipF), Math.abs(c.slipR));
    const sq = Math.max(0, Math.min(1, (slip - 0.07) * 5)) * Math.min(c.speed / 25, 1) + c.lock * 0.8 + c.spin * 0.5;
    this.squeal.gain.setTargetAtTime(Math.min(sq, 1) * 0.16, t, 0.03);
    this.sFilter.frequency.setTargetAtTime(900 + slip * 2500 + c.speed * 4, t, 0.05);
    this.wind.gain.setTargetAtTime(Math.min(c.speed / 95, 1) ** 1.6 * 0.22, t, 0.1);
    this.wFilter.frequency.setTargetAtTime(400 + c.speed * 18, t, 0.1);
    this.rough.gain.setTargetAtTime(c.surface === 2 ? Math.min(c.speed / 40, 1) * 0.35 : 0, t, 0.05);
    this.rumbleGain.gain.setTargetAtTime(c.surface === 1 ? Math.min(c.speed / 50, 1) * 0.07 : 0, t, 0.03);
    this.rumble.frequency.setTargetAtTime(18 + c.speed * 0.9, t, 0.05);
    // A pop from the exhaust when the driver lifts at high revs.
    if (this.prevThrottle > 0.6 && c.throttle < 0.2 && c.rpm > 9000 && c.speed > 50) this.pop();
    this.prevThrottle = c.throttle;
  }

  tone(freq, dur, type = "sine", gain = 0.12, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  burst(dur, freq, gain, q = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  pop() { this.burst(0.09, 700 + Math.random() * 500, 0.35, 0.8); }

  event(e) {
    switch (e.kind) {
      case "lights": this.tone(660, 0.22, "square", 0.08); break;
      case "go": this.tone(990, 0.5, "square", 0.1); this.tone(1320, 0.4, "triangle", 0.06); break;
      case "jump": this.tone(180, 0.6, "sawtooth", 0.12); break;
      case "wall": this.burst(0.5, 160, Math.min(0.9, 0.2 + e.value / 40)); this.tone(70, 0.4, "sine", 0.3); break;
      case "cut": this.tone(240, 0.35, "square", 0.08); break;
      case "sector": this.tone(1175, 0.16, "sine", 0.1); break;
      case "lap": [880, 1109, 1319].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.1, i * 0.08)); break;
      case "best": [1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.4, "triangle", 0.09, 0.3 + i * 0.1)); break;
      case "finish": [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.6, "triangle", 0.12, i * 0.14)); break;
    }
  }
}

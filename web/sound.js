// Sound, all synthesised: the engine from a few oscillators whose pitch follows
// the revs, tyre squeal and wind from filtered noise, and short effects.
export const ENGINE_LAYERS = [2200, 4200, 6800]; // revs each loop is recorded at

// One loop of an engine at the given revs: eight exhaust pulses over two crankshaft
// turns with small differences in strength and timing, each a burst of damped rings
// (the pipe and the silencer) plus a puff of low-passed noise.
export function engineLoop(ctx, rpm) {
  const sr = ctx.sampleRate, len = Math.round(sr * 120 / rpm);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let seed = rpm; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rings = [[95, 1.0, 0.012], [185, 0.7, 0.009], [350, 0.38, 0.006], [700, 0.18, 0.004], [1300, 0.07, 0.003]];
  const order = [1.0, 0.82, 0.94, 0.78, 1.0, 0.86, 0.92, 0.8];
  for (let i = 0; i < 8; i++) {
    const at = (i / 8) * len + (rnd() - 0.5) * len * 0.006, amp = order[i] * (0.9 + rnd() * 0.2);
    const n = Math.min(Math.floor(sr * 0.05), len);
    let lp = 0;
    for (let k = 0; k < n; k++) {
      const t = k / sr; let v = 0;
      for (const [f, a, tau] of rings) v += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t);
      lp += ((rnd() * 2 - 1) - lp) * 0.18;                       // darker noise
      v += lp * 0.5 * Math.exp(-t / 0.004);
      d[(Math.floor(at) + k) % len] += v * amp;
    }
  }
  let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] = d[i] / peak * 0.9;
  return buf;
}

export class Sound {
  constructor() { this.ctx = null; this.muted = (() => { try { return localStorage.getItem("apex-gp-muted") === "1"; } catch { return false; } })(); this.prevThrottle = 0; }

  start() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);

    // Engine: three looped recordings synthesised once, one for low, mid and high revs.
    // Each one is a V8 firing order (eight uneven exhaust pulses per two turns) played
    // faster or slower with the revs, and the three are crossfaded. Pitch, the ring of
    // the exhaust and the burble all move together, which a stack of oscillators cannot do.
    this.engine = ctx.createGain(); this.engine.gain.value = 0;
    this.eFilter = ctx.createBiquadFilter(); this.eFilter.type = "lowpass"; this.eFilter.Q.value = 0.7;
    this.eFilter.connect(this.engine); this.engine.connect(this.master);
    this.layers = ENGINE_LAYERS.map(base => {
      const src = ctx.createBufferSource(); src.buffer = engineLoop(ctx, base); src.loop = true; src.start();
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(this.eFilter);
      return { src, g, base };
    });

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
    this.muted = m; try { localStorage.setItem("apex-gp-muted", m ? "1" : "0"); } catch { /* not saved */ }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // Called every frame with the car view. Silent when paused.
  update(c, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = 0.04;
    if (!active) { this.engine.gain.setTargetAtTime(0.0, t, 0.1); this.squeal.gain.setTargetAtTime(0, t, 0.05); this.wind.gain.setTargetAtTime(0, t, 0.1); this.rough.gain.setTargetAtTime(0, t, 0.1); this.rumbleGain.gain.setTargetAtTime(0, t, 0.1); return; }
    const load = 0.3 + 0.7 * c.throttle;
    const rpm = Math.max(c.rpm, 1000);
    for (const l of this.layers) {
      l.src.playbackRate.setTargetAtTime(rpm / l.base, t, k);
      // Each loop is loudest at its own revs and fades out one step either side.
      const i = ENGINE_LAYERS.indexOf(l.base), lo = ENGINE_LAYERS[i - 1] ?? l.base * 0.4, hi = ENGINE_LAYERS[i + 1] ?? l.base * 1.8;
      const w = rpm < l.base ? (rpm - lo) / (l.base - lo) : (hi - rpm) / (hi - l.base);
      l.g.gain.setTargetAtTime(i === 0 && rpm < l.base ? 1 : Math.max(0, Math.min(1, w)), t, k);
    }
    this.eFilter.frequency.setTargetAtTime(900 + load * 4200 + rpm * 0.25, t, k);
    this.engine.gain.setTargetAtTime(0.16 + 0.26 * load, t, k);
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
    if (this.prevThrottle > 0.6 && c.throttle < 0.2 && c.rpm > 4500 && c.speed > 30) this.pop();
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

  pop() { this.burst(0.07, 300 + Math.random() * 300, 0.25, 0.8); }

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

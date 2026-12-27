// Sound, all synthesised: the engine from looped recordings rendered in code (exhaust
// pulses in the car's firing order), tyres, wind and the road from filtered noise, and
// short effects. Nothing here needs a browser until Sound.start(), so the synthesis and
// the mixing rules are plain functions that scripts/sound-test.mjs checks in Node.
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

// Firing patterns: [position in the two crankshaft turns (0..1), exhaust bank].
const even = (n, banks) => Array.from({ length: n }, (_, i) => [i / n, banks === 2 ? i % 2 : 0]);
// A cross-plane V8 fires evenly overall but unevenly on each bank (two cylinders of one
// bank in a row, twice per cycle), which is where its burble comes from.
const CROSS_PLANE = [0, 1, 0, 0, 1, 0, 1, 1].map((bank, i) => [i / 8, bank]);

// What each car's engine sounds like. `redline` repeats RPMHigh from internal/sim (the
// test compares them); the rest is only sound.
//   fire, bank, detune  the firing pattern, how loud each exhaust bank is, and how far the
//                       second bank's pipe is tuned away from the first
//   pulse               the thump of each firing: strength of the firing frequency and its next three harmonics
//   edge, lump, lag     how steep the front of the pulse is, how much thump at half the firing
//                       frequency an uneven engine has, and how late the second bank arrives
//   ring, rings         the exhaust: how loud its resonances are, and [frequency Hz, strength, decay s] of each
//   puff, rough, jitter noise in each pulse, and how uneven the pulses are in strength and timing
//   bright, body        how far the note opens with load, and the fixed resonance of the car [Hz, dB, Q]
//   intake              induction roar [Hz, Q, level]
//   crackle, pop        how much it pops on the overrun, and the pitch of a pop
//   lope                idle wobble in rpm; limHz: how fast the limiter cuts; turbo: whistle level
// and, only where a car has them:
//   tick                valve gear: [pitch of the ticks, level], two for every firing
//   howl                resonance of the intake that follows the revs: [multiple of the firing frequency, Q, level]
//   gears               whine of the final drive: [Hz per m/s, level]
//   shift               upshift: [level during the cut, its length s, how hard the drive comes back]
//   blip                how far the revs overshoot on a downshift (share of the revs)
//   limit               how deep the limiter cuts, and how far the revs fall back with it (share of the revs)
//   road, wind          tyre roar and wind noise (without them: no roar, and the usual wind)
export const PROFILES = {
  // A cross-plane V8 with a sports exhaust: smooth, a mild burble.
  gt: {
    cyl: 8, fire: CROSS_PLANE, bank: [1, 0.9], detune: 1.04, idle: 900, redline: 7600,
    pulse: [0.5, 0.35, 0.2, 0.1], ring: 1.6, edge: 6, lump: 0.6, lag: 0.03,
    rings: [[88, 1.0, 0.013], [170, 0.75, 0.010], [330, 0.45, 0.007], [640, 0.24, 0.0045], [1250, 0.10, 0.003], [2300, 0.03, 0.002]],
    puff: 0.45, rough: 0.08, jitter: 0.004, bright: 5200, body: [240, 4, 1.2], intake: [650, 0.9, 2.0],
    crackle: 0.5, pop: 320, lope: 18, limHz: 13, turbo: 0, gain: 0.5,
  },
  // A turbocharged inline four: two even pulses per turn, muffled by the turbine, with a whistle.
  hatch: {
    cyl: 4, fire: even(4, 1), bank: [1, 1], detune: 1, idle: 850, redline: 7000,
    pulse: [0.55, 0.35, 0.15, 0.06], ring: 1.4, edge: 4, lump: 0, lag: 0,
    rings: [[80, 1.0, 0.012], [160, 0.8, 0.009], [300, 0.4, 0.006], [600, 0.18, 0.004], [1100, 0.06, 0.003]],
    puff: 0.4, rough: 0.06, jitter: 0.003, bright: 3800, body: [180, 3, 1.0], intake: [900, 1.2, 1.4],
    crackle: 0.25, pop: 420, lope: 14, limHz: 14, turbo: 1, gain: 0.46,
  },
  // A turbocharged inline four with a short rally exhaust: harder and rawer than the hatch, with
  // an anti-lag crackle on the overrun and a loud intake.
  rally: {
    cyl: 4, fire: even(4, 1), bank: [1, 1], detune: 1, idle: 1000, redline: 7400,
    pulse: [0.6, 0.4, 0.2, 0.09], ring: 1.8, edge: 6, lump: 0.2, lag: 0,
    rings: [[95, 1.0, 0.010], [190, 0.8, 0.008], [380, 0.5, 0.006], [760, 0.25, 0.004], [1500, 0.1, 0.003], [2800, 0.04, 0.002]],
    puff: 0.5, rough: 0.1, jitter: 0.005, bright: 4600, body: [210, 4, 1.0], intake: [1000, 1.1, 2.2],
    crackle: 1, pop: 460, lope: 16, limHz: 15, turbo: 1.4, gain: 0.5,
  },
  // A big cross-plane V8 with one bank much louder than the other: deep, lumpy, slow to die away.
  muscle: {
    cyl: 8, fire: CROSS_PLANE, bank: [1, 0.45], detune: 1.07, idle: 750, redline: 6600,
    pulse: [0.6, 0.4, 0.2, 0.09], ring: 2.0, edge: 8, lump: 2.0, lag: 0.04,
    rings: [[62, 1.0, 0.022], [118, 0.85, 0.016], [210, 0.5, 0.010], [390, 0.28, 0.006], [760, 0.12, 0.004], [1500, 0.04, 0.0025]],
    puff: 0.55, rough: 0.13, jitter: 0.007, bright: 4200, body: [130, 6, 1.1], intake: [450, 0.8, 2.2],
    crackle: 0.8, pop: 220, lope: 45, limHz: 10, turbo: 0, gain: 0.56,
  },
  // A flat six behind the rear axle: three pulses per turn, the banks a little unequal, which gives
  // the metallic rasp. Valve gear and induction are close to the ears, and the intake howls at the top.
  rear: {
    cyl: 6, fire: even(6, 2), bank: [1, 0.74], detune: 1.07, idle: 950, redline: 7800,
    pulse: [0.5, 0.5, 0.32, 0.16], ring: 1.6, edge: 8, lump: 1.0, lag: 0.06,
    rings: [[105, 0.7, 0.011], [215, 0.9, 0.008], [430, 0.7, 0.006], [860, 0.45, 0.004], [1650, 0.24, 0.0025], [2900, 0.09, 0.0016]],
    puff: 0.45, rough: 0.07, jitter: 0.003, bright: 6800, body: [480, 5, 1.5], intake: [1250, 1.3, 3.2],
    crackle: 0.6, pop: 420, lope: 20, limHz: 11, turbo: 0, gain: 0.46,
    tick: [3100, 0.5], howl: [2, 2.5, 0.75], gears: [15.5, 0.038], shift: [0.18, 0.045, 1.25], blip: 0.07, limit: [0.6, 0.03],
    road: 0.35, wind: 1,
  },
  // A flat-plane V8: each bank fires evenly, so it is clean, bright and screams at the top.
  super: {
    cyl: 8, fire: even(8, 2), bank: [1, 0.9], detune: 1.02, idle: 1100, redline: 8800,
    pulse: [0.35, 0.5, 0.3, 0.18], ring: 1.6, edge: 8, lump: 0.15, lag: 0.02,
    rings: [[120, 0.7, 0.007], [240, 0.8, 0.006], [470, 0.6, 0.0045], [900, 0.4, 0.003], [1700, 0.2, 0.002], [3100, 0.08, 0.0014]],
    puff: 0.35, rough: 0.05, jitter: 0.002, bright: 7500, body: [620, 5, 1.4], intake: [1500, 1.2, 3.0],
    crackle: 1, pop: 520, lope: 15, limHz: 17, turbo: 0, gain: 0.5,
  },
};
// The electric cars have no engine to loop: `motor` describes the voice that motorTargets()
// mixes from a few oscillators. The rest of the profile is only there so that the shared code
// has numbers to read.
//   top                 repeats TopSpeed from internal/sim (m/s, the test compares them)
//   whine, beat         pitch of the inverter tone standing still and at top speed, Hz, and how
//                       far apart its two halves are tuned, Hz
//   second, third       strength of its harmonics
//   hum                 the rotor: [Hz standing still, Hz per m/s, level]
//   growl               the sawtooth two octaves below the whine that swells with the throttle
//   crawl               warble for people on foot at walking pace: [Hz, Hz per m/s, level]
//   thump, scrub        the launch: a swell of the hum, and the tyres working under hard acceleration
export const ELECTRIC = {
  // Heavy: a deep note, a lot of tyre, and a launch that is felt.
  ev: { ...PROFILES.gt, electric: true, road: 1.3, wind: 1.35, motor: {
    top: 88, whine: [360, 3500], beat: 2.5, second: 0.3, third: 0.1, hum: [44, 1.5, 0.1], growl: 0.1,
    crawl: [196, 9, 0.05], thump: 0.32, scrub: 0.45, level: 1 } },
  // Sporty: higher, with more harmonics, a faster beat and less road.
  evgt: { ...PROFILES.gt, electric: true, road: 1, wind: 1.3, motor: {
    top: 74, whine: [470, 4300], beat: 4, second: 0.45, third: 0.22, hum: [62, 2.1, 0.06], growl: 0.075,
    crawl: [294, 14, 0.045], thump: 0.12, scrub: 0.3, level: 1.1 } },
};
export const profileFor = id => ELECTRIC[id] || PROFILES[id] || PROFILES.gt;

// The revs each loop of a car is recorded at: four, evenly spaced in pitch from just
// above idle to just under the limiter, so no loop is ever played far from its own speed.
export function layerRevs(p) {
  const lo = p.idle * 1.15, hi = p.redline * 0.9;
  return [0, 1, 2, 3].map(i => Math.round(lo * (hi / lo) ** (i / 3)));
}
export const ENGINE_LAYERS = layerRevs(PROFILES.gt);

// How loud each loop is at these revs: loudest at its own, fading to the next one either
// side (in pitch, not in rpm). The weights always add up to one.
export function layerWeights(revs, rpm) {
  const x = Math.log(rpm), at = revs.map(Math.log), last = revs.length - 1;
  return at.map((c, i) => x <= c ? (i === 0 ? 1 : clamp((x - at[i - 1]) / (c - at[i - 1]))) : (i === last ? 1 : clamp((at[i + 1] - x) / (at[i + 1] - c))));
}

// A loop of the engine at the given revs: a whole number of engine cycles (two crankshaft
// turns each, about half a second in all, so that no two cycles are quite alike), each
// cylinder an exhaust pulse of damped rings (the pipe and the silencer) plus a puff of noise.
// load 1 is the engine pulling: sharp, bright pulses. load 0 is the overrun: soft and dark,
// with weaker and more irregular pulses.
export function engineLoop(ctx, rpm, profile = PROFILES.gt, load = 1) {
  const p = profile, sr = ctx.sampleRate, soft = 1 - load;
  const cycles = Math.max(2, Math.round(0.45 * rpm / 120));
  const len = Math.round(sr * 120 / rpm * cycles), cyc = len / cycles;
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const lcg = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const rnd = lcg(Math.round(rpm) * 31 + p.cyl * 977 + (load > 0.5 ? 7 : 3));
  // Each cylinder is a little stronger or weaker than its neighbours, the same in every loop
  // of the car, so that the loops stay alike when they are crossfaded.
  const cylRnd = lcg(p.cyl * 7919 + p.redline), cylGain = p.fire.map(() => 1 - p.rough * cylRnd());
  // One pulse per exhaust bank, rendered once and added in for every firing. The gas leaving
  // the cylinder is a thump as long as the gap to the next firing, so its pitch rises with the
  // revs; the pipes it rings are fixed, and those below the firing frequency are barely excited.
  const fire = rpm / 60 * p.cyl / 2;
  // [frequency, strength pulling, strength coasting, decay]: off the throttle the upper parts go first.
  const blow = p.pulse.map((a, i) => [fire * [1, 2, 3, 4.2][i], a, a / (i + 1) ** 1.5, (0.9 - 0.15 * i) / fire]);
  // Uneven engines also thump below the firing frequency: at a half of it when two unequal banks
  // take turns, at a quarter and three quarters with a cross-plane crank. An even engine cancels these.
  for (const [at, a] of [[0.25, 1], [0.5, 1], [0.75, 0.8], [1.5, 0.6]]) blow.push([fire * at, p.lump * a, p.lump * a * 0.3, 1.1 / fire]);
  const rings = p.rings.map(([f, a, tau]) => { const v = a * p.ring * Math.min(1, (f / (0.7 * fire)) ** 2); return [f, v, v * 0.8 * Math.min(1, 150 / f), tau]; });
  const lag = [0, Math.round(p.lag * sr / fire)];   // the second bank's pipe is longer
  const n = Math.min(Math.floor(sr * 0.09), len);
  const pulse = [1, p.detune].map(det => {
    const tpl = new Float32Array(n);
    for (const [f, on, off, tau] of [...blow, ...rings.map(([f, ...rest]) => [f * det, ...rest])]) {
      const amp = on * load + off * soft, w = 2 * Math.PI * f / sr;
      for (let k = 0; k < n; k++) tpl[k] += amp * Math.exp(-k / (sr * tau)) * Math.sin(w * k);
    }
    // The front of the pulse is steep, which is what makes the note rasp instead of hum.
    for (let k = 0; k < n; k++) tpl[k] += p.edge * load * (1 - Math.exp(-k / (sr * 0.0002))) * Math.exp(-k * fire / (sr * 0.15));
    for (let k = 0; k < n; k++) tpl[k] *= 1 - soft * Math.exp(-k / (sr * Math.min(0.0025, 0.25 / fire)));   // a soft start off the throttle
    return tpl;
  });
  const m = Math.min(Math.floor(sr * 0.014), len), hiss = 0.12 + 0.3 * load, puff = p.puff * (0.4 + 0.6 * load);
  for (let c = 0; c < cycles; c++) {
    p.fire.forEach(([angle, bank], j) => {
      const at = (c + angle) * cyc + (rnd() - 0.5) * cyc * p.jitter * (1 + soft);
      const amp = p.bank[bank] * cylGain[j] * (1 - p.rough * (1 + 2 * soft) * rnd());
      const at0 = (((Math.round(at) + lag[bank]) % len) + len) % len, tpl = pulse[bank];
      for (let k = 0; k < n; k++) d[(at0 + k) % len] += tpl[k] * amp;
      let lp = 0;
      for (let k = 0; k < m; k++) {
        lp += ((rnd() * 2 - 1) - lp) * hiss;
        d[(at0 + k) % len] += lp * puff * amp * Math.exp(-k / (sr * 0.0035));
      }
    });
  }
  // Valve gear: a quiet metallic tick at every firing and halfway between, in step with the level of the loop.
  if (p.tick) {
    const [f, a] = p.tick, w = 2 * Math.PI * f / sr, ticks = 2 * p.cyl * cycles, level = Math.sqrt(d.reduce((sum, v) => sum + v * v, 0) / len);
    for (let i = 0; i < ticks; i++) {
      const at = Math.round((i + 0.3) * len / ticks), amp = level * a * (0.4 + 0.6 * load) * (0.6 + 0.4 * rnd());
      for (let k = 0; k < sr * 0.004; k++) d[(at + k) % len] += amp * Math.sin(w * k) * Math.exp(-k / (sr * 0.0008));
    }
  }
  // No offset, the same loudness for every loop, and never near full scale.
  let mean = 0; for (let i = 0; i < len; i++) mean += d[i]; mean /= len;
  let sq = 0, peak = 0;
  for (let i = 0; i < len; i++) { d[i] -= mean; sq += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
  const scale = Math.min(0.22 / Math.sqrt(sq / len), 0.9 / peak);
  for (let i = 0; i < len; i++) d[i] *= scale;
  return buf;
}

// The revs to sound. The game holds the revs high while the car stands (ready to launch);
// a standing engine idles instead, wobbling a little, and answers the throttle.
export function soundRevs(p, c, t) {
  if (c.reverse) return Math.max(c.rpm, p.idle);
  const stand = clamp(1 - c.speed / 4);
  const rpm = c.rpm + (p.idle + c.throttle * (c.rpm - p.idle) - c.rpm) * stand;
  const calm = clamp(1 - (rpm - p.idle) / (p.idle * 0.8)) * (1 - c.throttle);
  return Math.max(rpm + p.lope * calm * (Math.sin(t * 4.4) + 0.5 * Math.sin(t * 11.9 + 1)), p.idle * 0.8);
}

// The engine mix at these revs and this throttle: how loud the pulling and the coasting
// loops are, where the low-pass sits, how hard the note is driven, and the induction roar.
export function engineTargets(p, rpm, throttle) {
  const load = clamp(throttle), frac = clamp((rpm - p.idle) / (p.redline - p.idle));
  return {
    weights: layerWeights(layerRevs(p), rpm),
    on: load ** 0.6, off: (1 - load) ** 1.2,
    cutoff: Math.min(p.bright * (0.3 + 0.7 * load) + rpm * (0.3 + 0.55 * load), 14000),
    drive: 0.9 + 0.7 * load,
    gain: p.gain * (0.45 + 0.55 * load) * (0.72 + 0.28 * frac),
    intake: p.intake[2] * load ** 1.5 * (0.2 + 0.8 * frac),
    howl: p.howl ? p.howl[2] * load ** 1.5 * frac ** 2 : 0,
    howlFreq: p.howl ? p.howl[0] * rpm / 60 * p.cyl / 2 : 800,
    frac,
  };
}

// The voice of an electric car. The inverter whine rises with the road speed alone; its level and
// the growl under it follow the throttle. Off the throttle the motors turn into generators: the
// growl goes, the whine drops to a trace (a little more on the brakes) and the hum is left.
// The harmonics fade towards the top, where they would only be shrill.
export function motorTargets(m, c) {
  const v = c.reverse ? Math.min(c.speed, 12) : c.speed, x = clamp(v / m.top, 0, 1.1);
  const pull = clamp(c.throttle), roll = clamp(v / 14), regen = (1 - pull) * clamp((v - 2) / 10);
  // The rotors lag behind the field under power and run ahead of it on the overrun: a hint of pitch.
  const whineFreq = m.whine[0] + (m.whine[1] - m.whine[0]) * x * (1 + 0.012 * (pull - regen));
  return {
    whineFreq, beat: m.beat * (1 + x),
    whine: m.level * (0.055 * pull * (0.15 + 0.85 * roll) + regen * (0.007 + 0.007 * clamp(c.brake))) * (1 - 0.45 * x),
    second: m.second * (1 - 0.45 * x), third: m.third * (1 - 0.7 * x),
    growlFreq: whineFreq / 4, growlCut: whineFreq * (0.4 + 0.9 * pull),
    growl: m.level * m.growl * pull ** 1.5 * (0.25 + 0.75 * roll) * (1 - 0.4 * x),
    humFreq: m.hum[0] + m.hum[1] * v, hum: m.hum[2] * (0.25 + 0.35 * roll + 0.4 * pull),
    crawlFreq: (m.crawl[0] + m.crawl[1] * v) * (c.reverse ? 0.75 : 1), crawl: m.crawl[2] * clamp(v / 1.5) * clamp((9 - v) / 4),
  };
}

// Tyre roar, wind, and the tyres working under hard acceleration (`scrub`), all from the speed.
export function roadTargets(p, c) {
  const v = c.speed, push = p.motor && !c.reverse ? clamp(((c.accX || 0) - 4) / 8) * clamp(c.throttle) * clamp(v / 2) * clamp((40 - v) / 25) : 0;
  return {
    road: c.surface === 2 ? 0 : (p.road || 0) * clamp(v / 80, 0, 1.2) * 0.6, roadFreq: 220 + v * 7,
    wind: Math.min(v / 95, 1) ** 1.6 * 0.22 * (p.wind || 1), windFreq: 400 + v * 18,
    scrub: push * (p.motor ? p.motor.scrub : 0),
  };
}

// Tyre noise from the car view. The squeal follows the slip of the tyres and the angle the
// car is drifting at, and drops in pitch as the slide grows; the growl is the rear tyres
// sliding under power. Grass is nearly silent: there is nothing to squeal on.
export function tyreTargets(c) {
  const speed = c.speed, slip = Math.max(Math.abs(c.slipF), Math.abs(c.slipR));
  const drift = speed > 4 ? Math.abs(Math.atan2(c.vy || 0, Math.abs(c.vx) || speed)) : 0;
  const hard = c.surface === 2 ? 0.12 : 1;
  const side = clamp((slip - 0.07) * 5) * Math.min(speed / 25, 1);
  const angle = clamp((drift - 0.05) * 3.5) * Math.min(speed / 18, 1);
  const rear = clamp((Math.abs(c.slipR) - 0.09) * 4);
  return {
    drift,
    squeal: Math.min(1, side * 0.8 + angle * 0.6 + c.lock * 0.8 + c.spin * 0.4) * hard,
    pitch: clamp(1250 + speed * 5 + slip * 900 - drift * 1400 - c.lock * 350, 550, 2200),
    growl: Math.min(1, rear * (0.3 + 0.7 * c.throttle) + c.spin * 0.6 + angle * 0.4 * c.throttle) * Math.min(speed / 12, 1) * hard,
    growlFreq: 150 + speed * 2.2 + c.spin * 60,
  };
}

export class Sound {
  constructor() {
    this.ctx = null; this.muted = (() => { try { return localStorage.getItem("apex-gp-muted") === "1"; } catch { return false; } })();
    this.carId = "gt"; this.profile = PROFILES.gt; this.loops = new Map(); this.layers = [];
    this.prevThrottle = 0; this.prevGear = null; this.blipUntil = 0; this.crackle = 0; this.boost = 0; this.lastT = null; this.revs = PROFILES.gt.idle;
    this.nextPop = 0; this.launch = 0; this.armed = true; this.pulled = null;
  }

  // Starts the sound on the first touch or key. A given context (an offline one, to render
  // the sound to a buffer and measure it) is used instead of the speakers.
  start(given) {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    const ctx = given && given.createGain ? given : AC ? new AC() : null;
    if (!ctx) return;
    this.ctx = ctx;
    const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, freq, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
    const osc = (type, freq) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.start(); return o; };
    const chain = (...nodes) => { for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); return nodes[nodes.length - 1]; };
    // Everything meets in `master`, is evened out by a compressor, and passes a soft clipper
    // that is a straight line up to 0.7 and never lets anything past 0.88.
    this.master = gain(this.muted ? 0 : 0.8);
    const guard = ctx.createWaveShaper(), knee = new Float32Array(513);
    for (let i = 0; i < 513; i++) { const x = i / 256 - 1, a = Math.abs(x); knee[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.18 * Math.tanh((a - 0.7) / 0.18)); }
    guard.curve = knee;
    chain(this.master, ctx.createDynamicsCompressor(), gain(0.8), guard, ctx.destination);

    // Noise for the induction, the tyres, the wind and the road.
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let mean = 0;
    for (let i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; mean += d[i] / d.length; }
    for (let i = 0; i < d.length; i++) d[i] -= mean;   // no offset to be heard as a thump when a gain opens
    this.noiseBuf = buf;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 1.9); return s; };

    // Engine. The loops of the chosen car (see setCar) are mixed into `pre`, driven into a
    // soft clipper for grit under load, low-passed (the note opens with the throttle), given
    // the fixed resonance of the car's exhaust, and then cut by the gear change and the limiter.
    this.pre = gain(1);
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 1.6) / Math.tanh(1.6);
    shaper.curve = curve;
    this.eFilter = filter("lowpass", 2000);
    this.body = filter("peaking", 240, 1.2);
    this.shift = gain(1); this.cut = gain(1); this.engine = gain(0);
    chain(this.pre, shaper, this.eFilter, this.body, filter("highpass", 35), this.shift, this.cut, this.engine, this.master);
    // Induction roar: noise that breathes with the engine's own pulses.
    this.iFilter = filter("bandpass", 700, 0.9);
    const breath = gain(0.3); this.intake = gain(0);
    chain(noise(), this.iFilter, breath, this.intake, this.shift);
    chain(this.eFilter, gain(2.5), breath.gain);
    // The howl: the band around a harmonic of the firing frequency, overdriven on its own.
    this.hFilter = filter("bandpass", 800, 2.5); this.howl = gain(0);
    const bite = ctx.createWaveShaper(); bite.curve = curve;
    chain(this.pre, this.hFilter, gain(3), bite, this.howl, this.shift);
    // The limiter: a slow square wave, rounded off, that cuts the engine while `limDepth` is open.
    this.limOsc = osc("square", 13); this.limDepth = gain(0);
    chain(this.limOsc, filter("lowpass", 90), this.limDepth, this.cut.gain);
    // Turbo whistle and its breath, and the whine of the gears (reverse and final drive).
    this.turbo = gain(0); this.whistle = osc("sine", 4000); this.tFilter = filter("bandpass", 4000, 4);
    chain(this.whistle, this.turbo, this.master); chain(noise(), this.tFilter, gain(3), this.turbo);
    this.whine = gain(0); this.whineOsc = osc("triangle", 400);
    chain(this.whineOsc, this.whine, this.master);

    // Tyres: a squeal of two narrow bands a fifth apart, and a low growl with a flutter in it.
    this.squeal = gain(0);
    this.sFilter = filter("bandpass", 1000, 12); this.sFilter2 = filter("bandpass", 1500, 8);
    chain(noise(), this.sFilter, gain(2.5), this.squeal, this.master); chain(noise(), this.sFilter2, gain(1.25), this.squeal);
    this.growl = gain(0); this.gFilter = filter("bandpass", 220, 1.5);
    const tremble = gain(1);
    chain(noise(), this.gFilter, gain(2.5), tremble, this.growl, this.master); chain(osc("sine", 37), gain(0.55), tremble.gain);
    this.wind = gain(0); this.wFilter = filter("lowpass", 600);
    chain(noise(), this.wFilter, this.wind, this.master);
    this.road = gain(0); this.roadFilter = filter("lowpass", 250);
    const roar = noise(), tread = filter("bandpass", 850, 0.8);
    chain(roar, this.roadFilter, this.road, this.master); chain(roar, tread, gain(0.45), this.road);
    this.rough = gain(0);
    this.rain = gain(0); this.rainFilter = filter("bandpass", 5200, 0.5);
    chain(noise(), this.rainFilter, this.rain, this.master);
    chain(noise(), filter("lowpass", 300), this.rough, this.master);
    this.rumble = osc("square", 18); this.rumbleGain = gain(0);
    chain(this.rumble, this.rumbleGain, this.master);
    // The electric motor (see motorTargets). Each voice is a few oscillators into one gain.
    const voice = (level, ...oscs) => { for (const [o, g] of oscs) chain(o, g, level); return chain(level, this.motor); };
    this.motor = gain(1); this.motor.connect(this.master);
    this.humOsc = osc("sine", 50); this.humOsc2 = osc("triangle", 100); this.hum = gain(0);
    voice(this.hum, [this.humOsc, gain(1)], [this.humOsc2, gain(0.4)]);
    this.invOsc = osc("sine", 400); this.invOsc2 = osc("triangle", 403); this.invOsc3 = osc("sine", 800); this.invOsc4 = osc("sine", 1200);
    this.second = gain(0.3); this.third = gain(0.1); this.inverter = gain(0);
    voice(this.inverter, [this.invOsc, gain(1)], [this.invOsc2, gain(0.6)], [this.invOsc3, this.second], [this.invOsc4, this.third]);
    this.growlOsc = osc("sawtooth", 100); this.growlOsc2 = osc("sawtooth", 101); this.growlFilter = filter("lowpass", 300, 3); this.mGrowl = gain(0);
    chain(this.growlOsc, this.growlFilter); chain(this.growlOsc2, this.growlFilter);
    voice(this.mGrowl, [this.growlFilter, gain(1)]);
    this.crawlOsc = osc("sine", 200); this.crawlOsc2 = osc("triangle", 300); this.crawl = gain(0);
    const sway = gain(0.65); chain(osc("sine", 3.2), gain(0.35), sway.gain);
    chain(sway, this.crawl); chain(this.crawlOsc, sway); chain(this.crawlOsc2, gain(0.5), sway); chain(this.crawl, this.motor);
    this.quiet = [this.rain, this.hum, this.inverter, this.mGrowl, this.crawl, this.engine, this.intake, this.howl, this.limDepth, this.turbo, this.whine, this.squeal, this.growl, this.wind, this.road, this.rough, this.rumbleGain];
    this.mountEngine();
  }

  // Chooses the car whose engine is heard. Unknown ids sound like the first car.
  setCar(id) {
    if (id === this.carId && (this.layers.length || !this.ctx)) return;
    this.carId = id; this.profile = profileFor(id);
    this.boost = 0; this.crackle = 0; this.prevGear = null; this.launch = 0; this.pulled = null;
    if (this.ctx) this.mountEngine();
  }

  // Swaps in the loops of the current car, rendering them the first time the car is chosen.
  // Every loop starts at the same instant and is always played at the same engine speed, so
  // their pulses stay in step and a crossfade morphs the note instead of doubling it.
  mountEngine() {
    const ctx = this.ctx, p = this.profile, t = ctx.currentTime;
    const oldLayers = this.layers;
    if (p.electric) this.layers = [];
    for (const l of oldLayers) for (const v of [l.on, l.off]) { v.g.gain.setTargetAtTime(0, t, 0.01); v.src.stop(t + 0.1); setTimeout(() => v.g.disconnect(), 300); }
    if (p.electric) return;
    if (!this.loops.has(this.carId)) this.loops.set(this.carId, layerRevs(p).map(base => ({ base, on: engineLoop(ctx, base, p, 1), off: engineLoop(ctx, base, p, 0) })));
    const voice = (buffer, base) => {
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.playbackRate.value = this.revs / base; src.start(t + 0.02);
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(this.pre);
      return { src, g };
    };
    this.layers = this.loops.get(this.carId).map(l => ({ base: l.base, on: voice(l.on, l.base), off: voice(l.off, l.base) }));
    this.body.frequency.value = p.body[0]; this.body.gain.value = p.body[1]; this.body.Q.value = p.body[2];
    this.iFilter.Q.value = p.intake[1]; this.limOsc.frequency.value = p.limHz;
    if (p.howl) this.hFilter.Q.value = p.howl[1];
  }

  // Rain on the body and the road: a steady hiss of filtered noise.
  setRain(on) { this.rainOn = on; }

  setMuted(m) {
    this.muted = m; try { localStorage.setItem("apex-gp-muted", m ? "1" : "0"); } catch { /* not saved */ }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // Called every frame with the car view. Silent when paused.
  update(c, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, p = this.profile;
    const dt = clamp(t - (this.lastT ?? t), 0, 0.1); this.lastT = t;
    if (active) this.rain.gain.setTargetAtTime(this.rainOn ? 0.07 : 0, t, 0.4);
    if (!active) {
      for (const g of this.quiet) g.gain.setTargetAtTime(0, t, 0.08);
      this.cut.gain.setTargetAtTime(1, t, 0.02);
      this.prevGear = null; this.prevThrottle = 0; this.crackle = 0; this.launch = 0; this.armed = true; this.pulled = null;
      return;
    }

    if (p.electric) this.updateMotor(c, t, dt); else this.updateEngine(c, t, dt);
    this.updateRoad(c, t);
    this.prevThrottle = c.throttle;
  }

  updateEngine(c, t, dt) {
    const p = this.profile;
    for (const g of [this.hum, this.inverter, this.mGrowl, this.crawl]) g.gain.setTargetAtTime(0, t, 0.05);

    // A gear change: going up under power the drive is cut for a moment and the exhaust pops
    // (a turbo car breathes out instead); going down the revs are blipped to meet the lower gear.
    if (this.prevGear !== null && c.gear !== this.prevGear && !c.reverse && c.speed > 3) {
      if (c.gear > this.prevGear && c.throttle > 0.5) {
        const g = this.shift.gain, [low, hold, back] = p.shift || [0.3, 0.06, 1];
        g.cancelScheduledValues(t); g.setTargetAtTime(low, t, 0.008); g.setTargetAtTime(back, t + hold, back > 1 ? 0.012 : 0.025);
        if (back > 1) g.setTargetAtTime(1, t + hold + 0.04, 0.05);
        if (p.turbo) this.flutter(0.5); else if (Math.random() < p.crackle + 0.3) this.pop(0.05);
      } else if (c.gear < this.prevGear) {
        this.blipUntil = t + 0.14;
        if (p.blip) { this.crackle = Math.max(this.crackle, 0.35); this.nextPop = t + 0.16; }
      }
    }
    this.prevGear = c.reverse ? null : c.gear;

    // On the limiter the engine cuts in and out, and the revs fall back a little each time.
    const blip = t < this.blipUntil, [cut, fall] = p.limit || [0.42, 0];
    const lim = !c.reverse && c.rpm >= p.redline * 0.992 && c.throttle > 0.5 ? cut : 0;
    const rpm = this.revs = soundRevs(p, c, t) * (1 + (blip ? p.blip || 0 : 0)) * (1 - (lim ? fall * (0.5 + 0.5 * Math.sin(2 * Math.PI * p.limHz * t)) : 0));
    const e = engineTargets(p, rpm, blip ? Math.max(c.throttle, 0.8) : c.throttle);
    const k = c.throttle >= this.prevThrottle ? 0.03 : 0.06;   // the note closes more slowly than it opens
    this.layers.forEach((l, i) => {
      l.on.src.playbackRate.setTargetAtTime(rpm / l.base, t, 0.04); l.off.src.playbackRate.setTargetAtTime(rpm / l.base, t, 0.04);
      l.on.g.gain.setTargetAtTime(e.weights[i] * e.on, t, k); l.off.g.gain.setTargetAtTime(e.weights[i] * e.off, t, k);
    });
    this.pre.gain.setTargetAtTime(e.drive, t, k);
    this.eFilter.frequency.setTargetAtTime(e.cutoff, t, k);
    this.engine.gain.setTargetAtTime(e.gain, t, k);
    this.intake.gain.setTargetAtTime(e.intake, t, k);
    this.howl.gain.setTargetAtTime(e.howl, t, k); this.hFilter.frequency.setTargetAtTime(e.howlFreq, t, 0.04);
    this.iFilter.frequency.setTargetAtTime(p.intake[0] * (0.7 + 0.6 * e.frac), t, 0.05);
    this.limDepth.gain.setTargetAtTime(lim, t, 0.02); this.cut.gain.setTargetAtTime(1 - lim, t, 0.02);

    // Boost builds with the throttle and the revs, and is let go with a flutter on the lift.
    const want = c.throttle * clamp((rpm - p.idle * 2.2) / (p.redline * 0.35));
    this.boost += (want - this.boost) * (1 - Math.exp(-dt / (want > this.boost ? 0.3 : 0.1)));
    // The game eases the pedal over several frames, so a lift is a fall from 0.6 to 0.2 within 0.3 s.
    if (c.throttle > 0.6) this.pulled = t;
    const lifted = c.throttle < 0.2 && this.pulled !== null && t - this.pulled < 0.3;
    if (c.throttle < 0.2) this.pulled = null;
    if (p.turbo && lifted && this.boost > 0.45) this.flutter(1);
    this.turbo.gain.setTargetAtTime(p.turbo * this.boost ** 2 * 0.035, t, 0.05);
    const whistle = 3000 + this.boost * 5000 + e.frac * 1500;
    this.whistle.frequency.setTargetAtTime(whistle, t, 0.05); this.tFilter.frequency.setTargetAtTime(whistle, t, 0.05);
    // Reverse is cut straight and sings; the final drive is only heard well above town speed, and
    // most when it carries torque one way or the other.
    const [perMs, level] = p.gears || [0, 0], torque = 0.5 + 0.5 * Math.max(c.throttle, c.brake || 0);
    this.whine.gain.setTargetAtTime(c.reverse ? Math.min(c.speed / 4, 1) * 0.03 : level * torque * clamp(c.speed / 60) ** 0.8, t, 0.05);
    this.whineOsc.frequency.setTargetAtTime(c.reverse ? 260 + c.speed * 95 : 120 + c.speed * perMs, t, 0.05);

    // A pop from the exhaust when the driver lifts at high revs, then a crackle that dies away
    // within a second or so and stops as soon as the throttle is opened again. The cracks come
    // in clusters with gaps between them, not as a steady rattle.
    if (lifted && e.frac > 0.5 && c.speed > 20) { this.crackle = 1; this.nextPop = t + 0.08; this.pop(); }
    if (c.throttle > 0.3) this.crackle = 0; else this.crackle *= Math.exp(-dt / 0.55);
    if (this.crackle > 0.1 && t >= this.nextPop) {
      this.burst(0.06, p.pop * (1.5 + Math.random() * 2.5), p.crackle * (0.9 + 1.4 * Math.random()) * this.crackle ** 0.5, 1.2);
      this.nextPop = t + (Math.random() < 0.6 ? 0.03 + 0.04 * Math.random() : 0.14 + 0.2 * Math.random()) / (0.5 + p.crackle);
    }
  }

  updateMotor(c, t, dt) {
    const m = this.profile.motor, e = motorTargets(m, c), k = c.throttle >= this.prevThrottle ? 0.05 : 0.09;
    for (const g of [this.engine, this.intake, this.howl, this.limDepth, this.turbo, this.whine]) g.gain.setTargetAtTime(0, t, 0.05);
    // Pulling away hard from a standstill swells the hum for a moment.
    if (c.speed < 1 && c.throttle < 0.3) this.armed = true;
    if (this.armed && c.speed > 0.2 && c.throttle > 0.6 && !c.reverse) { this.armed = false; this.launch = c.speed < 6 ? 1 : 0; }
    this.launch *= Math.exp(-dt / 0.45);
    this.hum.gain.setTargetAtTime(e.hum + m.thump * this.launch * clamp(c.throttle), t, 0.05);
    this.humOsc.frequency.setTargetAtTime(e.humFreq, t, 0.05); this.humOsc2.frequency.setTargetAtTime(e.humFreq * 2, t, 0.05);
    this.inverter.gain.setTargetAtTime(e.whine, t, k);
    this.second.gain.setTargetAtTime(e.second, t, k); this.third.gain.setTargetAtTime(e.third, t, k);
    this.invOsc.frequency.setTargetAtTime(e.whineFreq, t, 0.05); this.invOsc2.frequency.setTargetAtTime(e.whineFreq + e.beat, t, 0.05);
    this.invOsc3.frequency.setTargetAtTime(e.whineFreq * 2, t, 0.05); this.invOsc4.frequency.setTargetAtTime(e.whineFreq * 3, t, 0.05);
    this.mGrowl.gain.setTargetAtTime(e.growl, t, k); this.growlFilter.frequency.setTargetAtTime(e.growlCut, t, k);
    this.growlOsc.frequency.setTargetAtTime(e.growlFreq, t, 0.05); this.growlOsc2.frequency.setTargetAtTime(e.growlFreq + e.beat / 2, t, 0.05);
    this.crawl.gain.setTargetAtTime(e.crawl, t, 0.1);
    this.crawlOsc.frequency.setTargetAtTime(e.crawlFreq, t, 0.05); this.crawlOsc2.frequency.setTargetAtTime(e.crawlFreq * 1.5, t, 0.05);
  }

  updateRoad(c, t) {
    const road = roadTargets(this.profile, c);
    const tyre = tyreTargets(c);
    this.squeal.gain.setTargetAtTime(tyre.squeal, t, 0.03);
    this.sFilter.frequency.setTargetAtTime(tyre.pitch, t, 0.05); this.sFilter2.frequency.setTargetAtTime(tyre.pitch * 1.52, t, 0.05);
    this.growl.gain.setTargetAtTime(Math.min(1, tyre.growl + road.scrub), t, 0.04);
    this.gFilter.frequency.setTargetAtTime(tyre.growlFreq, t, 0.05);
    this.wind.gain.setTargetAtTime(road.wind, t, 0.1); this.wFilter.frequency.setTargetAtTime(road.windFreq, t, 0.1);
    this.road.gain.setTargetAtTime(road.road, t, 0.1); this.roadFilter.frequency.setTargetAtTime(road.roadFreq, t, 0.1);
    this.rough.gain.setTargetAtTime(c.surface === 2 ? Math.min(c.speed / 40, 1) * 0.35 : 0, t, 0.05);
    this.rumbleGain.gain.setTargetAtTime(c.surface === 1 ? Math.min(c.speed / 50, 1) * 0.07 : 0, t, 0.03);
    this.rumble.frequency.setTargetAtTime(18 + c.speed * 0.9, t, 0.05);
  }

  tone(freq, dur, type = "sine", gain = 0.12, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  burst(dur, freq, gain, q = 1, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  pop(delay = 0) { this.burst(0.07, this.profile.pop * (0.8 + Math.random() * 0.6), 0.8, 0.8, delay); }

  // The turbo letting its pressure go: a hiss chopped into quick, slowing beats.
  flutter(level) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, shape = new Float32Array(64);
    for (let i = 0; i < 64; i++) { const x = i / 63; shape[i] = level * 0.09 * (1 - x) ** 1.5 * (0.3 + 0.7 * Math.abs(Math.sin(Math.PI * 8 * x ** 0.8))); }
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2200; f.Q.value = 1.5;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueCurveAtTime(shape, t, 0.32);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + 0.36);
  }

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

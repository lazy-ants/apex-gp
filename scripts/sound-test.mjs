// Checks the synthesised sound without a browser. For every car's engine profile the
// loops must be finite, free of offset and clipping, loop without a click, and carry
// their energy at the engine's firing frequency (rpm / 60 * cylinders / 2 Hz) with a rich
// set of harmonics above it; the note must brighten with revs and with load; and the cars
// must differ in the ways their engines do. The mixing rules (which loop is heard, how the
// note opens, the idle, the tyres) are plain functions and are checked here too.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ELECTRIC, ENGINE_LAYERS, PROFILES, Sound, engineLoop, engineTargets, layerRevs, layerWeights, profileFor, soundRevs, tyreTargets } from "../web/sound.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sr = 44100;
const ctx = { sampleRate: sr, createBuffer: (ch, len, rate) => { const data = new Float32Array(len); return { length: len, sampleRate: rate, getChannelData: () => data }; } };

// Magnitude of the signal at a whole number of periods per loop (one bin of a Fourier transform).
const bin = (d, periods) => { let re = 0, im = 0; const w = 2 * Math.PI * periods / d.length; for (let i = 0; i < d.length; i++) { re += d[i] * Math.cos(w * i); im += d[i] * Math.sin(w * i); } return Math.hypot(re, im) * 2 / d.length; };

// What one loop measures: its level, and the strength of every harmonic of the engine cycle up to 9 kHz.
function measure(p, rpm, load) {
  const buf = engineLoop(ctx, rpm, p, load), d = buf.getChannelData(0), len = d.length;
  const cycles = Math.round(len / (sr * 120 / rpm)), cycleHz = sr * cycles / len;
  let peak = 0, sum = 0, sq = 0, step = 0;
  for (let i = 0; i < len; i++) {
    assert.ok(Number.isFinite(d[i]));
    peak = Math.max(peak, Math.abs(d[i])); sum += d[i]; sq += d[i] * d[i];
    if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
  }
  const orders = [0];
  for (let h = 1; h * cycleHz < 9000; h++) orders.push(bin(d, h * cycles));
  let num = 0, den = 0;
  orders.forEach((a, h) => { num += h * cycleHz * a * a; den += a * a; });
  return { buf, d, len, cycles, cycleHz, peak, mean: sum / len, rms: Math.sqrt(sq / len), step, seam: Math.abs(d[0] - d[len - 1]), orders, centroid: num / den };
}
const power = (orders, from, to, every = 1) => { let s = 0; for (let h = from; h <= to && h < orders.length; h += every) s += orders[h] ** 2; return s; };

assert.deepEqual(Object.keys(PROFILES).sort(), ["gt", "hatch", "muscle", "rear", "super"], "one profile per car in the menu");
assert.equal(profileFor("no such car"), PROFILES.gt, "an unknown car sounds like the first one");
assert.deepEqual(ENGINE_LAYERS, layerRevs(PROFILES.gt));

// The limiter of each profile is the one the simulation uses.
{
  const go = ["car.go", "cars.go"].map(f => readFileSync(join(root, "internal", "sim", f), "utf8")).join("\n");
  for (const [id, p] of Object.entries(PROFILES)) {
    const fn = go.match(new RegExp(`\\{"${id}",[^\\n]*?(\\w+)\\(\\)\\}`))?.[1];
    assert.ok(fn, `${id}: found in Cars()`);
    const high = go.match(new RegExp(`func ${fn}\\(\\) Params \\{[\\s\\S]*?RPMHigh:\\s*(\\d+)`))?.[1];
    assert.equal(p.redline, Number(high), `${id}: redline matches RPMHigh of ${fn}`);
  }
}

const sub = {}, bright = {};
for (const [id, p] of Object.entries(PROFILES)) {
  assert.equal(p.fire.length, p.cyl, `${id}: one firing per cylinder`);
  const revs = layerRevs(p);
  assert.ok(revs[0] > p.idle && revs[0] < p.idle * 1.3 && revs[3] < p.redline && revs[3] > p.redline * 0.8, `${id}: loops span idle to the limiter`);
  for (let i = 1; i < revs.length; i++) assert.ok(revs[i] / revs[i - 1] < 2.1, `${id}: no loop is played an octave from its own revs`);
  let prev = 0;
  for (const rpm of revs) {
    const on = measure(p, rpm, 1), off = measure(p, rpm, 0), fire = rpm / 60 * p.cyl / 2;
    for (const [name, m] of [["pulling", on], ["coasting", off]]) {
      const tag = `${id} ${rpm} rpm ${name}`;
      assert.ok(m.cycles >= 2 && Math.abs(m.len - sr * 120 / rpm * m.cycles) <= 0.5, `${tag}: a whole number of engine cycles`);
      assert.ok(m.peak <= 0.9001, `${tag}: no clipping, peak ${m.peak}`);
      assert.ok(m.rms > 0.1 && m.rms < 0.2201, `${tag}: level ${m.rms}`);
      assert.ok(Math.abs(m.mean) < 1e-4, `${tag}: no offset, mean ${m.mean}`);
      assert.ok(m.seam <= m.step * 1.05, `${tag}: no click at the loop point (${m.seam} against a largest step of ${m.step})`);
      // The strongest component within a tenth of the expected firing frequency is the firing frequency itself.
      const k0 = p.cyl * m.cycles; let best = 0, at = 0;
      for (let k = Math.ceil(k0 * 0.9); k <= Math.floor(k0 * 1.1); k++) { const a = bin(m.d, k); if (a > best) { best = a; at = k; } }
      const found = at * sr / m.len;
      assert.ok(Math.abs(found / fire - 1) < 0.01, `${tag}: fires at ${found.toFixed(1)} Hz, expected ${fire.toFixed(1)}`);
      // Between the harmonics of the engine cycle there is only what differs from one cycle to the next.
      const off = x => { const k = Math.round(k0 * x); return k % m.cycles ? k : k + 1; };
      const between = Math.max(bin(m.d, off(1.37)), bin(m.d, off(0.71)));
      assert.ok(m.orders[p.cyl] > between * 3, `${tag}: the firing frequency stands out of the noise (${m.orders[p.cyl].toFixed(4)} vs ${between.toFixed(4)})`);
      assert.deepEqual(engineLoop(ctx, rpm, p, name === "pulling" ? 1 : 0).getChannelData(0), m.d, `${tag}: the synthesis is deterministic`);
    }
    // Rich, not a hum: the second to eighth harmonics of the firing frequency carry real energy.
    const rich = power(on.orders, 2 * p.cyl, 8 * p.cyl, p.cyl) / on.orders[p.cyl] ** 2;
    assert.ok(rich > 0.05, `${id} ${rpm} rpm: harmonics 2 to 8 carry ${(rich * 100).toFixed(1)}% of the fundamental's energy`);
    assert.ok(on.centroid > off.centroid * (rpm > revs[1] ? 1.1 : 1.02), `${id} ${rpm} rpm: brighter pulling (${on.centroid.toFixed(0)} Hz) than coasting (${off.centroid.toFixed(0)} Hz)`);
    assert.ok(on.centroid > prev, `${id} ${rpm} rpm: brighter than the loop below (${on.centroid.toFixed(0)} Hz after ${prev.toFixed(0)} Hz)`);
    prev = on.centroid;
  }
  // Character, measured on the loop nearest 3000 rpm: how much sits below the firing frequency
  // (the burble of uneven banks), and how bright the note is for its firing frequency.
  const mid = measure(p, revs[2], 1);
  sub[id] = power(mid.orders, 1, p.cyl - 1) / mid.orders[p.cyl] ** 2;
  bright[id] = measure(p, 3000, 1).centroid / (3000 / 60 * p.cyl / 2);
}
assert.ok(sub.muscle > sub.gt * 1.5 && sub.gt > sub.super && sub.gt > sub.hatch, `the cross-plane engines burble, the big one most: ${JSON.stringify(sub)}`);
assert.ok(sub.rear > sub.hatch, `the flat six has its half-order rasp: ${JSON.stringify(sub)}`);
assert.ok(bright.super > bright.gt * 1.08 && bright.gt > bright.muscle * 1.08, `the three V8s, which fire at the same frequency, from dark to bright at 3000 rpm: ${JSON.stringify(bright)}`);

// The mix. One loop at its own revs, two between, never more, and always adding up to one.
for (const p of Object.values(PROFILES)) {
  const revs = layerRevs(p);
  revs.forEach((r, i) => assert.deepEqual(layerWeights(revs, r), revs.map((_, j) => (i === j ? 1 : 0))));
  for (let rpm = 500; rpm <= p.redline + 500; rpm += 97) {
    const w = layerWeights(revs, rpm);
    assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 1e-9 && w.filter(x => x > 0).length <= 2 && w.every(x => x >= 0), `weights at ${rpm}: ${w}`);
  }
  const coast = engineTargets(p, 5000, 0), half = engineTargets(p, 5000, 0.5), full = engineTargets(p, 5000, 1), low = engineTargets(p, 2000, 1);
  assert.ok(coast.cutoff < half.cutoff && half.cutoff < full.cutoff && low.cutoff < full.cutoff, "the note opens with load and with revs");
  assert.ok(coast.gain < half.gain && half.gain < full.gain && low.gain < full.gain, "and gets louder");
  assert.ok(coast.on === 0 && coast.off > 0 && full.on === 1 && full.off === 0, "pulling loops on the throttle, coasting loops off it");
  assert.ok(coast.intake === 0 && full.intake > low.intake, "induction roar only under load, more at high revs");
  assert.ok(engineTargets(p, p.redline, 1).cutoff <= 14000);

  // Standing still the engine idles (the game holds its launch revs) and wobbles; moving it follows the game.
  const car = { rpm: 3000, speed: 0, throttle: 0, reverse: false };
  const idle = Array.from({ length: 200 }, (_, i) => soundRevs(p, car, i * 0.05));
  assert.ok(Math.min(...idle) > p.idle * 0.8 && Math.max(...idle) < p.idle * 1.2, "idles near its idle speed");
  assert.ok(Math.max(...idle) - Math.min(...idle) > p.lope, "the idle wobbles");
  assert.equal(soundRevs(p, { ...car, throttle: 1 }, 1), 3000, "and revs up on the throttle");
  assert.equal(soundRevs(p, { ...car, speed: 30, rpm: 5200, throttle: 1 }, 1), 5200);
  assert.equal(soundRevs(p, { ...car, speed: 30, rpm: 5200 }, 1), 5200, "no wobble at speed");
  assert.equal(soundRevs(p, { ...car, speed: 2, rpm: 2000, reverse: true }, 1), 2000);
}

// Tyres.
{
  const car = { speed: 40, vx: 40, vy: 0, slipF: 0.02, slipR: 0.02, lock: 0, spin: 0, throttle: 0.5, surface: 0 };
  const calm = tyreTargets(car);
  assert.ok(calm.squeal === 0 && calm.growl === 0, "silent with grip");
  const slide = tyreTargets({ ...car, slipF: 0.12, slipR: 0.2 });
  const drift = tyreTargets({ ...car, slipF: 0.12, slipR: 0.2, vx: 36, vy: 17 });
  assert.ok(slide.squeal > 0 && drift.squeal > slide.squeal, "the squeal grows with the drift angle");
  assert.ok(drift.pitch < slide.pitch, "and drops in pitch as the car goes sideways");
  const power0 = tyreTargets({ ...car, slipR: 0.3, vx: 36, vy: 17, throttle: 0 }), power1 = tyreTargets({ ...car, slipR: 0.3, vx: 36, vy: 17, throttle: 1 });
  assert.ok(power1.growl > power0.growl * 2 && power0.growl > 0, "the rear growls when it slides under power");
  assert.ok(tyreTargets({ ...car, spin: 1, speed: 15, vx: 15 }).growl > 0, "and with wheelspin");
  assert.ok(tyreTargets({ ...car, lock: 1 }).squeal > 0 && tyreTargets({ ...car, lock: 1 }).pitch < calm.pitch, "locked wheels scrub at a lower pitch");
  const grass = tyreTargets({ ...car, slipF: 0.3, slipR: 0.3, surface: 2 });
  assert.ok(grass.squeal < slide.squeal * 0.3, "grass does not squeal");
  for (const extreme of [{ ...car, slipF: 3, slipR: -3, vx: 0, vy: 60, lock: 1, spin: 1, throttle: 1 }, { ...car, speed: 0, vx: 0 }, { ...car, vy: undefined, vx: undefined }]) {
    const t = tyreTargets(extreme);
    assert.ok(t.squeal >= 0 && t.squeal <= 1 && t.growl >= 0 && t.growl <= 1 && t.pitch >= 550 && t.pitch <= 2200 && Number.isFinite(t.growlFreq), JSON.stringify(t));
  }
}

// Without a browser the class stays silent and harmless.
{
  const s = new Sound();
  s.setCar("muscle"); s.start(); s.update({}, true); s.event({ kind: "lap" }); s.setMuted(false);
  assert.equal(s.profile, PROFILES.muscle);
  s.setCar("nothing"); assert.equal(s.profile, PROFILES.gt);
}

// The electric cars have a motor voice, not an engine loop.
for (const id of ["ev", "evgt"]) {
  const p = profileFor(id);
  assert.equal(p, ELECTRIC[id]);
  assert.ok(p.electric && p.motor.hum > 0 && p.motor.humPerMs > 0 && p.motor.whine > 500, `${id}: a motor profile`);
  assert.ok(!(id in PROFILES), `${id}: no engine profile`);
}
assert.equal(profileFor("gt").electric, undefined, "petrol cars are not electric");
{
  const s = new Sound(); // no audio context here: choosing a car must still work and must not build loops
  s.setCar("ev");
  assert.equal(s.profile, ELECTRIC.ev);
  assert.equal(s.layers.length, 0);
}
console.log("sound test passed");

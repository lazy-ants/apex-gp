// Checks the synthesised engine loops without a browser: they must be finite, loop
// seamlessly in length, and carry their energy at the engine's firing frequency
// (eight pulses per two turns, so rpm / 60 * 4 Hz) instead of being noise.
import assert from "node:assert/strict";
import { ENGINE_LAYERS, engineLoop } from "../web/sound.js";

const sr = 44100;
const ctx = { sampleRate: sr, createBuffer: (ch, len, rate) => { const data = new Float32Array(len); return { length: len, sampleRate: rate, getChannelData: () => data }; } };

// Magnitude of the signal at one frequency (a single-bin Fourier transform).
const bin = (d, f) => { let re = 0, im = 0; for (let i = 0; i < d.length; i++) { const w = 2 * Math.PI * f * i / sr; re += d[i] * Math.cos(w); im += d[i] * Math.sin(w); } return Math.hypot(re, im) / d.length; };

for (const rpm of ENGINE_LAYERS) {
  const buf = engineLoop(ctx, rpm), d = buf.getChannelData(0);
  assert.equal(buf.length, Math.round(sr * 120 / rpm), `${rpm} rpm: the loop is exactly two crankshaft turns`);
  let peak = 0;
  for (const v of d) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
  assert.ok(peak > 0.85 && peak <= 0.9001, `${rpm} rpm: normalised, got ${peak}`);
  const fire = rpm / 60 * 4;
  const atFire = bin(d, fire), between = Math.max(bin(d, fire * 1.37), bin(d, fire * 0.71));
  assert.ok(atFire > between * 1.5, `${rpm} rpm: the firing frequency ${fire} Hz stands out (${atFire.toFixed(4)} vs ${between.toFixed(4)})`);
  const same = engineLoop(ctx, rpm).getChannelData(0);
  assert.deepEqual(same, d, `${rpm} rpm: the synthesis is deterministic`);
}
console.log("sound test passed");

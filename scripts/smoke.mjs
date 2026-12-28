// Loads the built game.wasm in Node and drives a short race through the same
// functions the page uses. It catches a broken build or a changed JSON shape
// that the Go unit tests cannot see.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import { brakingBoards } from "../web/boards.js";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
await import(join(dist, "wasm_exec.js"));

const go = new Go();
const ready = new Promise(resolve => { globalThis.onGameReady = resolve; });
const { instance } = await WebAssembly.instantiate(readFileSync(join(dist, "game.wasm")), go.importObject);
go.run(instance);
await ready;

for (const name of ["newRace", "circuits", "track", "begin", "step", "setAssist"]) {
  assert.equal(typeof globalThis[name], "function", `${name} is exported`);
}
assert.equal(globalThis.step(1 / 60, 0, 1, 0, false), "{}", "step before newRace is an empty view");

const list = JSON.parse(globalThis.circuits());
assert.deepEqual(list.map(c => c.id).slice(0, 3), ["monza", "spa", "interlagos"], "three real-inspired circuits first");
assert.deepEqual(list.filter(c => c.gravel).map(c => c.id), ["pine"], "the forest stage is the gravel one");
assert.deepEqual(JSON.parse(globalThis.cars()).map(c => c.id), ["rear", "ev", "evgt"], "the menu offers three cars");
const lengths = new Set();
for (const c of list) {
  globalThis.newRace(1, 1, c.id);
  const t = JSON.parse(globalThis.track());
  assert.ok(t.length > 2500, `${c.id} has a real length`);
  lengths.add(Math.round(t.length));
  const boards = brakingBoards(t.kappa, t.step);
  assert.ok(t.jumps.length >= 1 && t.jumps.every(j => j.lip > 100 && j.lip < t.length && j.length > 5 && j.height > 0.3 && j.back > 0), `${c.id} has ramps clear of the start`);
  assert.ok(boards.length >= 4, `${c.id} has braking boards (${boards.length})`);
}
assert.equal(lengths.size, list.length, "every circuit is a different track");

globalThis.newRace(42, 2);
const tv = JSON.parse(globalThis.track());
assert.ok(tv.points.length > 600 && tv.points.length % 2 === 0, "the circuit has points");
assert.equal(tv.kappa.length * 2, tv.points.length, "one curvature per point");
assert.ok(tv.length > 3000 && tv.wall > tv.halfWidth);

let v = JSON.parse(globalThis.step(0, 0, 0, 0, false));
assert.equal(v.phase, "ready");
for (const key of ["drift", "driftMul", "driftTotal", "car", "lap", "laps", "lapTime", "best", "sectors", "bestSectors", "lights"]) assert.ok(key in v, `the view has "${key}"`);
for (const key of ["x", "y", "heading", "speed", "vx", "vy", "delta", "gear", "rpm", "throttle", "brake", "drs", "surface", "slipF", "slipR", "accX", "accY", "wear", "reverse"]) {
  assert.ok(key in v.car, `the car view has "${key}"`);
}

// The car must stay put until the lights go out, even with the throttle down.
globalThis.begin();
const events = [];
let lights = 0;
for (let i = 0; i < 60 * 12 && v.phase !== "racing"; i++) {
  v = JSON.parse(globalThis.step(1 / 60, 0, 0, 0, false));
  for (const e of v.events ?? []) { events.push(e.kind); if (e.kind === "lights") lights++; }
}
assert.equal(v.phase, "racing", "the lights go out");
assert.equal(lights, 5, "five lights");
assert.ok(events.includes("go"));
assert.ok(v.car.speed < 0.5, "held on the grid");

for (let i = 0; i < 60 * 4; i++) v = JSON.parse(globalThis.step(1 / 60, 0, 1, 0, false));
assert.ok(v.car.speed > 24, `four seconds of throttle give a real speed, got ${v.car.speed}`);
assert.ok(v.car.gear >= 2 && v.car.rpm > 3000);

// Stop, then hold the brake: the car must back up (reverse), and the view must say so.
for (let i = 0; i < 60 * 12 && v.car.speed > 0.2; i++) v = JSON.parse(globalThis.step(1 / 60, 0, 0, 1, false));
assert.ok(v.car.speed < 0.5, "the brake stops the car");
for (let i = 0; i < 60 * 3; i++) v = JSON.parse(globalThis.step(1 / 60, 0, 0, 1, false));  // the space bar: brake only
assert.ok(v.car.vx > -0.1 && !v.car.reverse, `the plain brake never reverses, got vx ${v.car.vx}`);
for (let i = 0; i < 60 * 3; i++) v = JSON.parse(globalThis.step(1 / 60, 0, 0, 1, false, true)); // the back key
assert.ok(v.car.vx < -2 && v.car.reverse, `holding back at a standstill reverses, got vx ${v.car.vx}`);

globalThis.newRace(3, 1, "apex", "rear", 3);
{
  const w = JSON.parse(globalThis.step(0, 0, 0, 0, false));
  assert.equal(w.rivals.length, 3, "three rivals on the grid");
  assert.equal(w.field, 4);
  assert.equal(w.position, 4, "the player starts last");
  assert.ok(new Set(w.rivals.map(r => r.id)).size >= 2, "the rivals drive different cars");
}
for (const pace of [0, 1, 2]) {
  globalThis.newRace(3, 1, "apex", "rear", 3, pace);
  assert.equal(JSON.parse(globalThis.step(0, 0, 0, 0, false)).rivals.length, 3, `rivals at pace ${pace}`);
}
globalThis.newRace(3, 1, "apex", "rear");
assert.equal(typeof globalThis.setWet, "function", "the page can make the road wet");
globalThis.setWet(false);
const run = (seed) => { globalThis.newRace(seed, 1); globalThis.begin(); let s; for (let i = 0; i < 60 * 12; i++) s = globalThis.step(1 / 60, 0.1, i > 500 ? 1 : 0, 0, false); return s; };
assert.equal(run(7), run(7), "the same seed plays out the same way");
// The built-in driver (the page's #autopilot demo) must wait for the lights and then
// finish a lap in a believable time.
globalThis.newRace(3, 1);
globalThis.autopilot(true);
globalThis.begin();
let end = JSON.parse(globalThis.step(0, 0, 0, 0, false));
for (let i = 0; i < 60 * 150 && end.phase !== "finished"; i++) end = JSON.parse(globalThis.step(1 / 60, 0, 0, 0, false));
assert.equal(end.phase, "finished", "the autopilot finishes the race");
assert.ok(end.best > 70 && end.best < 200, `a believable autopilot lap, got ${end.best}`);
globalThis.autopilot(false);

// Every element the page script looks up by id must exist in the page. A button that
// was removed from the HTML but is still wired in the script crashes the page on load.
const html = readFileSync(join(dist, "index.html"), "utf8");
const script = readFileSync(join(dist, "main.js"), "utf8");
const ids = new Set([...script.matchAll(/\$\("([A-Za-z][\w-]*)"\)/g)].map(m => m[1]));
assert.ok(ids.size > 20, "the script looks up elements by id");
for (const id of ids) assert.ok(html.includes(`id="${id}"`), `index.html has #${id}, which main.js looks up`);
assert.ok(!/DRS/.test(html), "the page has no DRS control: the coupe has no adjustable wing");
assert.ok(html.includes('id="rowHint"'), "the hint tells how to move between the rows of a step");
// A phone must not zoom the game: the viewport is locked and the pinch gestures are cancelled.
assert.match(html, /name="viewport"[^>]*maximum-scale=1[^>]*user-scalable=no/, "the viewport forbids zooming");
assert.match(script, /gesturestart/, "the pinch gesture is cancelled");
assert.match(html, /body:has\(#menu:not\(\[hidden\]\)\) #pad/, "the touch controls are hidden behind the menu");

console.log("smoke test passed");
